
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { Link } from "react-router-dom";
import { supabase } from "../../../lib/supabaseClient";
import { useClientNav } from "../utils/clientRoutes";

import {
  FaCameraRetro,
  FaHome,
  FaRegImage,
  FaCalendarAlt,
  FaHeart,
  FaSignOutAlt,
  FaUserCircle,
  FaCog,
  FaChevronLeft,
} from "react-icons/fa";

// ==========================================
// CLIENT NAVIGATION
// ==========================================

export const NAV_ITEMS = [
  { id: "home", label: "Home", icon: FaHome },
  { id: "portfolio", label: "Portfolio", icon: FaRegImage },
  { id: "schedule", label: "Schedule", icon: FaCalendarAlt },
  { id: "bookings", label: "My Bookings", icon: null },
  { id: "reviews", label: "Reviews", icon: FaHeart },
  { id: "messages", label: "Messages", icon: null },
];

const HIDDEN_IN_SIDEBAR = ["messages", "bookings"];

const MAIN_ITEMS = NAV_ITEMS.filter(
  (item) => !HIDDEN_IN_SIDEBAR.includes(item.id)
);

const PROFILE_ITEM = {
  id: "profile",
  label: "Profile",
  icon: FaUserCircle,
};

const SETTINGS_ITEM = {
  id: "settings",
  label: "Settings",
  icon: FaCog,
};

const ALL_TAB_IDS = new Set([
  ...NAV_ITEMS,
  PROFILE_ITEM,
  SETTINGS_ITEM,
].map((item) => item.id));

// ==========================================
// CLIENT IDENTITY
// ==========================================

function getClientIdentity(user) {
  const metadata = user?.user_metadata || {};

  const registeredName = [
    metadata.first_name,
    metadata.middle_name,
    metadata.last_name,
  ]
    .filter((part) => typeof part === "string" && part.trim())
    .map((part) => part.trim())
    .join(" ");

  const name =
    (typeof metadata.full_name === "string" &&
      metadata.full_name.trim()) ||
    registeredName ||
    user?.email?.split("@")[0] ||
    "Client";

  const words = name.trim().split(/\s+/).filter(Boolean);

  const initials = [
    words[0],
    words.length > 1 ? words[words.length - 1] : null,
  ]
    .filter(Boolean)
    .map((word) => word[0]?.toUpperCase())
    .join("");

  return {
    name,
    initials: initials || "C",
    subtitle:
      metadata.account_type === "both"
        ? "Photographer & Customer"
        : "Client",
    avatarUrl:
      typeof metadata.avatar_url === "string"
        ? metadata.avatar_url
        : "",
  };
}

// ==========================================
// ANIMATED NAVIGATION
// ==========================================

function SlidingNav({
  items,
  activeTab,
  tabUrl,
  onNavigate,
  label,
  className = "",
}) {
  const navRef = useRef(null);
  const linkRefs = useRef({});

  const [indicator, setIndicator] = useState({
    y: 0,
    height: 0,
    visible: false,
  });

  const updateIndicator = useCallback(() => {
    const nav = navRef.current;
    const link = linkRefs.current[activeTab];

    if (!nav || !link || link.getClientRects().length === 0) {
      setIndicator((prev) =>
        prev.visible ? { ...prev, visible: false } : prev
      );
      return;
    }

    const navRect = nav.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();

    const next = {
      y: Math.round(
        linkRect.top - navRect.top + nav.scrollTop
      ),
      height: Math.round(linkRect.height),
      visible: true,
    };

    setIndicator((prev) =>
      prev.y === next.y &&
      prev.height === next.height &&
      prev.visible === next.visible
        ? prev
        : next
    );
  }, [activeTab]);

  useLayoutEffect(() => {
    updateIndicator();
  }, [updateIndicator]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(updateIndicator)
        : null;

    observer?.observe(nav);

    Object.values(linkRefs.current).forEach((link) => {
      if (link) observer?.observe(link);
    });

    window.addEventListener("resize", updateIndicator);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateIndicator);
    };
  }, [updateIndicator]);

  return (
    <nav
      ref={navRef}
      aria-label={label}
      className={`sidebar-nav-scroll relative min-w-0 ${className}`}
    >
      {/* Sliding active indicator */}
      <span
        aria-hidden="true"
        className={`sidebar-sliding-highlight ${
          indicator.visible ? "is-visible" : ""
        }`}
        style={{
          left: 0,
          right: 0,
          width: "100%",
          height: `${indicator.height}px`,
          transform: `translateY(${indicator.y}px)`,
        }}
      />

      {items.map(({ id, label: itemLabel, icon: Icon }) => {
        const active = activeTab === id;

        if (!Icon) return null;

        return (
          <Link
            key={id}
            ref={(element) => {
              linkRefs.current[id] = element;
            }}
            to={tabUrl(id)}
            data-tab={id}
            aria-current={active ? "page" : undefined}
            onClick={onNavigate}
            className={`
              group relative z-10
              flex w-full items-center gap-3
              border-l-4 border-transparent
              px-5 py-3.5
              text-sm font-medium
              transition-colors duration-200
              focus-visible:outline-none
              focus-visible:ring-2
              focus-visible:ring-inset
              focus-visible:ring-sky-500

              ${
                active
                  ? "text-sky-700 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }
            `}
          >
            <Icon
              className={`
                shrink-0 text-base
                transition-colors duration-200
                ${
                  active
                    ? "text-sky-500"
                    : "text-slate-500 group-hover:text-sky-500 dark:text-slate-400 dark:group-hover:text-sky-400"
                }
              `}
              aria-hidden="true"
            />

            <span className="whitespace-nowrap">
              {itemLabel}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

// ==========================================
// CLIENT SIDEBAR
// ==========================================

export default function ClientSidebar({
  onSignOut,
  isOpen = false,
  onToggle,
  onClose,
}) {
  const { tabUrl, current } = useClientNav();

  const activeTab = ALL_TAB_IDS.has(current)
    ? current
    : "home";

  const [client, setClient] = useState(() =>
    getClientIdentity(null)
  );

  const [failedAvatarUrl, setFailedAvatarUrl] = useState("");

  // ==========================================
  // LOAD CLIENT AUTH INFORMATION
  // ==========================================

  useEffect(() => {
    let mounted = true;

    const loadClient = async () => {
      const { data, error } = await supabase.auth.getUser();

      if (!mounted) return;

      if (error) {
        console.error(
          "Could not load client sidebar identity:",
          error
        );
      }

      setClient(getClientIdentity(data?.user));
    };

    void loadClient();

    const { data: authListener } =
      supabase.auth.onAuthStateChange((_event, session) => {
        if (mounted) {
          setClient(getClientIdentity(session?.user));
        }
      });

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  // ==========================================
  // NAVIGATION HANDLING
  // ==========================================

  const handleNavClick = () => {
    if (
      window.matchMedia("(max-width: 1023px)").matches
    ) {
      onClose?.();
    }
  };

  const handleLogoClick = () => {
    handleNavClick();
  };

  // ==========================================
  // AVATAR
  // ==========================================

  const showAvatar =
    client.avatarUrl &&
    failedAvatarUrl !== client.avatarUrl;

  return (
    <>
      {/* ======================================
          MOBILE / TABLET BACKDROP
         ====================================== */}

      <div
        onClick={onClose}
        aria-hidden="true"
        className={`
          fixed inset-0 z-40
          bg-slate-900/50
          transition-opacity duration-300
          lg:hidden

          ${
            isOpen
              ? "opacity-100"
              : "pointer-events-none opacity-0"
          }
        `}
      />

      {/* ======================================
          SIDEBAR
         ====================================== */}

      <aside
        aria-label="Customer navigation"
        className={`
          fixed inset-y-0 left-0 z-50
          h-dvh shrink-0
          overflow-hidden

          border-r border-slate-200
          bg-white/95
          text-slate-900
          shadow-xl
          backdrop-blur-lg

          transition-all duration-300 ease-in-out

          dark:border-slate-800
          dark:bg-[#0B1120]/95
          dark:text-slate-100
          dark:shadow-none

          lg:static
          lg:z-auto
          lg:h-screen
          lg:shadow-none

          ${
            isOpen
              ? "w-64 translate-x-0"
              : "w-64 -translate-x-full lg:w-0 lg:translate-x-0 lg:border-r-0"
          }
        `}
      >
        <div className="flex h-full w-64 flex-col">

          {/* ==================================
              LOGO HEADER
             ================================== */}

          <div
            className="
              flex shrink-0
              items-center justify-between
              border-b border-slate-200
              p-5
              dark:border-slate-800
            "
          >
            <Link
              to={tabUrl("home")}
              onClick={handleLogoClick}
              aria-label="Go to Customer Portal Home"
              className="
                group min-w-0
                text-left
                no-underline
              "
            >
              <h1
                className="
                  flex items-center gap-2
                  text-2xl font-bold
                  text-slate-900
                  transition-colors
                  group-hover:text-sky-500
                  dark:text-white
                  dark:group-hover:text-sky-400
                "
              >
                <FaCameraRetro
                  className="shrink-0 text-sky-500"
                  aria-hidden="true"
                />

                <span>LensFlow</span>
              </h1>

              <p
                className="
                  mt-1 text-xs
                  text-slate-500
                  transition-colors
                  group-hover:text-sky-500
                  dark:text-slate-400
                  dark:group-hover:text-sky-400
                "
              >
                Customer Portal
              </p>
            </Link>

            {/* DESKTOP HIDE BUTTON */}
            <button
              type="button"
              onClick={onToggle}
              aria-label="Hide sidebar"
              title="Hide sidebar"
              className="
                hidden lg:flex
                h-9 w-9 shrink-0
                items-center justify-center
                rounded-lg
                border-0
                bg-transparent
                text-slate-500
                shadow-none
                transition-all duration-200
                hover:bg-slate-100
                hover:text-sky-500
                dark:text-slate-400
                dark:hover:bg-slate-800
                dark:hover:text-sky-400
              "
            >
              <FaChevronLeft aria-hidden="true" />
            </button>

            {/* MOBILE CLOSE BUTTON */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sidebar"
              title="Close sidebar"
              className="
                flex lg:hidden
                h-9 w-9 shrink-0
                items-center justify-center
                rounded-lg
                border-0
                bg-transparent
                text-slate-500
                shadow-none
                transition-all duration-200
                hover:bg-slate-100
                hover:text-sky-500
                dark:text-slate-400
                dark:hover:bg-slate-800
                dark:hover:text-sky-400
              "
            >
              <FaChevronLeft aria-hidden="true" />
            </button>
          </div>

          {/* ==================================
              CLIENT PROFILE SHORTCUT
             ================================== */}

          <div
            className="
              shrink-0
              border-b border-slate-200
              py-3
              dark:border-slate-800
            "
          >
            <Link
              to={tabUrl("profile")}
              onClick={handleNavClick}
              className={`
                group relative
                flex w-full items-center gap-3
                border-l-4
                px-5 py-3.5
                text-left
                transition-colors duration-200
                no-underline

                ${
                  activeTab === "profile"
                    ? "border-sky-500 bg-sky-500/10 dark:bg-sky-500/15"
                    : "border-transparent hover:bg-slate-100 dark:hover:bg-slate-800"
                }
              `}
            >
              {/* Avatar */}
              <span
                className="
                  flex h-10 w-10 shrink-0
                  items-center justify-center
                  overflow-hidden
                  rounded-full
                  bg-sky-500/15
                  text-sm font-semibold
                  text-sky-700
                  ring-1 ring-sky-500/30
                  dark:bg-sky-500/20
                  dark:text-sky-300
                "
              >
                {showAvatar ? (
                  <img
                    src={client.avatarUrl}
                    alt=""
                    className="h-full w-full object-cover"
                    onError={() =>
                      setFailedAvatarUrl(client.avatarUrl)
                    }
                  />
                ) : (
                  client.initials
                )}
              </span>

              {/* Client identity */}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  className="
                    truncate text-sm font-semibold
                    text-slate-900
                    group-hover:text-sky-600
                    dark:text-white
                    dark:group-hover:text-sky-400
                  "
                  title={client.name}
                >
                  {client.name}
                </span>

                <span
                  className="
                    truncate text-xs
                    text-slate-500
                    dark:text-slate-400
                  "
                >
                  {client.subtitle}
                </span>
              </span>
            </Link>
          </div>

          {/* ==================================
              MAIN NAVIGATION
             ================================== */}

          <SlidingNav
            items={MAIN_ITEMS}
            activeTab={activeTab}
            tabUrl={tabUrl}
            onNavigate={handleNavClick}
            label="Main navigation"
            className="
              sidebar-nav-scroll
              min-h-0 flex-1
              overflow-y-auto
              overflow-x-hidden
              py-4
            "
          />

          {/* ==================================
              BOTTOM ACTIONS
             ================================== */}

          <div
            className="
              shrink-0
              border-t border-slate-200
              dark:border-slate-800
            "
          >
            {/* SETTINGS */}
            <SlidingNav
              items={[SETTINGS_ITEM]}
              activeTab={activeTab}
              tabUrl={tabUrl}
              onNavigate={handleNavClick}
              label="Account settings"
              className="py-1"
            />

            {/* SIGN OUT */}
            <button
              type="button"
              onClick={onSignOut}
              className="
                flex w-full items-center gap-3
                border-0
                bg-transparent
                px-6 py-3
                text-left
                text-red-500
                shadow-none
                transition-colors duration-200
                hover:bg-red-50
                hover:text-red-600
                dark:text-red-400
                dark:hover:bg-slate-800
              "
            >
              <FaSignOutAlt
                className="shrink-0"
                aria-hidden="true"
              />

              <span className="text-sm font-medium">
                Sign Out
              </span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
