
import { Component, useEffect, useState } from "react";

import {
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useOutletContext,
  useParams,
} from "react-router-dom";

import { FaBars } from "react-icons/fa";

import ClientPortalStyles from "./client/ClientPortalStyles";

import ClientAuth from "./client/components/ClientAuth";
import ClientSidebar from "./client/components/ClientSidebar";
import ClientHeader from "./client/components/ClientHeader";
import ClientRightPanel from "./client/components/ClientRightPanel";
import PortalSkeleton from "./client/components/PortalSkeleton";
import CodeForm from "./client/components/CodeForm";

import { useClientAuth } from "./client/hooks/useClientAuth";
import { useConnections } from "./client/hooks/useConnections";
import { usePortal } from "./client/hooks/usePortal";
import { useScrollReveal } from "./client/hooks/useScrollReveal";

import {
  CLIENT_BASE,
  ClientNavContext,
  useClientNav,
} from "./client/utils/clientRoutes";

import HomeTab from "./client/tabs/HomeTab";
import PortfolioTab from "./client/tabs/PortfolioTab";
import ScheduleTab from "./client/tabs/ScheduleTab";
import MyBookingsTab from "./client/tabs/MyBookingsTab";
import ReviewsTab from "./client/tabs/ReviewsTab";
import MessageTab from "./client/tabs/MessageTab";
import Profiletab from "./client/tabs/Profiletab";
import Settingstab from "./client/tabs/Settingstab";

// ==========================================
// TAB ERROR BOUNDARY
// ==========================================

class TabErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error(
      "Client tab crashed:",
      error,
      info?.componentStack
    );
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <div className="rounded-xl border border-dashed border-rose-500/40 px-4 py-10 text-center">
        <p className="text-sm font-medium text-rose-300">
          This page could not be displayed.
        </p>

        <p className="mt-2 break-words font-mono text-xs text-slate-400">
          {String(
            this.state.error?.message || this.state.error
          )}
        </p>
      </div>
    );
  }
}

// ==========================================
// TAB BRIDGE
// ==========================================

function TabBridge(props) {
  const Tab = props.component;
  const ctx = useOutletContext();

  return <Tab {...ctx} />;
}

// ==========================================
// XL SCREEN DETECTION
// ==========================================

function useIsXl() {
  const q = "(min-width: 1280px)";

  const [v, setV] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia(q).matches
  );

  useEffect(() => {
    const m = window.matchMedia(q);

    const h = (e) => setV(e.matches);

    m.addEventListener("change", h);

    return () => {
      m.removeEventListener("change", h);
    };
  }, []);

  return v;
}

// ==========================================
// CLIENT LAYOUT
// ==========================================

function ClientLayout() {
  const navigate = useNavigate();

  const { user, authLoading, signOut } = useClientAuth();

  const conn = useConnections(user, authLoading);

  const {
    portal,
    loading: portalLoading,
    error: portalError,
    reload,
  } = usePortal(conn.activeId);

  const isXl = useIsXl();

  // ==========================================
  // SIDEBAR STATE
  // ==========================================

  // Desktop: open by default.
  // Mobile/tablet: closed by default.

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 1024px)").matches
      : false
  );

  const toggleSidebar = () => {
    setSidebarOpen((prev) => !prev);
  };

  const closeSidebar = () => {
    setSidebarOpen(false);
  };

  // Keep the sidebar behavior correct when crossing
  // the desktop/mobile breakpoint.

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");

    const handleBreakpointChange = (event) => {
      setSidebarOpen(event.matches);
    };

    media.addEventListener("change", handleBreakpointChange);

    return () => {
      media.removeEventListener(
        "change",
        handleBreakpointChange
      );
    };
  }, []);

  // ==========================================
  // CLIENT NAVIGATION
  // ==========================================

  const { tabUrl, current } = useClientNav();

  const goTo = (id) => navigate(tabUrl(id));

  // Start at the top when changing pages.

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [current]);

  // Re-run the card reveal on tab changes and data updates.

  useScrollReveal(
    `${current}-${portal ? 1 : 0}-${conn.showCodeForm ? 1 : 0}`
  );

  // ==========================================
  // SIGN OUT
  // ==========================================

  const handleSignOut = async () => {
    const ok = await signOut();

    if (ok) {
      navigate("/login", { replace: true });
    }
  };

  // ==========================================
  // AUTHENTICATION STATES
  // ==========================================

  if (authLoading) {
    return (
      <div className="min-h-[50vh] px-4 py-16 text-center text-sm text-slate-500">
        Loading...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <ClientPortalStyles />
        <ClientAuth />
      </>
    );
  }

  // ==========================================
  // PORTAL CONTENT
  // ==========================================

  const showCodeForm =
    conn.noConnections || conn.showCodeForm;

  const errorText = portalError || conn.error;

  let content;

  // Profile and Settings belong to the customer's account.
  // They should work even without a connected photographer.

  if (current === "profile" || current === "settings") {
    content = (
      <div key={current} className="lf-page">
        <TabErrorBoundary key={current}>
          <Outlet
            context={{
              portal,
              activeId: conn.activeId,
              reload,
              goTo,
            }}
          />
        </TabErrorBoundary>
      </div>
    );
  } else if (
    conn.loading &&
    conn.connections.length === 0
  ) {
    content = <PortalSkeleton />;
  } else if (showCodeForm) {
    content = (
      <div className="py-3 sm:py-6">
        <CodeForm
          onConnect={conn.connect}
          connecting={conn.connecting}
          error={conn.codeError}
          onCancel={
            conn.showCodeForm && !conn.noConnections
              ? conn.closeCodeForm
              : null
          }
        />
      </div>
    );
  } else if (portalLoading && !portal) {
    content = <PortalSkeleton />;
  } else if (errorText) {
    content = (
      <p className="rounded-xl border border-dashed border-rose-500/40 py-10 text-center text-sm text-rose-300">
        {errorText}
      </p>
    );
  } else if (portal) {
    content = (
      <div key={current} className="lf-page">
        <TabErrorBoundary key={current}>
          <Outlet
            context={{
              portal,
              activeId: conn.activeId,
              reload,
              goTo,
            }}
          />
        </TabErrorBoundary>
      </div>
    );
  } else {
    content = (
      <div className="rounded-xl border border-dashed border-slate-700 px-4 py-10 text-center">
        <p className="text-sm font-medium text-slate-200">
          Photographer portal is empty
        </p>

        <p className="mt-1 text-xs text-slate-500">
          The connection is active, but the portal did not
          return a profile to display.
        </p>
      </div>
    );
  }

  // ==========================================
  // MAIN CLIENT PORTAL LAYOUT
  // ==========================================

  return (
    <div
      className="
        client-portal custom-scrollbar
        relative isolate
        min-h-screen w-full
        overflow-x-hidden
        bg-slate-50
        text-slate-900
        dark:bg-[#070D1D]
        dark:text-slate-100
      "
    >
      <ClientPortalStyles />

      {/* AURORA BACKGROUND */}

      <div
        className="
          pointer-events-none
          fixed inset-0 z-0
          overflow-hidden
        "
        aria-hidden="true"
      >
        <span className="lf-orb lf-orb-1" />
        <span className="lf-orb lf-orb-2" />
        <span className="lf-orb lf-orb-3" />
      </div>

      {/* ======================================
          MAIN LAYOUT WRAPPER
         ====================================== */}

      <div
        className="
          relative z-10
          mx-auto
          flex min-h-screen
          w-full max-w-[1600px]
        "
      >
        {/* CUSTOMER SIDEBAR */}

        <ClientSidebar
          onSignOut={handleSignOut}
          isOpen={sidebarOpen}
          onToggle={toggleSidebar}
          onClose={closeSidebar}
        />

        {/* ====================================
            MAIN CONTENT
           ==================================== */}

        <div
          className="
            min-w-0 flex-1
            transition-[margin] duration-300
          "
        >
          <ClientHeader
            connections={conn.connections}
            activeId={conn.activeId}
            onSelect={conn.setActiveId}
            showCodeButton={!conn.noConnections && !isXl}
            onOpenCode={conn.openCodeForm}
            onSignOut={handleSignOut}
            sidebarOpen={sidebarOpen}
            onToggleSidebar={toggleSidebar}
          />

          <main className="px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
            <div className="mx-auto w-full max-w-[1500px]">
              {content}
            </div>
          </main>
        </div>

        {/* ====================================
            DESKTOP SIDEBAR REOPEN BUTTON
            Visible at xl when header is hidden.
           ==================================== */}

        {!sidebarOpen && (
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Show sidebar"
            title="Show sidebar"
            className="
              fixed left-4 top-4 z-30
              hidden xl:flex
              h-10 w-10
              items-center justify-center
              rounded-lg
              border border-slate-200
              bg-white
              text-slate-600
              shadow-md
              transition-all duration-200
              hover:border-sky-300
              hover:bg-sky-50
              hover:text-sky-600
              focus-visible:outline-none
              focus-visible:ring-2
              focus-visible:ring-sky-400
              dark:border-slate-700
              dark:bg-[#0B1120]
              dark:text-slate-300
              dark:hover:bg-slate-800
              dark:hover:text-sky-400
            "
          >
            <FaBars aria-hidden="true" />
          </button>
        )}

        {/* ====================================
            RIGHT PANEL
            Enter Connection Code + My Photographers
            XL screens only
           ==================================== */}

        {!conn.noConnections && (
          <ClientRightPanel
            connections={conn.connections}
            activeId={conn.activeId}
            portal={portal}
            onSelect={conn.setActiveId}
            onOpenCode={conn.openCodeForm}
          />
        )}
      </div>
    </div>
  );
}

// ==========================================
// CLIENT PORTAL ROUTES
// ==========================================

function ClientPortalPage() {
  const params = useParams();

  const { search } = useLocation();

  const queryMode = params["*"] === undefined;

  const tab =
    new URLSearchParams(search).get("tab") || "home";

  const home = (
    <Navigate
      to={
        queryMode
          ? `${CLIENT_BASE}?tab=home`
          : `${CLIENT_BASE}/home`
      }
      replace
    />
  );

  // Query mode: point the inner routes at /customer/<tab>

  const location = queryMode
    ? { pathname: `${CLIENT_BASE}/${tab}` }
    : undefined;

  return (
    <ClientNavContext.Provider value={{ queryMode }}>
      <Routes location={location}>
        <Route element={<ClientLayout />}>
          <Route index element={home} />

          <Route
            path="home"
            element={<TabBridge component={HomeTab} />}
          />

          <Route
            path="portfolio"
            element={<TabBridge component={PortfolioTab} />}
          />

          <Route
            path="schedule"
            element={<TabBridge component={ScheduleTab} />}
          />

          <Route
            path="bookings"
            element={<TabBridge component={MyBookingsTab} />}
          />

          <Route
            path="reviews"
            element={<TabBridge component={ReviewsTab} />}
          />

          <Route
            path="messages"
            element={<TabBridge component={MessageTab} />}
          />

          <Route
            path="profile"
            element={<TabBridge component={Profiletab} />}
          />

          <Route
            path="settings"
            element={<TabBridge component={Settingstab} />}
          />

          <Route path="*" element={home} />
        </Route>
      </Routes>
    </ClientNavContext.Provider>
  );
}

export default ClientPortalPage;
