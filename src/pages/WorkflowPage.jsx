import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useOutletContext, useLocation } from "react-router-dom";
import { motion, AnimatePresence, LayoutGroup, MotionConfig } from "framer-motion";
import { createPortal } from "react-dom";
import { FiX } from "react-icons/fi";

import {
  FaChevronLeft,
  FaChevronRight,
  FaRegCalendarAlt,
  FaUser,
} from "react-icons/fa";
import { supabase } from "../lib/supabaseClient";
import { syncClientStatus } from "../lib/eventCompletion";

import {
  getEventCategory,
  CATEGORY_LABELS,
  CATEGORY_SOFT_BADGE_CLASSES,
} from "../components/Schedule/eventCategory";

const SMOOTH_EASE = [0.22, 1, 0.36, 1];

// The loading display is ALWAYS this long, then it stops for good
// (it never comes back on refetch / move).
const LOADING_DURATION_MS = 2000;

// How many placeholder cards each column shows while loading.
const SKELETON_COUNT = 3;

// ONE size for both the loading skeleton and the real card, so the
// boxes never change size when the data pops in.
const CARD_SIZE = "h-28"; // 7rem = 112px

const peso = (n) =>
  `₱${Number(n || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;

/* ============ Stages (in order) ============ */
const STAGES = [
  {
    key: "coming-events",
    label: "Coming Events",
    dot: "bg-sky-500",
    text: "text-sky-600 dark:text-sky-400",
  },
  {
    key: "today-event",
    label: "Today's Event",
    dot: "bg-amber-500",
    text: "text-amber-600 dark:text-amber-400",
  },
  {
    key: "shoot-completed",
    label: "Shoot Completed",
    dot: "bg-violet-500",
    text: "text-violet-600 dark:text-violet-400",
  },
  {
    key: "editing",
    label: "Editing",
    dot: "bg-orange-500",
    text: "text-orange-600 dark:text-orange-400",
  },
  {
    key: "edit-complete",
    label: "Edit Complete",
    dot: "bg-indigo-500",
    text: "text-indigo-600 dark:text-indigo-400",
  },
  {
    key: "delivered",
    label: "Delivered",
    dot: "bg-teal-500",
    text: "text-teal-600 dark:text-teal-400",
  },
  {
    key: "completed",
    label: "Completed",
    dot: "bg-emerald-500",
    text: "text-emerald-600 dark:text-emerald-400",
  },
];

const STAGE_INDEX = Object.fromEntries(STAGES.map((s, i) => [s.key, i]));
const SHOOT_COMPLETED_INDEX = STAGE_INDEX["shoot-completed"];
const COMPLETED_INDEX = STAGE_INDEX["completed"];

/* ============ Helpers ============ */
function todayString() {
  return new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
}

function formatDate(value) {
  if (!value) return "No date";
  const [y, m, d] = String(value).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatTime(value) {
  if (!value) return "";
  return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function deriveStage(row, linkedProjectStage) {
  const eventDay = new Date(row.start_time).toLocaleDateString("en-CA");

  if (eventDay > todayString()) return "coming-events";

  if (row.workflow_stage in STAGE_INDEX) return row.workflow_stage;
  if (linkedProjectStage in STAGE_INDEX && linkedProjectStage !== "coming-events") {
    return linkedProjectStage;
  }
  if (row.status === "completed") return "shoot-completed";

  const today = todayString();
  if (eventDay === today) return "today-event";
  return "shoot-completed";
}

function isFutureEvent(item) {
  return Boolean(item?.event_date) && item.event_date > todayString();
}

function sortProjects(a, b) {
  return (a.start_time || "").localeCompare(b.start_time || "");
}


/* ============ Loading placeholder ============ */

function SkeletonCard({ delay = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4, ease: SMOOTH_EASE, delay }}
      className={`${CARD_SIZE} flex animate-pulse flex-col justify-between rounded-xl border border-slate-200 bg-slate-100 p-2.5
        dark:border-slate-700/70 dark:bg-slate-800/50`}
    >
      <div>
        <div className="h-3 w-3/4 rounded bg-slate-200 dark:bg-slate-700" />
        <div className="mt-2 h-2.5 w-1/2 rounded bg-slate-200 dark:bg-slate-700" />
        <div className="mt-1.5 h-2.5 w-2/3 rounded bg-slate-200 dark:bg-slate-700" />
      </div>
      <div className="h-6 w-full rounded bg-slate-200/70 dark:bg-slate-700/60" />
    </motion.div>
  );
}

/* ============ Card ============ */

function ProjectCard({ project, onMove, onDragStart, dragging, delay = 0, highlighted = false }) {
  const categoryKey = getEventCategory({
    category: project.category,
    title: project.name,
  });

  const categoryLabel =
    CATEGORY_LABELS[categoryKey] || CATEGORY_LABELS.default;

  const categoryBadgeClass =
    CATEGORY_SOFT_BADGE_CLASSES[categoryKey] ||
    CATEGORY_SOFT_BADGE_CLASSES.default;

  const index = STAGE_INDEX[project.stage];
  const locked = isFutureEvent(project);
  const isToday = project.event_date === todayString();

  const dateLabel = isToday ? "Today" : formatDate(project.event_date);
  const metaLine = [dateLabel, project.time, project.location].filter(Boolean).join(" · ");

  return (
    <motion.div
      layout
      layoutId={`card-${project.id}`}
      initial={{ opacity: 0, scale: 0.97, y: 14 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}
      transition={{
        // moving between columns: soft, slightly damped spring (no wobble)
        layout: { type: "spring", stiffness: 300, damping: 34, mass: 0.8 },
        // pop-up: one smooth ease for all three so it feels like one motion
        opacity: { duration: 0.5, ease: SMOOTH_EASE, delay },
        y: { duration: 0.6, ease: SMOOTH_EASE, delay },
        scale: { duration: 0.6, ease: SMOOTH_EASE, delay },
      }}
      style={{ willChange: "transform, opacity" }}
    >
      <div
        draggable
        onDragStart={(e) => onDragStart(e, project.id)}
        className={`${CARD_SIZE} flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-2.5
          transition-[transform,opacity,border-color,box-shadow] duration-300 ease-out
          hover:-translate-y-0.5 hover:border-sky-400 hover:shadow-md
          dark:border-slate-700 dark:bg-slate-800/70 dark:hover:border-sky-500/50
          ${dragging ? "scale-95 opacity-40" : ""}
          ${highlighted ? "ring-4 ring-sky-400 ring-offset-2 ring-offset-white dark:ring-offset-slate-900" : ""}
          cursor-grab active:cursor-grabbing`}
      >
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h4
              title={project.name}
              className="min-w-0 truncate text-sm font-medium leading-5 text-slate-900 dark:text-white"
            >
              {project.name}
            </h4>
            {(project.category || project.name) && (
              <span
                className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold ${categoryBadgeClass}`}
              >
                {categoryLabel}
              </span>
            )}
          </div>

          {project.client && (
            <p className="mt-1 flex items-center gap-1.5 text-[11px] leading-4 text-slate-600 dark:text-slate-400">
              <FaUser className="flex-shrink-0 text-[9px]" />
              <span className="truncate">{project.client}</span>
            </p>
          )}

          <p
            title={metaLine}
            className={`mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] leading-4 ${
              isToday
                ? "font-semibold text-amber-600 dark:text-amber-400"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            <FaRegCalendarAlt className="flex-shrink-0 text-[9px]" />
            <span className="truncate">{metaLine}</span>
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 pt-1.5 dark:border-slate-700/70">
          <motion.button
            type="button"
            whileTap={index === 0 ? undefined : { scale: 0.85 }}
            onClick={() => onMove(project.id, index - 1)}
            disabled={index === 0}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 transition-colors duration-200
              hover:bg-slate-100 hover:text-slate-800
              dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white
              disabled:cursor-not-allowed disabled:opacity-30
              disabled:hover:bg-transparent"
            title="Previous stage"
          >
            <FaChevronLeft className="text-[10px]" />
          </motion.button>

          {project.project_code && (
            <span className="font-mono text-[9px] text-slate-400 dark:text-slate-600">
              {project.project_code}
            </span>
          )}

          <motion.button
            type="button"
            whileTap={index === STAGES.length - 1 || locked ? undefined : { scale: 0.85 }}
            onClick={() => onMove(project.id, index + 1)}
            disabled={index === STAGES.length - 1 || locked}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 transition-colors duration-200
              hover:bg-sky-500 hover:text-slate-950
              dark:text-slate-400
              disabled:cursor-not-allowed disabled:opacity-30
              disabled:hover:bg-transparent disabled:hover:text-slate-400"
            title={locked ? `Available on ${formatDate(project.event_date)}` : "Next stage"}
          >
            <FaChevronRight className="text-[10px]" />
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
}

/* ============ Page ============ */
function WorkflowPage() {
  const { reportPageReady, routeKey } = useOutletContext();
  const location = useLocation();
  const [highlightedProjectId, setHighlightedProjectId] = useState(null);

  // Briefly emphasize the event selected from global header search.
  useEffect(() => {
    const targetId = location.state?.highlightProjectId;
    if (!targetId) return;
    setHighlightedProjectId(targetId);
    const timer = setTimeout(() => setHighlightedProjectId(null), 3000);
    return () => clearTimeout(timer);
  }, [location.key, location.state]);
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [projects, setProjects] = useState([]);
  const projectsLoaded = useRef(false);
  const [error, setError] = useState("");

  // Fixed-length loading display: starts true, flips to false after
  // exactly LOADING_DURATION_MS, and is never set back to true.
  const [loading, setLoading] = useState(true);

  const [notice, setNotice] = useState("");

  // Staggered card delays only apply to the very first reveal.
  const [introDone, setIntroDone] = useState(false);

  /* ---- fixed 2s loading display ---- */
  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), LOADING_DURATION_MS);
    return () => clearTimeout(timer);
  }, []);

  /* ---- stop staggering once the first reveal has played ---- */
  useEffect(() => {
    if (loading) return;
    const timer = setTimeout(() => setIntroDone(true), 2000);
    return () => clearTimeout(timer);
  }, [loading]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  const [draggingId, setDraggingId] = useState(null);
  const [dragOverStage, setDragOverStage] = useState(null);

  // Backward move waiting for the user's confirmation: { id, targetIndex }
  const [pendingMove, setPendingMove] = useState(null);

  // Move to Completed with an unpaid balance, waiting for the user's choice:
  // { id, targetIndex, fee, paid, balance }
  const [pendingPayment, setPendingPayment] = useState(null);
  const [recordingPayment, setRecordingPayment] = useState(false);

  /* ---- auth ---- */
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  /* ---- load scheduled shoots ---- */
  // NOTE: no setLoading in here anymore. The loading display is the fixed
  // 2s timer above, so refetching never brings the skeletons back.
  const loadProjects = useCallback(async (userId) => {
    setError("");

    const { data: rows, error: eventErr } = await supabase
      .from("schedule_events")
      .select("*")
      .eq("user_id", userId)
      .or("status.is.null,status.neq.cancelled") // cancelled bookings leave the workflow
      .order("start_time", { ascending: true });

    if (eventErr) {
      console.error("Events load failed:", eventErr);
      setError(eventErr.message);
      return;
    }

    const projectIds = [...new Set(rows.map((r) => r.project_id).filter(Boolean))];
    const projectById = {};

    if (projectIds.length > 0) {
      const { data: linked, error: projectErr } = await supabase
        .from("projects")
        .select("id, project_code, stage")
        .in("id", projectIds);

      if (projectErr) console.error("Linked projects load failed:", projectErr);
      (linked || []).forEach((p) => (projectById[p.id] = p));
    }

    const mapped = rows.map((row) => {
      const linked = row.project_id ? projectById[row.project_id] : null;

      return {
        id: row.id,
        project_id: row.project_id,
        project_code: linked?.project_code || null,
        name: row.title || "Untitled event",
        client: row.client,
        category: row.category,
        location: row.location,
        start_time: row.start_time,
        call_time: row.call_time || null,
        event_date: new Date(row.start_time).toLocaleDateString("en-CA"),
        time: formatTime(row.start_time),
        talent_fee: Number(row.talent_fee) || 0,
        client_id: row.client_id || null,
        stage: deriveStage(row, linked?.stage),
      };
    });

    setProjects(mapped);
  }, []);

  useEffect(() => {
    if (user) {
      projectsLoaded.current = false;
      loadProjects(user.id).then(
        () => {
          projectsLoaded.current = true;
        },
        (loadError) => {
          console.error("Failed to load workflow projects:", loadError);
          setError(loadError?.message || "Could not load workflow projects.");
          projectsLoaded.current = true;
        }
      );
    } else if (!authLoading) {
      setProjects([]);
      projectsLoaded.current = true;
    }
  }, [user, authLoading, loadProjects]);

  useEffect(() => {
    if (!authLoading && !loading && projectsLoaded.current) {
      reportPageReady(routeKey);
    }
  }, [authLoading, loading, projects, reportPageReady, routeKey]);

  /* ---- move a shoot to another stage ---- */
  const moveProject = useCallback(
    async (id, targetIndex) => {
      if (targetIndex < 0 || targetIndex >= STAGES.length) return;
      const stage = STAGES[targetIndex].key;
      const item = projects.find((p) => p.id === id);
      if (!item || item.stage === stage) return;

      if (targetIndex > 0 && isFutureEvent(item)) {
        setNotice(
          `"${item.name}" is scheduled for ${formatDate(item.event_date)}, so it can't move past Coming Events yet.`
        );
        return;
      }

      const previous = item.stage;
      setError("");
      setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, stage } : p)));

      const update = { workflow_stage: stage };
      if (targetIndex >= SHOOT_COMPLETED_INDEX && STAGE_INDEX[previous] < SHOOT_COMPLETED_INDEX) {
        update.status = "completed";
      }

      const { error: moveErr } = await supabase
        .from("schedule_events")
        .update(update)
        .eq("id", id);

      if (moveErr) {
        console.error("Move failed:", moveErr);
        setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, stage: previous } : p)));
        setError(
          moveErr.message.includes("workflow_stage")
            ? "The workflow_stage column is missing. Run the SQL from the chat, then try again."
            : moveErr.message
        );
        return;
      }

      if (item.project_id) {
        const { error: projectErr } = await supabase
          .from("projects")
          .update({ stage })
          .eq("id", item.project_id);

        if (projectErr) console.error("Failed to sync linked project:", projectErr);
      }

      // Reaching (or leaving) Completed changes the client's status too.
      if (stage === "completed" || previous === "completed") {
        syncClientStatus(item.client_id);
      }
    },
    [projects]
  );

  /* ---- ask for confirmation first when moving a card backwards,
          or when completing an event that still has a balance ---- */
  const requestMove = useCallback(
    async (id, targetIndex) => {
      const item = projects.find((p) => p.id === id);
      if (!item) return;

      // Backward move -> confirm first (prevents accidental mis-taps / drags)
      if (targetIndex < STAGE_INDEX[item.stage]) {
        setPendingMove({ id, targetIndex });
        return;
      }

      // Moving to Completed -> if money is still owed, ask whether it was received.
      if (
        targetIndex === COMPLETED_INDEX &&
        item.stage !== "completed" &&
        !isFutureEvent(item) &&
        item.talent_fee > 0
      ) {
        const { data: payments, error: paymentsError } = await supabase
          .from("event_payments")
          .select("amount")
          .eq("event_id", id);

        if (paymentsError) {
          // Don't block the move if the payments can't be read.
          console.error("Could not check payments:", paymentsError);
        } else {
          const paid = (payments || []).reduce(
            (sum, row) => sum + (Number(row.amount) || 0),
            0
          );
          const balance = Math.max(item.talent_fee - paid, 0);

          if (balance > 0) {
            setPendingPayment({
              id,
              targetIndex,
              fee: item.talent_fee,
              paid,
              balance,
            });
            return;
          }
        }
      }

      moveProject(id, targetIndex);
    },
    [projects, moveProject]
  );

  function confirmBackMove() {
    if (pendingMove) moveProject(pendingMove.id, pendingMove.targetIndex);
    setPendingMove(null);
  }

  // `record` true: save the balance as a received payment, then complete.
  // `record` false: complete without recording any payment.
  async function confirmCompletion(record) {
    if (!pendingPayment || recordingPayment) return;

    const { id, targetIndex } = pendingPayment;

    if (record) {
      setRecordingPayment(true);

      const { error: paymentError } = await supabase.rpc("record_balance_payment", {
        p_event_id: id,
      });

      setRecordingPayment(false);

      if (paymentError) {
        console.error("Could not record balance payment:", paymentError);
        setError(paymentError.message || "Could not record the payment.");
        setPendingPayment(null);
        return;
      }
    }

    setPendingPayment(null);
    moveProject(id, targetIndex);
  }

  // Close the confirmation with the Escape key.
  useEffect(() => {
    if (!pendingMove) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setPendingMove(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingMove]);

  useEffect(() => {
    if (!pendingPayment) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !recordingPayment) setPendingPayment(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingPayment, recordingPayment]);

  /* ---- drag & drop ---- */
  function handleDragStart(e, id) {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
    setDraggingId(id);
  }

  function handleDragEnd() {
    setDraggingId(null);
    setDragOverStage(null);
  }

  function handleDrop(e, stageKey) {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || draggingId;
    setDragOverStage(null);
    setDraggingId(null);
    if (id) requestMove(id, STAGE_INDEX[stageKey]);
  }

  /* ---- grouping ---- */
  const grouped = useMemo(() => {
    const map = Object.fromEntries(STAGES.map((s) => [s.key, []]));
    projects.forEach((p) => map[p.stage].push(p));
    Object.values(map).forEach((list) => list.sort(sortProjects));
    return map;
  }, [projects]);

  /* ============ RENDER ============ */
  // No loading screen: render nothing for the brief auth check.
  if (authLoading) return null;

  if (!user) {
    return (
      <motion.p
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="mt-20 text-center text-sm text-slate-500"
      >
        Sign in to see your workflow.
      </motion.p>
    );
  }

  // Data for the confirmation dialogs
  const pendingItem = pendingMove ? projects.find((p) => p.id === pendingMove.id) : null;
  const pendingTarget = pendingMove ? STAGES[pendingMove.targetIndex] : null;
  const paymentItem = pendingPayment
    ? projects.find((p) => p.id === pendingPayment.id)
    : null;

  return (
    <MotionConfig reducedMotion="user">
      <div onDragEnd={handleDragEnd}>
        <motion.div
          className="mb-5"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: SMOOTH_EASE }}
        >
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white sm:text-2xl">
            Workflow
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Every shoot from your Schedule, from booking to delivery. Drag cards between stages or
            use the arrows.
          </p>
        </motion.div>

        <AnimatePresence>
          {notice && (
            <motion.div
              key="notice"
              initial={{ opacity: 0, y: -10, height: 0 }}
              animate={{ opacity: 1, y: 0, height: "auto" }}
              exit={{ opacity: 0, y: -10, height: 0 }}
              transition={{ duration: 0.3, ease: SMOOTH_EASE }}
              className="mb-4 overflow-hidden rounded-xl border border-amber-500/40 bg-amber-50 p-3 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
            >
              {notice}
            </motion.div>
          )}

          {error && (
            <motion.div
              key="error"
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: [0, -6, 6, -3, 3, 0] }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.4 }}
              className="mb-4 overflow-hidden rounded-xl border border-rose-500/40 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
            >
              {error}
            </motion.div>
          )}
        </AnimatePresence>

        <LayoutGroup>
          <div className="flex gap-4 overflow-x-auto pb-4 [scrollbar-width:thin] [scrollbar-color:rgb(203_213_225)_transparent] dark:[scrollbar-color:rgb(71_85_105)_transparent]">
            {STAGES.map((stage, i) => {
              const list = grouped[stage.key];
              const isOver = dragOverStage === stage.key;

              return (
                <motion.div
                  key={stage.key}
                  className="flex-shrink-0"
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.07, duration: 0.65, ease: SMOOTH_EASE }}
                >
                  <section
                    onDragOver={(e) => {
                      const dragged = projects.find((p) => p.id === draggingId);
                      const blocked = isFutureEvent(dragged) && STAGE_INDEX[stage.key] > 0;
                      if (blocked) {
                        e.dataTransfer.dropEffect = "none";
                        return;
                      }
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverStage !== stage.key) setDragOverStage(stage.key);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) setDragOverStage(null);
                    }}
                    onDrop={(e) => handleDrop(e, stage.key)}
                    className={`flex max-h-[calc(100vh-12rem)] w-72 flex-shrink-0 flex-col rounded-2xl border bg-white/70
                    transition-[transform,border-color,background-color,box-shadow] duration-300 ease-out
                    dark:bg-slate-900/70
                    ${
                      isOver
                        ? "scale-[1.015] border-sky-400 bg-sky-50/70 shadow-lg shadow-sky-500/10 dark:border-sky-500/70 dark:bg-sky-500/5"
                        : "border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    <header className="flex items-center justify-between gap-2 px-4 py-3">
                      <h3 className="flex min-w-0 items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        <span className={`h-2 w-2 flex-shrink-0 rounded-full ${stage.dot}`} />
                        <span className="truncate">{stage.label}</span>
                      </h3>

                      <motion.span
                        key={loading ? "loading" : list.length}
                        initial={{ scale: 1.3, opacity: 0.6 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: "spring", stiffness: 380, damping: 22 }}
                        className={`rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold tabular-nums
                        dark:bg-slate-800
                        ${stage.text}`}
                      >
                        {loading ? "–" : list.length}
                      </motion.span>
                    </header>

                    <div className="min-h-[7rem] flex-1 space-y-2.5 overflow-y-auto px-3 pb-3 [scrollbar-width:thin] [scrollbar-color:rgb(203_213_225)_transparent] dark:[scrollbar-color:rgb(71_85_105)_transparent]">
                      {loading ? (
                        // fixed 2s: pulsing placeholders, then the real cards pop in
                        Array.from({ length: SKELETON_COUNT }).map((_, n) => (
                          <SkeletonCard key={`sk-${n}`} delay={i * 0.05 + n * 0.06} />
                        ))
                      ) : list.length === 0 ? (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.5,
                            ease: SMOOTH_EASE,
                            delay: introDone ? 0 : 0.15 + i * 0.07,
                          }}
                          className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-600"
                        >
                          {isOver ? "Drop here" : "Nothing here"}
                        </motion.div>
                      ) : (
                        list.map((project, n) => (
                          <ProjectCard
                            key={project.id}
                            project={project}
                            dragging={draggingId === project.id}
                            onMove={requestMove}
                            onDragStart={handleDragStart}
                            // stagger only on first reveal, capped so long columns don't lag
                            delay={introDone ? 0 : 0.1 + i * 0.07 + Math.min(n, 6) * 0.07}
                            highlighted={highlightedProjectId === project.id}
                          />
                        ))
                      )}
                    </div>
                  </section>
                </motion.div>
              );
            })}
          </div>
        </LayoutGroup>

        {/* Confirmation for moving a card backwards — matches LensFlow modals. */}
        {typeof document !== "undefined" &&
          createPortal(
            <AnimatePresence>
              {pendingMove && pendingItem && pendingTarget && (
                <motion.div
                  key="confirm-back"
                  className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22, ease: SMOOTH_EASE }}
                  onClick={() => setPendingMove(null)}
                >
                  <motion.div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="confirm-back-title"
                    aria-describedby="confirm-back-description"
                    onClick={(e) => e.stopPropagation()}
                    initial={{ opacity: 0, scale: 0.96, y: 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.97, y: 10 }}
                    transition={{ duration: 0.3, ease: SMOOTH_EASE }}
                    className="relative flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {/* Header — same light/dark background as the other modals. */}
                    <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
                      <div className="min-w-0">
                        <h3
                          id="confirm-back-title"
                          className="text-lg font-bold text-slate-900 dark:text-white"
                        >
                          Are you sure you want to bring this back?
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Confirm this workflow change.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingMove(null)}
                        aria-label="Close confirmation"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-0 bg-transparent p-0 text-slate-500 shadow-none transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        <FiX aria-hidden="true" />
                      </button>
                    </div>

                    {/* Content */}
                    <div className="bg-white px-6 py-6 dark:bg-slate-900">
                      <p
                        id="confirm-back-description"
                        className="break-words text-sm leading-6 text-slate-600 dark:text-slate-300"
                      >
                        &ldquo;{pendingItem.name}&rdquo; will move from{" "}
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {STAGES[STAGE_INDEX[pendingItem.stage]].label}
                        </span>{" "}
                        back to{" "}
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {pendingTarget.label}
                        </span>
                        .
                      </p>
                    </div>

                    {/* Footer — outlined Cancel and solid blue confirmation. */}
                    <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() => setPendingMove(null)}
                        className="rounded-xl border border-slate-300 bg-transparent px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={confirmBackMove}
                        className="rounded-xl border border-transparent bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-400"
                      >
                        Yes, bring it back
                      </button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>,
            document.body
          )}

        {/* Completing an event that still has an unpaid balance. */}
        {typeof document !== "undefined" &&
          createPortal(
            <AnimatePresence>
              {pendingPayment && paymentItem && (
                <motion.div
                  key="confirm-payment"
                  className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22, ease: SMOOTH_EASE }}
                  onClick={() => {
                    if (!recordingPayment) setPendingPayment(null);
                  }}
                >
                  <motion.div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="confirm-payment-title"
                    aria-describedby="confirm-payment-description"
                    onClick={(e) => e.stopPropagation()}
                    initial={{ opacity: 0, scale: 0.96, y: 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.97, y: 10 }}
                    transition={{ duration: 0.3, ease: SMOOTH_EASE }}
                    className="relative flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
                      <div className="min-w-0">
                        <h3
                          id="confirm-payment-title"
                          className="text-lg font-bold text-slate-900 dark:text-white"
                        >
                          Did you receive the balance?
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Completing this event.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingPayment(null)}
                        disabled={recordingPayment}
                        aria-label="Close confirmation"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-0 bg-transparent p-0 text-slate-500 shadow-none transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        <FiX aria-hidden="true" />
                      </button>
                    </div>

                    <div className="bg-white px-6 py-6 dark:bg-slate-900">
                      <p
                        id="confirm-payment-description"
                        className="break-words text-sm leading-6 text-slate-600 dark:text-slate-300"
                      >
                        &ldquo;{paymentItem.name}&rdquo; still has an unpaid balance.
                        Record it as received to add it to your Dashboard.
                      </p>

                      <dl className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-700 dark:bg-slate-800/50">
                        <div className="flex items-center justify-between gap-3">
                          <dt className="text-slate-500 dark:text-slate-400">Agreed fee</dt>
                          <dd className="font-semibold text-slate-700 dark:text-slate-200">
                            {peso(pendingPayment.fee)}
                          </dd>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <dt className="text-slate-500 dark:text-slate-400">Already received</dt>
                          <dd className="font-semibold text-slate-700 dark:text-slate-200">
                            {peso(pendingPayment.paid)}
                          </dd>
                        </div>

                        <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-2 dark:border-slate-700">
                          <dt className="font-semibold text-slate-900 dark:text-white">Balance</dt>
                          <dd className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                            {peso(pendingPayment.balance)}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() => setPendingPayment(null)}
                        disabled={recordingPayment}
                        className="rounded-xl border border-slate-300 bg-transparent px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => confirmCompletion(false)}
                        disabled={recordingPayment}
                        className="rounded-xl border border-slate-300 bg-transparent px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Complete without recording
                      </button>
                      <button
                        type="button"
                        onClick={() => confirmCompletion(true)}
                        disabled={recordingPayment}
                        className="rounded-xl border border-transparent bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-400 disabled:opacity-60"
                      >
                        {recordingPayment ? "Recording..." : "Record payment & complete"}
                      </button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>,
            document.body
          )}
      </div>
    </MotionConfig>
  );
}

export default WorkflowPage;