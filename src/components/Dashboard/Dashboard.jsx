import { useCallback, useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";

import UpcomingSchedule from "./UpcomingSchedule";
import RecentProjects from "./RecentProjects";
import WorkflowSummary from "./WorkflowSummary";
import RevenueChart from "./RevenueChart";
import BookingRequests from "../Schedule/BookingRequests";

import { supabase } from "../../lib/supabaseClient";

const peso = (n) =>
  n === null ? "–" : `₱${Math.round(Number(n) || 0).toLocaleString("en-PH")}`;

const sumPaid = (rows) =>
  (rows || []).reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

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

// Returns [start, end) for a period, or null for "all time". Weeks start Monday.
function getRange(key) {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const monday = d - ((now.getDay() + 6) % 7);
  const date = (yy, mm, dd) => new Date(yy, mm, dd);

  switch (key) {
    case "today":
      return [date(y, m, d), date(y, m, d + 1)];
    case "yesterday":
      return [date(y, m, d - 1), date(y, m, d)];
    case "week":
      return [date(y, m, monday), date(y, m, monday + 7)];
    case "month":
      return [date(y, m, 1), date(y, m + 1, 1)];
    case "lastMonth":
      return [date(y, m - 1, 1), date(y, m, 1)];
    case "year":
      return [date(y, 0, 1), date(y + 1, 0, 1)];
    case "lastYear":
      return [date(y - 1, 0, 1), date(y, 0, 1)];
    default:
      return null;
  }
}

// One figure with a plain label. A small rose dot marks what needs action.
function Figure({ label, value, hint, alert = false, loading }) {
  return (
    <div className="bg-slate-900 px-6 py-5">
      <p className="flex items-center gap-2 text-sm text-slate-400">
        {label}
        {alert && <span className="h-2 w-2 rounded-full bg-rose-400" />}
      </p>
      {loading ? (
        <div className="mt-3 h-10 w-20 animate-pulse rounded bg-slate-500/20" />
      ) : (
        <p className="mt-2 text-4xl font-bold tabular-nums text-white">
          {value ?? "–"}
        </p>
      )}
      <p className={`mt-2 text-xs ${alert ? "text-rose-300" : "text-slate-500"}`}>
        {loading ? "Loading…" : hint}
      </p>
    </div>
  );
}

// A thin-bordered panel. The 1px grid gap draws the dividers.
const PANEL =
  "grid gap-px overflow-hidden rounded-2xl border border-slate-800 bg-slate-800";

function Dashboard() {
  const { reportPageReady, routeKey } = useOutletContext();

  const [period, setPeriod] = useState(() => {
    try {
      const saved = localStorage.getItem(PERIOD_STORAGE_KEY);
      return PERIODS.some((p) => p.key === saved) ? saved : "month";
    } catch {
      return "month";
    }
  });
  const [stats, setStats] = useState({
    clientsToday: null,
    upcomingClients: null,
    editing: null,
    requests: null,
    cancelRequests: 0,
    collected: null,
    toCollect: null,
    held: 0,
    events: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const requestId = useRef(0); // ignore results from older requests

  useEffect(() => {
    if (!loading) reportPageReady(routeKey);
  }, [loading, reportPageReady, routeKey]);

  const choosePeriod = (key) => {
    setPeriod(key);
    try {
      localStorage.setItem(PERIOD_STORAGE_KEY, key);
    } catch {
      /* storage unavailable */
    }
  };

  const fetchStats = useCallback(async () => {
    const myRequest = ++requestId.current;
    const range = getRange(period);
    const [today, tomorrow] = getRange("today").map((d) => d.toISOString());
    const notCancelled = "status.is.null,status.neq.cancelled";

    let payments = supabase.from("event_payments").select("amount");
    if (range) {
      payments = payments
        .gte("paid_at", range[0].toISOString())
        .lt("paid_at", range[1].toISOString());
    }

    const results = await Promise.all([
      supabase.from("projects").select("stage"),
      supabase
        .from("schedule_events")
        .select("client")
        .gte("start_time", today)
        .lt("start_time", tomorrow)
        .or(notCancelled),
      supabase
        .from("schedule_events")
        .select("client")
        .gte("start_time", tomorrow)
        .is("project_id", null)
        .or(notCancelled),
      payments,
      supabase
        .from("schedule_events")
        .select("talent_fee, start_time, status, event_payments(amount)"),
      supabase
        .from("booking_requests")
        .select("id", { count: "exact", head: true })
        .in("status", ["pending", "awaiting_dp"]),
      supabase
        .from("booking_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "approved")
        .not("cancel_requested_at", "is", null),
    ]);

    if (myRequest !== requestId.current) return;

    results.forEach((r) => {
      if (r.error) console.error("Dashboard load failed:", r.error.message);
    });
    const [projects, todayEv, upcomingEv, paid, allEv, newReq, cancelReq] = results;

    const uniqueClients = (res) =>
      res.error ? null : new Set(res.data.map((e) => e.client).filter(Boolean)).size;

    let toCollect = null;
    let held = 0;
    let events = 0;

    if (!allEv.error) {
      toCollect = 0;
      allEv.data.forEach((ev) => {
        if (ev.status === "cancelled") return;
        const start = new Date(ev.start_time);
        if (range && (start < range[0] || start >= range[1])) return;

        const got = sumPaid(ev.event_payments);
        events += 1;
        toCollect += Math.max((Number(ev.talent_fee) || 0) - got, 0);
        if (start > new Date()) held += got;
      });
    }

    setStats({
      clientsToday: uniqueClients(todayEv),
      upcomingClients: uniqueClients(upcomingEv),
      editing: projects.error
        ? null
        : projects.data.filter((p) => p.stage === "editing").length,
      requests: newReq.error ? null : newReq.count || 0,
      cancelRequests: cancelReq.count || 0,
      collected: paid.error ? null : sumPaid(paid.data),
      toCollect,
      held,
      events,
    });
    setLoading(false);
  }, [period]);

  const refreshAll = useCallback(() => {
    fetchStats();
    setRefreshTick((t) => t + 1);
  }, [fetchStats]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  // Refresh on tab focus and every 15 seconds while visible.
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) refreshAll();
    }, 15000);
    window.addEventListener("focus", refreshAll);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refreshAll);
    };
  }, [refreshAll]);

  const totalRequests =
    stats.requests === null ? null : stats.requests + stats.cancelRequests;

  let requestsHint = "All caught up";
  if (totalRequests === null) requestsHint = "Could not load";
  else if (totalRequests > 0) {
    requestsHint = stats.cancelRequests
      ? `Needs your reply (${stats.cancelRequests} to cancel)`
      : "Needs your reply";
  }

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const dateLine = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm text-slate-500">{dateLine}</p>
        <h2 className="mt-1 text-3xl font-bold text-white">
          {greeting}
        </h2>
      </div>

      <BookingRequests hideWhenEmpty onBooked={refreshAll} />

      <section>
        <h3 className="mb-3 text-sm font-semibold text-white">Work</h3>
        <div className={`${PANEL} grid-cols-2 lg:grid-cols-4`}>
          <Figure
            loading={loading}
            label="Booking requests"
            value={totalRequests}
            hint={requestsHint}
            alert={totalRequests > 0}
          />
          <Figure
            loading={loading}
            label="Clients today"
            value={stats.clientsToday}
            hint="On the schedule"
          />
          <Figure
            loading={loading}
            label="Upcoming clients"
            value={stats.upcomingClients}
            hint="From tomorrow on"
          />
          <Figure
            loading={loading}
            label="Projects editing"
            value={stats.editing}
            hint="In progress"
          />
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-white">Money</h3>
          <select
            aria-label="Period for money totals"
            value={period}
            onChange={(e) => choosePeriod(e.target.value)}
            className="rounded-full border border-slate-800 bg-slate-900 px-4 py-1.5 text-sm text-slate-300"
          >
            {PERIODS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div className={`${PANEL} grid-cols-1 sm:grid-cols-2`}>
          <Figure
            loading={loading}
            label="Collected"
            value={peso(stats.collected)}
            hint="Cash received"
          />
          <Figure
            loading={loading}
            label="To collect"
            value={peso(stats.toCollect)}
            hint={`Balance from ${stats.events} event${stats.events === 1 ? "" : "s"}${
              stats.held > 0 ? `. Downpayments held: ${peso(stats.held)}` : ""
            }`}
          />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <UpcomingSchedule refreshTick={refreshTick} />
        </div>
        <RecentProjects />
      </div>

      <WorkflowSummary refreshTick={refreshTick} />
      <RevenueChart refreshTick={refreshTick} />
    </div>
  );
}

export default Dashboard;