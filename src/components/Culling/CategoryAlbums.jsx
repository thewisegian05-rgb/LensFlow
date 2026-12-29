import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  FaArrowLeft,
  FaChevronLeft,
  FaChevronRight,
  FaFileImage,
  FaMagic,
  FaTimes,
} from "react-icons/fa";
import { getSignedUrl } from "../../lib/photoStorage";
import {
  subscribeCategorize,
  getCategorizeSnapshot,
  retryCategorization,
} from "../../lib/categorizeManager";
import {
  CATEGORY_ORDER,
  getCategoryMeta,
} from "../../lib/photoCategories";

/*
  src/components/Culling/CategoryAlbums.jsx

  Gallery-style smart albums. Shows every photo the user has (optionally
  limited to one project folder), grouped by the category LensFlow assigned
  on upload. A photo can appear in several albums.
*/

const PAGE_SIZE = 120;
const RAW_EXTENSIONS = new Set([
  "cr2", "cr3", "nef", "arw", "dng", "raf", "rw2", "orf", "pef", "srw", "raw",
]);

const isRawFileName = (name) =>
  RAW_EXTENSIONS.has(String(name || "").split(".").pop()?.toLowerCase());

function collectFolderIds(folders, rootId) {
  const ids = [rootId];
  let frontier = [rootId];
  while (frontier.length > 0) {
    const children = folders
      .filter((f) => frontier.includes(f.parentId))
      .map((f) => f.id);
    ids.push(...children);
    frontier = children;
  }
  return ids;
}

function CategoryAlbums({ photos, folders }) {
  const [scope, setScope] = useState("all"); // "all" or a root folder id
  const [openAlbum, setOpenAlbum] = useState(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [viewerIndex, setViewerIndex] = useState(null);
  const [fullUrl, setFullUrl] = useState(null);

  const { progress, failed, lastError } = useSyncExternalStore(
    subscribeCategorize,
    getCategorizeSnapshot
  );

  const folderNameById = useMemo(() => {
    const map = {};
    folders.forEach((f) => (map[f.id] = f.name));
    return map;
  }, [folders]);

  // Culled holds copies of Raw photos, so skip it to avoid double counting.
  const culledIds = useMemo(
    () =>
      new Set(
        folders
          .filter((f) => f.name.toLowerCase() === "culled")
          .map((f) => f.id)
      ),
    [folders]
  );

  const rootFolders = useMemo(
    () => folders.filter((f) => f.parentId === null),
    [folders]
  );

  const scopedPhotos = useMemo(() => {
    const allowed =
      scope === "all" ? null : new Set(collectFolderIds(folders, scope));
    return photos.filter(
      (p) => !culledIds.has(p.folderId) && (!allowed || allowed.has(p.folderId))
    );
  }, [photos, folders, culledIds, scope]);

  const { albums, waiting } = useMemo(() => {
    const byKey = {};
    let waitingCount = 0;

    for (const photo of scopedPhotos) {
      if (!photo.category && !photo.categorizedAt) {
        waitingCount++;
        continue;
      }
      // One album per photo: only its primary category counts.
      const key = photo.category || "other";
      (byKey[key] ||= []).push(photo);
    }

    const orderedKeys = [
      ...CATEGORY_ORDER,
      ...Object.keys(byKey).filter((k) => !CATEGORY_ORDER.includes(k)),
    ].filter((k) => byKey[k]?.length);

    return {
      albums: orderedKeys.map((key) => ({ key, photos: byKey[key] })),
      waiting: waitingCount,
    };
  }, [scopedPhotos]);

  const activePhotos = useMemo(
    () => (openAlbum ? albums.find((a) => a.key === openAlbum)?.photos || [] : []),
    [albums, openAlbum]
  );

  // If the open album empties out (e.g. scope changed), go back to the grid.
  useEffect(() => {
    if (openAlbum && !albums.some((a) => a.key === openAlbum)) {
      setOpenAlbum(null);
      setViewerIndex(null);
    }
  }, [albums, openAlbum]);

  const viewerPhoto = viewerIndex !== null ? activePhotos[viewerIndex] || null : null;

  // Load the full-quality image for the viewer (RAW files use their preview).
  useEffect(() => {
    setFullUrl(null);
    if (!viewerPhoto || isRawFileName(viewerPhoto.fileName)) return;

    let cancelled = false;
    getSignedUrl(viewerPhoto.storagePath).then((url) => {
      if (!cancelled) setFullUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [viewerPhoto?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const goTo = useCallback(
    (offset) => {
      if (activePhotos.length === 0) return;
      setViewerIndex(
        (i) => (i + offset + activePhotos.length) % activePhotos.length
      );
    },
    [activePhotos.length]
  );

  useEffect(() => {
    if (viewerIndex === null) return;

    function onKeyDown(e) {
      if (e.key === "Escape") setViewerIndex(null);
      else if (e.key === "ArrowRight") goTo(1);
      else if (e.key === "ArrowLeft") goTo(-1);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewerIndex, goTo]);

  function openAlbumByKey(key) {
    setOpenAlbum(key);
    setVisibleCount(PAGE_SIZE);
    setViewerIndex(null);
  }

  /* ---------- status chip ---------- */
  const statusText = progress
    ? `Sorting photos… ${progress.done} of ${progress.total}`
    : waiting > 0 && failed === 0
    ? `${waiting} photo${waiting === 1 ? "" : "s"} waiting to be sorted`
    : null;

  const handleRetry = () =>
    retryCategorization(
      scopedPhotos.filter((p) => !p.categorizedAt).map((p) => p.id)
    );

  const openMeta = openAlbum ? getCategoryMeta(openAlbum) : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
            Smart Albums
          </h3>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            LensFlow automatically sorts every uploaded photo into one album,
            like portraits, group photos, landscapes or pets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {statusText && (
            <span className="inline-flex items-center gap-2 rounded-full bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-600 dark:text-sky-300">
              {progress && (
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-sky-500/30 border-t-sky-500" />
              )}
              {statusText}
            </span>
          )}

          {!progress && failed > 0 && (
            <span
              className="inline-flex max-w-xs items-center gap-2 rounded-full bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-500"
              title={lastError}
            >
              <span className="truncate">
                {failed} couldn't be sorted{lastError ? `: ${lastError}` : ""}
              </span>
              <button
                type="button"
                onClick={handleRetry}
                className="flex-shrink-0 underline"
                style={{ background: "transparent", border: 0, padding: 0, boxShadow: "none", color: "inherit" }}
              >
                Retry
              </button>
            </span>
          )}

          <select
            value={scope}
            onChange={(e) => {
              setScope(e.target.value);
              setOpenAlbum(null);
            }}
            aria-label="Limit albums to a folder"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 outline-none transition focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="all">All folders</option>
            {rootFolders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ============ Album grid ============ */}
      {!openAlbum &&
        (albums.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900/40">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-slate-800 dark:text-sky-400">
              <FaMagic className="text-xl" />
            </div>
            <h4 className="font-semibold text-slate-900 dark:text-white">
              {scopedPhotos.length === 0 ? "No photos yet" : "Sorting your photos…"}
            </h4>
            <p className="mx-auto mt-2 max-w-sm text-sm text-slate-600 dark:text-slate-400">
              {scopedPhotos.length === 0
                ? "Upload photos in the Culling tab and they will be sorted into albums automatically."
                : "Albums will appear here as soon as the first photos have been analyzed."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {albums.map(({ key, photos: albumPhotos }) => {
              const meta = getCategoryMeta(key);
              const Icon = meta.icon;
              const cover = albumPhotos.find((p) => p.thumbUrl);

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => openAlbumByKey(key)}
                  className="group overflow-hidden rounded-2xl border border-slate-200 bg-white text-left transition-all duration-300 hover:-translate-y-1 hover:border-sky-400 hover:shadow-lg dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-sky-500/50"
                  style={{ outline: "none", boxShadow: "none" }}
                >
                  <div className="relative aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-slate-800">
                    {cover ? (
                      <img
                        src={cover.thumbUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-slate-500">
                        <FaFileImage className="text-3xl" />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-3 p-3">
                    <span
                      className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${meta.tint}`}
                    >
                      <Icon className="text-sm" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {meta.label}
                      </p>
                      <p className="text-xs text-slate-500">
                        {albumPhotos.length} photo{albumPhotos.length === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ))}

      {/* ============ Single album ============ */}
      {openAlbum && (
        <div>
          <div className="mb-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setOpenAlbum(null);
                setViewerIndex(null);
              }}
              className="flex items-center gap-1.5 text-sm text-slate-500 transition-colors hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400"
              style={{ background: "transparent", border: 0, padding: 0, boxShadow: "none" }}
            >
              <FaArrowLeft className="text-xs" /> Albums
            </button>
            <span className="text-slate-400">/</span>
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {openMeta.label}
            </span>
            <span className="text-xs text-slate-500">
              {activePhotos.length} photo{activePhotos.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {activePhotos.slice(0, visibleCount).map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => setViewerIndex(index)}
                className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900"
                style={{ outline: "none", boxShadow: "none", padding: 0 }}
              >
                <div className="aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-slate-800">
                  {photo.thumbUrl ? (
                    <img
                      src={photo.thumbUrl}
                      alt={photo.fileName}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-slate-500">
                      <FaFileImage className="text-2xl" />
                    </div>
                  )}
                </div>
                <div className="p-2">
                  <p
                    title={photo.fileName}
                    className="truncate text-xs font-semibold text-slate-900 dark:text-slate-200"
                  >
                    {photo.fileName}
                  </p>
                  <p className="truncate text-[10px] text-slate-500">
                    {folderNameById[photo.folderId] || "Folder"}
                  </p>
                </div>
              </button>
            ))}
          </div>

          {visibleCount < activePhotos.length && (
            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 transition hover:border-sky-400 hover:text-sky-600 dark:border-slate-700 dark:bg-transparent dark:text-slate-300"
              >
                Show more ({activePhotos.length - visibleCount} left)
              </button>
            </div>
          )}
        </div>
      )}

      {/* ============ Viewer ============ */}
      {viewerPhoto &&
        createPortal(
          <div
            className="fixed inset-0 z-[999999] flex h-[100dvh] w-screen flex-col overflow-hidden bg-black/95 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Photo viewer"
            onClick={() => setViewerIndex(null)}
          >
            <div
              className="flex items-center justify-between gap-3 px-4 py-3 text-white sm:px-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-semibold sm:text-sm">
                  {viewerPhoto.fileName}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-400">
                  {viewerIndex + 1} of {activePhotos.length} ·{" "}
                  {folderNameById[viewerPhoto.folderId] || "Folder"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewerIndex(null)}
                className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
                aria-label="Close viewer"
              >
                <FaTimes />
              </button>
            </div>

            <div
              className="relative flex min-h-0 flex-1 items-center justify-center p-4 sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              {activePhotos.length > 1 && (
                <button
                  type="button"
                  onClick={() => goTo(-1)}
                  className="absolute left-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white/80 transition hover:bg-black/75 hover:text-white sm:left-6"
                  aria-label="Previous photo"
                >
                  <FaChevronLeft />
                </button>
              )}

              {fullUrl || viewerPhoto.thumbUrl ? (
                <img
                  src={fullUrl || viewerPhoto.thumbUrl}
                  alt={viewerPhoto.fileName}
                  className="max-h-full max-w-full select-none object-contain"
                />
              ) : (
                <FaFileImage className="text-5xl text-slate-600" />
              )}

              {activePhotos.length > 1 && (
                <button
                  type="button"
                  onClick={() => goTo(1)}
                  className="absolute right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white/80 transition hover:bg-black/75 hover:text-white sm:right-6"
                  aria-label="Next photo"
                >
                  <FaChevronRight />
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

export default CategoryAlbums;