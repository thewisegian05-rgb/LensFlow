import { useCallback, useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";

import {
  FaUsers,
  FaCalendarDay,
  FaHourglassHalf,
  FaPhotoVideo,
  FaFolder,
  FaCoins,
  FaCalendarCheck,
  FaInbox,
  FaChevronDown,
  FaCheck,
  FaRegCalendarAlt,
} from "react-icons/fa";

import UpcomingSchedule from "./UpcomingSchedule";
import RecentProjects from "./RecentProjects";
import WorkflowSummary from "./WorkflowSummary";
import RevenueChart from "./RevenueChart";
import BookingRequests from "../Schedule/BookingRequests";

import { supabase } from "../../lib/supabaseClient";

const peso = (n) => `₱${Math.round(Number(n) || 0).toLocaleString("en-PH")}`;

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/* ------------------------------------------------------------------ */
/* Period filter                                                       */
/* ------------------------------------------------------------------ */
const PERIODS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "lastMonth", label: "Last month" },
  { key: "year", label: "This year" },
  { key: "lastYear", label: "Last year" },
  { key: "all", label: "All time" },
];

const PERIOD_STORAGE_KEY = "dashboard.period";

const addDays = (date, n) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);

// Returns [start, end) for a period, or null for "all time".
// Weeks run Monday to Sunday.
function getRange(key) {
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const y = now.getFullYear();
  const m = now.getMonth();

  switch (key) {
    case "today":
      return [day, addDays(day, 1)];
    case "yesterday":
      return [addDays(day, -1), day];
    case "week": {
      const start = addDays(day, -((day.getDay() + 6) % 7));
      return [start, addDays(start, 7)];
    }
    case "month":
      return [new Date(y, m, 1), new Date(y, m + 1, 1)];
    case "lastMonth":
      return [new Date(y, m - 1, 1), new Date(y, m, 1)];
    case "year":
      return [new Date(y, 0, 1), new Date(y + 1, 0, 1)];
    case "lastYear":
      return [new Date(y - 1, 0, 1), new Date(y, 0, 1)];
    default:
      return null;
  }
}

function rangeLabel(key) {
  const range = getRange(key);
  if (!range) return "Every date on record";

  const first = range[0];
  const last = addDays(range[1], -1);
  const short = { month: "short", day: "numeric" };
  const full = { month: "short", day: "numeric", year: "numeric" };

  if (first.getTime() === last.getTime()) {
    return first.toLocaleDateString("en-US", full);
  }

  return `${first.toLocaleDateString("en-US", short)} – ${last.toLocaleDateString(
    "en-US",
    full
  )}`;
}

/* ------------------------------------------------------------------ */
/* The animates can count up from 0 to target once ready*/
/* ------------------------------------------------------------------ */
function useCountUp(target, ready, duration = 900) {
  const [display, setDisplay] = useState(0);
  const frame = useRef(null);
  const from = useRef(0); // last value shown, so refreshes count from there

  useEffect(() => {
    if (!ready || target === null || target === undefined) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (reduceMotion || target === 0 || from.current === target) {
      setDisplay(target);
      from.current = target;
      return;
    }

    const start = performance.now();
    const begin = from.current;

    const tick = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3); // ease-out
      const value = Math.round(begin + (target - begin) * eased);
      from.current = value;
      setDisplay(value);
      if (progress < 1) frame.current = requestAnimationFrame(tick);
    };

    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [target, ready, duration]);

  return display;
}

/* -------------- Stat cell (sits inside the Overview panel) ------------- */
function StatCell({
  title,
  value, // number | null (null shows a dash)
  subtitle,
  icon,
  iconClass,
  dot = "bg-slate-600",
  loading,
  index = 0,
  format = (n) => String(n),
}) {
  const animated = useCountUp(value, !loading);

  // Loading state: skeleton with the same size as the real cell
  if (loading) {
    return (
      <div className="bg-slate-900 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="h-3 w-24 animate-pulse rounded bg-slate-500/20" />
            <div className="mt-3 h-8 w-20 animate-pulse rounded bg-slate-500/20" />
            <div className="mt-3 h-3 w-32 animate-pulse rounded bg-slate-500/15" />
          </div>
          <div className="h-9 w-9 flex-shrink-0 animate-pulse rounded-full bg-slate-500/20" />
        </div>
      </div>
    );
  }

  return (
    <div
      className="group dash-reveal cursor-default bg-slate-900 p-5 transition-colors duration-300 hover:bg-slate-500/10"
      style={{ animationDelay: `${index * 60}ms` }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 origin-left transition-transform duration-300 ease-out group-hover:scale-[1.07]">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {title}
          </p>
          <h3 className="mt-2 text-3xl font-bold tabular-nums text-white">
            {value === null ? "–" : format(animated)}
          </h3>
          <p className="mt-1.5 flex items-center gap-1.5 truncate text-xs text-slate-500">
            <span className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${dot}`} />
            <span className="truncate">{subtitle}</span>
          </p>
        </div>

        <div
          className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-sm transition-transform duration-300 ease-out group-hover:scale-[1.15] ${iconClass}`}
        >
          {icon}
        </div>
      </div>
    </div>
  );
}

/* Makes whatever is inside grow a little when the mouse is over it */
function Grow({ wide = false, children }) {
  return (
    <div
      className={`relative h-full transition-transform duration-300 ease-out hover:z-10 ${
        wide ? "hover:scale-[1.01]" : "hover:scale-[1.025]"
      }`}
    >
      {children}
    </div>
  );
}

/* Wrapper that fades its children in (used for the lower sections) */
function Reveal({ delay = 0, className = "", children }) {
  return (
    <div
      className={`dash-reveal ${className}`}
      style={{ animationDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

/* Dropdown for choosing the overview period */
function PeriodDropdown({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  // Close when clicking outside or pressing Escape.
  useEffect(() => {
    if (!open) return;

    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };

    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = PERIODS.find((p) => p.key === value) || PERIODS[3];

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium text-slate-200 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
          open
            ? "border-sky-400/60 bg-slate-800"
            : "border-slate-700 bg-slate-800/60 hover:border-slate-600"
        }`}
      >
        <FaRegCalendarAlt className="text-[11px] text-sky-400" />
        {current.label}
        <FaChevronDown
          className={`text-[9px] text-slate-500 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label="Overview period"
          className="absolute left-0 z-30 mt-1.5 w-44 overflow-hidden rounded-lg border border-slate-700 bg-slate-900 py-1 shadow-xl shadow-black/40"
        >
          {PERIODS.map((p) => {
            const active = p.key === value;

            return (
              <li
                key={p.key}
                role="option"
                aria-selected={active}
                className={p.key === "all" ? "mt-1 border-t border-slate-800 pt-1" : ""}
              >
                <button
                  type="button"
                  onClick={() => {
                    onChange(p.key);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition ${
                    active
                      ? "bg-sky-500/10 font-semibold text-sky-300"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  {p.label}
                  {active && <FaCheck className="text-[10px]" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Dashboard() {
  const { reportPageReady, routeKey } = useOutletContext();

  // Which period the Clients / Collected / To Collect cards cover.
  const [period, setPeriod] = useState(() => {
    try {
      const saved = localStorage.getItem(PERIOD_STORAGE_KEY);
      return PERIODS.some((p) => p.key === saved) ? saved : "month";
    } catch {
      return "month";
    }
  });

  const [stats, setStats] = useState({
    clientsToday: 0,
    pendingClients: 0,
    editing: 0,
    totalFolders: 0,
    periodClients: null, // distinct clients with events in the period
    periodEvents: 0, // events in the period
    collectedFees: null, // cash received in the period
    upcomingFees: null, // balance still owed on events in the period
    heldDownpayments: 0,
    requests: null, // new requests (waiting for a quote or a downpayment)
    cancelRequests: 0, // booked events the client asked to cancel
  });
  const [loadingStats, setLoadingStats] = useState(true);
  // Bumped on every refresh so the sections below reload too.
  const [refreshTick, setRefreshTick] = useState(0);

  // Ignore results from an older request when the period changes quickly.
  const requestId = useRef(0);
  const firstLoad = useRef(true);

  // Tell the layout the page has finished its first load.
  useEffect(() => {
    if (!loadingStats) {
      reportPageReady(routeKey);
    }
  }, [loadingStats, reportPageReady, routeKey]);

  const choosePeriod = (key) => {
    setPeriod(key);

    try {
      localStorage.setItem(PERIOD_STORAGE_KEY, key);
    } catch {
      /* storage unavailable, the choice just won't be remembered */
    }
  };

  // `silent` refreshes the numbers without the loading skeleton.
  const fetchStats = useCallback(
    async (silent = false) => {
      const myRequest = ++requestId.current;

      if (!silent) setLoadingStats(true);

      const range = getRange(period);

      const inRange = (iso) => {
        if (!range) return true;
        const t = new Date(iso).getTime();
        return t >= range[0].getTime() && t < range[1].getTime();
      };

      const { data: projects, error: projectsError } = await supabase
        .from("projects")
        .select("stage");

      if (projectsError) {
        console.error("Failed to load project stats:", projectsError.message);
        setLoadingStats(false);
        return;
      }

      const editing = projects.filter((p) => p.stage === "editing").length;

      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);

      const startOfTomorrow = new Date(startOfToday);
      startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);

      const { data: todayEvents, error: todayError } = await supabase
        .from("schedule_events")
        .select("client")
        .gte("start_time", startOfToday.toISOString())
        .lt("start_time", startOfTomorrow.toISOString())
        .or("status.is.null,status.neq.cancelled"); // cancelled events don't count

      if (todayError) {
        console.error("Failed to load today's clients:", todayError.message);
        setLoadingStats(false);
        return;
      }

      const clientsToday = new Set(
        todayEvents.map((e) => e.client).filter(Boolean)
      ).size;

      const { data: pendingEvents, error: pendingError } = await supabase
        .from("schedule_events")
        .select("client")
        .gte("start_time", startOfTomorrow.toISOString())
        .is("project_id", null)
        .or("status.is.null,status.neq.cancelled"); // cancelled events don't count

      if (pendingError) {
        console.error("Failed to load pending clients:", pendingError.message);
        setLoadingStats(false);
        return;
      }

      const pendingClients = new Set(
        pendingEvents.map((e) => e.client).filter(Boolean)
      ).size;

      const { count: folderCount, error: folderError } = await supabase
        .from("folders")
        .select("id", { count: "exact", head: true });

      if (folderError) {
        console.error("Failed to load folder count:", folderError.message);
        setLoadingStats(false);
        return;
      }

      // Money and clients for the selected period. "Collected" is cash
      // actually received in the period (by payment date). "To collect" is
      // what clients still owe on events in the period. Not essential, so a
      // failure here just shows a dash.
      let collectedFees = null;
      let upcomingFees = null;
      let heldDownpayments = 0;
      let periodClients = null;
      let periodEvents = 0;

      let paymentsQuery = supabase.from("event_payments").select("amount");

      if (range) {
        paymentsQuery = paymentsQuery
          .gte("paid_at", range[0].toISOString())
          .lt("paid_at", range[1].toISOString());
      }

      const { data: periodPayments, error: periodPayError } =
        await paymentsQuery;

      if (periodPayError) {
        console.error("Failed to load collected fees:", periodPayError.message);
      } else {
        collectedFees = periodPayments.reduce(
          (sum, row) => sum + (Number(row.amount) || 0),
          0
        );
      }

      const { data: allEvents, error: allEventsError } = await supabase
        .from("schedule_events")
        .select("client, talent_fee, start_time, status, event_payments(amount)");

      if (allEventsError) {
        console.error("Failed to load balances:", allEventsError.message);
      } else {
        const nowMs = Date.now();
        const clientSet = new Set();
        upcomingFees = 0;

        allEvents.forEach((ev) => {
          if (ev.status === "cancelled") return; // downpayment kept, nothing owed
          if (!inRange(ev.start_time)) return;

          periodEvents += 1;
          if (ev.client) clientSet.add(ev.client);

          const collected = (ev.event_payments || []).reduce(
            (sum, p) => sum + (Number(p.amount) || 0),
            0
          );

          upcomingFees += Math.max((Number(ev.talent_fee) || 0) - collected, 0);

          // Money already received for shoots that have not happened yet.
          if (new Date(ev.start_time).getTime() > nowMs) heldDownpayments += collected;
        });

        periodClients = clientSet.size;
      }

      // Client booking requests that need your attention.
      // 1) New requests still waiting for your quote or a downpayment.
      let requests = null;

      const { count: requestCount, error: requestError } = await supabase
        .from("booking_requests")
        .select("id", { count: "exact", head: true })
        .in("status", ["pending", "awaiting_dp"]);

      if (requestError) {
        console.error("Failed to load booking requests:", requestError.message);
      } else {
        requests = requestCount || 0;
      }

      // 2) Booked events where the client asked to cancel. These count as
      //    requests too, since they are waiting on your answer.
      let cancelRequests = 0;

      const { count: cancelCount, error: cancelError } = await supabase
        .from("booking_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "approved")
        .not("cancel_requested_at", "is", null);

      if (cancelError) {
        console.error("Failed to load cancellation requests:", cancelError.message);
      } else {
        cancelRequests = cancelCount || 0;
      }

      // A newer request (different period) has started; drop this result.
      if (myRequest !== requestId.current) return;

      setStats({
        clientsToday,
        pendingClients,
        editing,
        totalFolders: folderCount || 0,
        periodClients,
        periodEvents,
        collectedFees,
        upcomingFees,
        heldDownpayments,
        requests,
        cancelRequests,
      });
      setLoadingStats(false);
    },
    [period]
  );

  const refreshAll = useCallback(() => {
    fetchStats(true);
    setRefreshTick((t) => t + 1);
  }, [fetchStats]);

  // Show the skeleton on the very first load only. Changing the period
  // refreshes the numbers quietly and counts from the old value.
  useEffect(() => {
    fetchStats(!firstLoad.current);
    firstLoad.current = false;
  }, [fetchStats]);

  // Keep the dashboard current without a page reload: when you come back to
  // this tab, and every 15 seconds while it is open and visible.
  useEffect(() => {
    const onFocus = () => refreshAll();
    const timer = setInterval(() => {
      if (!document.hidden) refreshAll();
    }, 15000);

    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(timer);
    };
  }, [refreshAll]);

  const periodLabel =
    PERIODS.find((p) => p.key === period)?.label || "This month";

  // Booking Requests card = new requests + cancellation requests
  const totalRequests =
    stats.requests === null ? null : stats.requests + stats.cancelRequests;

  let requestsSubtitle = "All caught up";
  if (totalRequests > 0) {
    if (stats.cancelRequests === 0) {
      requestsSubtitle = "Awaiting your quote";
    } else if (stats.requests === 0) {
      requestsSubtitle = `${plural(stats.cancelRequests, "cancellation request")} to review`;
    } else {
      requestsSubtitle = `${stats.requests} new · ${plural(
        stats.cancelRequests,
        "cancellation"
      )}`;
    }
  }

  const currentHour = new Date().getHours();
  const greeting =
    currentHour < 12
      ? "Good morning"
      : currentHour < 18
        ? "Good afternoon"
        : "Good evening";

  const dateLine = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div>
      {/* Slim loading bar while the numbers are being fetched */}
      {loadingStats && (
        <div className="mb-4 h-0.5 w-full overflow-hidden rounded bg-slate-500/20">
          <div className="dash-loadbar h-full w-1/3 rounded bg-sky-400" />
        </div>
      )}

      {/* Dashboard Header */}
      <div className="mb-5">
        <h2 className="text-3xl font-bold text-white">
          Dashboard
        </h2>

        <p className="mt-1 text-xl font-medium text-sky-400">
          {greeting}!
        </p>

        <p className="mt-1 min-h-[1.5rem] text-slate-400">
          {dateLine}
          {!loadingStats && (
            <span className="dash-fade">
              {` · ${
                stats.clientsToday > 0
                  ? `${plural(stats.clientsToday, "client")} today`
                  : "Nothing scheduled today"
              }`}
            </span>
          )}
        </p>
      </div>

      {/* New client booking requests (only shows when there are some) */}
      <BookingRequests hideWhenEmpty onBooked={refreshAll} />

      {/* Overview: one connected panel, divided by thin lines */}
      <section className="mb-4 overflow-hidden rounded-xl border border-slate-700 bg-slate-900">
        <header className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            Overview
          </h3>
          <span className="text-xs text-slate-500">Live from your schedule</span>
        </header>

        {/* Period filter */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-800 bg-slate-900/60 px-5 py-3">
          <PeriodDropdown value={period} onChange={choosePeriod} />

          <p className="text-xs text-slate-500">
            <span className="font-medium text-slate-300">
              {rangeLabel(period)}
            </span>
            <span className="hidden sm:inline">
              {" "}
              · applies to Clients, Collected and To Collect
            </span>
          </p>
        </div>

        <div className="grid grid-cols-1 gap-px bg-slate-800 sm:grid-cols-2 lg:grid-cols-4">
          <StatCell
            index={0}
            loading={loadingStats}
            title="Clients"
            value={stats.periodClients}
            subtitle={
              stats.periodEvents === 0
                ? `No events · ${periodLabel}`
                : `${plural(stats.periodEvents, "event")} · ${periodLabel}`
            }
            dot="bg-teal-400"
            icon={<FaUsers />}
            iconClass="bg-teal-500/10 text-teal-400"
          />
          <StatCell
            index={1}
            loading={loadingStats}
            title="Clients Today"
            value={stats.clientsToday}
            subtitle={stats.clientsToday === 0 ? "Nothing today" : "On the schedule"}
            dot="bg-amber-400"
            icon={<FaCalendarDay />}
            iconClass="bg-amber-500/10 text-amber-400"
          />
          <StatCell
            index={2}
            loading={loadingStats}
            title="Pending Clients"
            value={stats.pendingClients}
            subtitle={stats.pendingClients === 0 ? "None pending" : "From tomorrow on"}
            dot="bg-violet-400"
            icon={<FaHourglassHalf />}
            iconClass="bg-violet-500/10 text-violet-400"
          />
          <StatCell
            index={3}
            loading={loadingStats}
            title="Booking Requests"
            value={totalRequests}
            subtitle={requestsSubtitle}
            dot={totalRequests > 0 ? "bg-rose-400" : "bg-emerald-400"}
            icon={<FaInbox />}
            iconClass="bg-rose-500/10 text-rose-400"
          />
          <StatCell
            index={4}
            loading={loadingStats}
            title="Collected"
            value={stats.collectedFees}
            format={(n) => `₱${n.toLocaleString("en-PH")}`}
            subtitle={`Cash received · ${periodLabel}`}
            dot="bg-emerald-400"
            icon={<FaCoins />}
            iconClass="bg-emerald-500/10 text-emerald-400"
          />
          <StatCell
            index={5}
            loading={loadingStats}
            title="To Collect"
            value={stats.upcomingFees}
            format={(n) => `₱${n.toLocaleString("en-PH")}`}
            subtitle={
              stats.heldDownpayments > 0
                ? `${peso(stats.heldDownpayments)} held as downpayments`
                : `Balance owed · ${periodLabel}`
            }
            dot="bg-orange-400"
            icon={<FaCalendarCheck />}
            iconClass="bg-orange-500/10 text-orange-400"
          />
          <StatCell
            index={6}
            loading={loadingStats}
            title="Projects Editing"
            value={stats.editing}
            subtitle={stats.editing === 0 ? "Nothing in editing" : "In progress"}
            dot="bg-fuchsia-400"
            icon={<FaPhotoVideo />}
            iconClass="bg-fuchsia-500/10 text-fuchsia-400"
          />
          <StatCell
            index={7}
            loading={loadingStats}
            title="Total Folders"
            value={stats.totalFolders}
            subtitle={stats.totalFolders === 0 ? "No folders yet" : "Across Media Storage"}
            dot="bg-sky-400"
            icon={<FaFolder />}
            iconClass="bg-pink-500/10 text-pink-400"
          />
        </div>
      </section>

      {/* The day-to-day info comes first */}
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Reveal delay={200} className="lg:col-span-2">
          <UpcomingSchedule refreshTick={refreshTick} />
        </Reveal>
        <Reveal delay={260} className="h-full">
          <Grow>
            <RecentProjects />
          </Grow>
        </Reveal>
      </div>

      <Reveal delay={320} className="mb-4">
        <Grow wide>
          <WorkflowSummary refreshTick={refreshTick} />
        </Grow>
      </Reveal>

      <Reveal delay={380}>
        <RevenueChart refreshTick={refreshTick} />
      </Reveal>
    </div>
  );
}

export default Dashboard;