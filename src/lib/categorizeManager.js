import { supabase } from "./supabaseClient";

/*
  Background categorization manager (src/lib/categorizeManager.js).

  Same idea as uploadManager.js: it lives outside React, so categorization
  keeps running when the Culling page unmounts. Photos are queued, sent to the
  backend in small chunks, and each finished chunk is announced to listeners so
  albums fill in progressively.
*/

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

// Small chunks and a short debounce so sorting starts right after the first
// photos are saved and results appear a few photos at a time, while the rest
// of the upload is still running. CHUNK_SIZE must stay <= MAX_CATEGORIZE_BATCH
// on the backend.
const CHUNK_SIZE = 4;
const DEBOUNCE_MS = 300; // just enough to batch photos that finish together

let pendingIds = new Set(); // waiting to be sent
let activeIds = new Set(); // pending or currently in flight (de-duplication)
const failedIds = new Set(); // failed this session; retried on next page load

let timer = null;
let running = false;
let progress = null; // { total, done }
let lastError = ""; // most recent failure message, shown in the Albums tab
let snapshot = { progress, failed: 0, lastError };

const stateSubscribers = new Set();
const resultSubscribers = new Set();

function emit() {
  snapshot = { progress, failed: failedIds.size, lastError };
  stateSubscribers.forEach((fn) => fn());
}

/* ---- store API (use with useSyncExternalStore) ---- */
export function subscribeCategorize(fn) {
  stateSubscribers.add(fn);
  return () => stateSubscribers.delete(fn);
}

export function getCategorizeSnapshot() {
  return snapshot;
}

/* ---- results: [{ photo_id, category, tags, categorized_at }] per finished chunk ---- */
export function onPhotosCategorized(fn) {
  resultSubscribers.add(fn);
  return () => resultSubscribers.delete(fn);
}

/* ---- retry photos that failed earlier this session ---- */
export function retryCategorization(photoIds) {
  (photoIds || []).forEach((id) => failedIds.delete(id));
  lastError = "";
  emit();
  enqueueCategorization(photoIds);
}

/* ---- queue ---- */
export function enqueueCategorization(photoIds) {
  let added = 0;

  for (const id of photoIds || []) {
    if (!id || activeIds.has(id) || failedIds.has(id)) continue;
    activeIds.add(id);
    pendingIds.add(id);
    added++;
  }

  if (added === 0) return;

  progress = {
    total: (progress?.total || 0) + added,
    done: progress?.done || 0,
  };
  emit();

  schedule();
}

function schedule() {
  clearTimeout(timer);

  // A full chunk is ready, so don't wait for the upload burst to end.
  if (pendingIds.size >= CHUNK_SIZE) {
    drain();
    return;
  }

  timer = setTimeout(drain, DEBOUNCE_MS);
}

async function requestChunk(ids) {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) throw new Error("No active session.");

  const response = await fetch(`${API_BASE_URL}/categorize`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
      "X-Refresh-Token": session.refresh_token,
    },
    body: JSON.stringify({ photo_ids: ids }),
  });

  const data = await response.json();

  if (!response.ok || !data?.success) {
    throw new Error(data?.detail || "Categorization failed.");
  }

  return data;
}

async function drain() {
  clearTimeout(timer);
  timer = null;

  if (running) return; // the running loop will pick up anything new
  running = true;

  try {
    while (pendingIds.size > 0) {
      const chunk = Array.from(pendingIds).slice(0, CHUNK_SIZE);
      chunk.forEach((id) => pendingIds.delete(id));

      try {
        const data = await requestChunk(chunk);
        const results = data.results || [];

        if ((data.failed || []).length > 0) {
          (data.failed || []).forEach((id) => failedIds.add(id));
          lastError =
            "The server couldn't process some photos. Check the backend logs.";
        }

        if (results.length > 0) {
          resultSubscribers.forEach((fn) => fn(results));
        }
      } catch (error) {
        console.error("Categorization chunk failed:", error);
        lastError = error?.message || String(error);
        chunk.forEach((id) => failedIds.add(id));
      }

      chunk.forEach((id) => activeIds.delete(id));

      if (progress) {
        progress = { ...progress, done: progress.done + chunk.length };
        emit();
      }
    }
  } finally {
    running = false;
    progress = null;
    emit();

    // Photos queued while the last chunk was finishing.
    if (pendingIds.size > 0) schedule();
  }
}