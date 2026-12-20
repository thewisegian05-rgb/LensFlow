
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  FaCamera,
  FaCommentDots,
  FaUsers,
  FaTimes,
} from "react-icons/fa";

import { supabase } from "../../../lib/supabaseClient";

import {
  getFeaturedPhotoSignedUrl,
  getProfile,
} from "../utils/portalUrls";

import { useClientNav } from "../utils/clientRoutes";

import NotificationBell from "./NotificationBell";

// ==========================================
// CONNECTION UTILITIES
// ==========================================

// my_connections() rows use photographer_id.
const getId = (connection) =>
  connection?.photographer_id ??
  connection?.id ??
  null;

const PREFERRED_NAME_KEYS = [
  "photographer_name",
  "display_name",
  "business_name",
  "studio_name",
  "full_name",
  "name",
  "username",
];

const NESTED_KEYS = [
  "photographer",
  "profile",
  "profiles",
  "photographers",
];

function firstString(obj, keys) {
  for (const key of keys) {
    const value = obj?.[key];

    if (
      typeof value === "string" &&
      value.trim()
    ) {
      return value.trim();
    }
  }

  return null;
}

function nestedSources(obj) {
  const sources = [obj];

  for (const key of NESTED_KEYS) {
    let value = obj?.[key];

    if (Array.isArray(value)) {
      value = value[0];
    }

    if (
      value &&
      typeof value === "object"
    ) {
      sources.push(value);
    }
  }

  return sources;
}

function findName(obj) {
  if (!obj || typeof obj !== "object") {
    return null;
  }

  for (const source of nestedSources(obj)) {
    const found = firstString(
      source,
      PREFERRED_NAME_KEYS
    );

    if (found) {
      return found;
    }
  }

  return null;
}

function findAvatarPath(obj) {
  if (!obj || typeof obj !== "object") {
    return null;
  }

  for (const source of nestedSources(obj)) {
    for (const [key, value] of Object.entries(source)) {
      if (
        /avatar/i.test(key) &&
        typeof value === "string" &&
        value.trim()
      ) {
        return value.trim();
      }
    }
  }

  return null;
}

// ==========================================
// PORTAL PROFILE UTILITIES
// ==========================================

function profileOf(portal) {
  if (!portal) {
    return {};
  }

  try {
    return getProfile(portal) || {};
  } catch (error) {
    console.error(
      "Unable to read photographer profile:",
      error
    );

    return {};
  }
}

const profileName = (profile) =>
  profile?.display_name ||
  profile?.username ||
  profile?.name ||
  null;

// ==========================================
// PHOTOGRAPHER AVATAR
// ==========================================

function Avatar({ path, signedUrl }) {
  const [url, setUrl] = useState(
    signedUrl || null
  );

  useEffect(() => {
    let cancelled = false;

    // Prefer an existing signed URL.
    if (signedUrl) {
      setUrl(signedUrl);

      return () => {
        cancelled = true;
      };
    }

    // Show placeholder when no image exists.
    if (!path) {
      setUrl(null);

      return () => {
        cancelled = true;
      };
    }

    // Already a complete image URL.
    if (/^https?:\/\//i.test(path)) {
      setUrl(path);

      return () => {
        cancelled = true;
      };
    }

    // Private Storage image:
    // generate a signed URL before displaying it.
    setUrl(null);

    const loadAvatar = async () => {
      try {
        const signed =
          await getFeaturedPhotoSignedUrl(path);

        if (!cancelled) {
          setUrl(signed || null);
        }
      } catch (error) {
        console.error(
          "Unable to load photographer avatar:",
          error
        );

        if (!cancelled) {
          setUrl(null);
        }
      }
    };

    loadAvatar();

    return () => {
      cancelled = true;
    };
  }, [path, signedUrl]);

  // ========================================
  // IMAGE
  // ========================================

  if (url) {
    return (
      <img
        src={url}
        alt=""
        onError={() => setUrl(null)}
        className="
          h-10 w-10 shrink-0
          rounded-full
          border border-slate-200
          bg-slate-100
          object-cover

          dark:border-slate-700
          dark:bg-slate-800
        "
      />
    );
  }

  // ========================================
  // PLACEHOLDER AVATAR
  // ========================================

  return (
    <span
      className="
        flex h-10 w-10
        shrink-0 items-center
        justify-center

        rounded-full
        border border-slate-200
        bg-slate-100

        text-slate-500

        dark:border-slate-700
        dark:bg-slate-800
        dark:text-slate-400
      "
      aria-hidden="true"
    >
      <FaCamera className="text-sm" />
    </span>
  );
}

// ==========================================
// CLIENT RIGHT PANEL
// ==========================================

export default function ClientRightPanel({
  connections = [],
  activeId,
  portal,
  onSelect,
  onOpenCode,
}) {
  const navigate = useNavigate();

  const { tabUrl, current } = useClientNav();

  const requested = useRef(new Set());

  const [profiles, setProfiles] = useState({});

  // Mobile drawer state.
  const [mobileOpen, setMobileOpen] = useState(false);

  // ========================================
  // DRAGGABLE FLOATING BUTTON
  // ========================================

  const [buttonPosition, setButtonPosition] = useState({
    right: 20,
    bottom: 20,
  });

  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    startRight: 20,
    startBottom: 20,
  });

  const handleButtonPointerDown = (event) => {
    // Only handle the primary mouse button.
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }

    dragRef.current = {
      active: true,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      startRight: buttonPosition.right,
      startBottom: buttonPosition.bottom,
    };

    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleButtonPointerMove = (event) => {
    if (!dragRef.current.active) return;

    const deltaX = event.clientX - dragRef.current.startX;
    const deltaY = event.clientY - dragRef.current.startY;

    // Ignore tiny movements so normal taps still work.
    if (Math.abs(deltaX) > 5 || Math.abs(deltaY) > 5) {
      dragRef.current.moved = true;
    }

    if (!dragRef.current.moved) return;

    const buttonSize = 48;
    const margin = 8;

    const maxRight = Math.max(
      margin,
      window.innerWidth - buttonSize - margin
    );

    const maxBottom = Math.max(
      margin,
      window.innerHeight - buttonSize - margin
    );

    const newRight = Math.min(
      maxRight,
      Math.max(
        margin,
        dragRef.current.startRight - deltaX
      )
    );

    const newBottom = Math.min(
      maxBottom,
      Math.max(
        margin,
        dragRef.current.startBottom - deltaY
      )
    );

    setButtonPosition({
      right: newRight,
      bottom: newBottom,
    });
  };

  const handleButtonPointerUp = (event) => {
    if (!dragRef.current.active) return;

    const rect = event.currentTarget.getBoundingClientRect();

    const buttonSize = rect.width;
    const margin = 8;

    // Determine which horizontal edge is nearest.
    const isNearLeft =
      rect.left + buttonSize / 2 < window.innerWidth / 2;

    // Snap to the nearest edge.
    const snappedRight = isNearLeft
      ? window.innerWidth - buttonSize - margin
      : margin;

    // Preserve the current vertical position.
    const snappedBottom = Math.max(
      margin,
      Math.min(
        window.innerHeight - buttonSize - margin,
        window.innerHeight - rect.bottom
      )
    );

    setButtonPosition({
      right: snappedRight,
      bottom: snappedBottom,
    });

    dragRef.current.active = false;
  };

  const handleFloatingButtonClick = (event) => {
    // Prevent opening the panel after dragging.
    if (dragRef.current.moved) {
      event.preventDefault();
      event.stopPropagation();

      dragRef.current.moved = false;
      return;
    }

    setMobileOpen(true);
  };

  // ========================================
  // LOAD PHOTOGRAPHER PROFILE DETAILS
  // ========================================

  useEffect(() => {
    connections.forEach((connection) => {
      const id = getId(connection);

      if (!id || requested.current.has(id)) {
        return;
      }

      // Fetch the profile when the connection
      // doesn't contain a name or avatar.
      const needsProfile =
        !findName(connection) ||
        !findAvatarPath(connection);

      if (!needsProfile) {
        return;
      }

      requested.current.add(id);

      supabase
        .rpc("get_portal", {
          p_photographer_id: id,
        })
        .then(({ data, error }) => {
          if (error) {
            console.error(
              "Unable to load photographer details:",
              error
            );

            requested.current.delete(id);
            return;
          }

          if (!data) {
            return;
          }

          const profile = profileOf(data);

          setProfiles((previous) => ({
            ...previous,

            [id]: {
              name: profileName(profile),

              avatarPath:
                profile.avatar_path ||
                data.avatar_path ||
                null,
            },
          }));
        })
        .catch((error) => {
          console.error(
            "Unable to load photographer profile:",
            error
          );

          requested.current.delete(id);
        });
    });
  }, [connections]);

  // ========================================
  // DESCRIBE PHOTOGRAPHER
  // ========================================

  const describe = (connection) => {
    const id = getId(connection);

    const active =
      id != null &&
      String(id) === String(activeId);

    const profile = active
      ? profileOf(portal)
      : {};

    const name =
      findName(connection) ||
      (active ? profileName(profile) : null) ||
      profiles[id]?.name ||
      "Photographer";

    const avatarPath =
      findAvatarPath(connection) ||
      (active ? profile.avatar_path : null) ||
      profiles[id]?.avatarPath ||
      null;

    const signedUrl = active
      ? portal?.avatar_signed_url || null
      : null;

    return {
      id,
      active,
      name,
      avatarPath,
      signedUrl,
    };
  };

  // ========================================
  // NAVIGATION
  // ========================================

  const handlePhotographerClick = (id) => {
    if (!id) return;

    // Select photographer.
    onSelect?.(id);

    // Close the mobile drawer.
    setMobileOpen(false);

    // Open their portfolio.
    navigate(tabUrl("portfolio"));
  };

  const openMessages = () => {
    setMobileOpen(false);
    navigate(tabUrl("messages"));
  };

  const onMessages = current === "messages";

  // ========================================
  // CLOSE MOBILE DRAWER
  // ========================================

  const closeMobilePanel = () => {
    setMobileOpen(false);
  };

  // ========================================
  // RIGHT PANEL
  // ========================================

  return (
    <>
      {/* ======================================
          MOBILE FLOATING BUTTON
         ====================================== */}

      <button
        type="button"
        onPointerDown={handleButtonPointerDown}
        onPointerMove={handleButtonPointerMove}
        onPointerUp={handleButtonPointerUp}
        onPointerCancel={handleButtonPointerUp}
        onClick={handleFloatingButtonClick}
        title="Drag to reposition or tap to open"
        aria-label="Open connected photographers"
        aria-expanded={mobileOpen}
        style={{
          right: `${buttonPosition.right}px`,
          bottom: `${buttonPosition.bottom}px`,
          touchAction: "none",
          cursor: dragRef.current.active ? "grabbing" : "grab",

          transition: dragRef.current.active
            ? "none"
            : "right 200ms cubic-bezier(0.2, 0.8, 0.2, 1), bottom 200ms cubic-bezier(0.2, 0.8, 0.2, 1)",
        }}
        className="
          fixed z-40

          flex h-12 w-12
          items-center justify-center

          rounded-full

          bg-gradient-to-br
          from-sky-500 to-cyan-400

          text-white

          shadow-xl
          shadow-sky-500/30

          transition-shadow duration-200

          hover:shadow-sky-500/40

          active:scale-95

          select-none

          focus-visible:outline-none
          focus-visible:ring-2
          focus-visible:ring-sky-400
          focus-visible:ring-offset-2

          xl:hidden
        "
      >
        <FaUsers className="text-lg pointer-events-none" />

        {/* CONNECTION COUNT */}
        {connections.length > 0 && (
          <span
            className="
              pointer-events-none

              absolute -right-1 -top-1

              flex h-5 min-w-5
              items-center justify-center

              rounded-full
              border-2 border-white

              bg-rose-500
              px-1

              text-[10px]
              font-bold text-white
            "
          >
            {connections.length > 99
              ? "99+"
              : connections.length}
          </span>
        )}
      </button>

      {/* ======================================
          MOBILE BACKDROP
         ====================================== */}

      {mobileOpen && (
        <button
          type="button"
          aria-label="Close connected photographers panel"
          onClick={closeMobilePanel}
          className="
            fixed inset-0 z-50

            bg-slate-950/50
            backdrop-blur-[2px]

            xl:hidden
          "
        />
      )}

      {/* ======================================
          RIGHT PANEL / MOBILE DRAWER
         ====================================== */}

      <aside
        className={`
          custom-scrollbar

          fixed inset-y-0 right-0 z-[60]

          h-dvh
          w-[min(88vw,320px)]
          shrink-0 self-start
          overflow-y-auto

          border-l border-slate-200

          bg-white/95
          px-4 py-5
          text-slate-900

          shadow-2xl
          shadow-slate-950/10

          backdrop-blur-lg

          transition-transform duration-300
          ease-in-out

          ${
            mobileOpen
              ? "translate-x-0"
              : "translate-x-full"
          }

          xl:sticky
          xl:top-0
          xl:z-auto
          xl:block
          xl:h-screen
          xl:w-[248px]
          xl:translate-x-0
          xl:shadow-none

          dark:border-slate-800
          dark:bg-[#0B1120]/95
          dark:text-slate-100
        `}
        aria-label="Connected creatives and account tools"
      >
        {/* ======================================
            MOBILE DRAWER HEADER
           ====================================== */}

        <div
          className="
            mb-5 flex
            items-center justify-between
            xl:hidden
          "
        >
          <div>
            <h2
              className="
                text-sm font-bold
                text-slate-900
                dark:text-white
              "
            >
              Connected Creatives
            </h2>

            <p
              className="
                mt-0.5
                text-[11px]
                text-slate-500
                dark:text-slate-400
              "
            >
              {connections.length} connected photographer
              {connections.length !== 1 ? "s" : ""}
            </p>
          </div>

          <button
            type="button"
            onClick={closeMobilePanel}
            aria-label="Close panel"
            className="
              flex h-8 w-8
              items-center justify-center

              rounded-full

              bg-slate-100
              text-slate-600

              transition-colors

              hover:bg-slate-200

              dark:bg-slate-800
              dark:text-slate-300
              dark:hover:bg-slate-700
            "
          >
            <FaTimes className="text-sm" />
          </button>
        </div>

        {/* ======================================
            TOP ACTION BUTTONS
           ====================================== */}

        <div
          className="
            relative flex
            items-center gap-1.5
          "
        >
          {/* ==================================
              MESSAGES
             ================================== */}

          <button
            type="button"
            onClick={openMessages}
            title="Messages"
            aria-label="Messages"
            aria-current={
              onMessages ? "page" : undefined
            }
            className={`
              lf-btn
              relative flex
              h-9 w-9 shrink-0
              items-center justify-center

              rounded-full border
              text-xs

              shadow-sm
              transition-all duration-200

              focus-visible:outline-none
              focus-visible:ring-2
              focus-visible:ring-sky-400

              dark:shadow-none

              ${
                onMessages
                  ? `
                    border-sky-400
                    bg-sky-50
                    text-sky-600

                    dark:border-sky-500/60
                    dark:bg-sky-500/15
                    dark:text-sky-300
                  `
                  : `
                    border-slate-200
                    bg-white
                    text-slate-600

                    hover:border-sky-300
                    hover:bg-slate-100
                    hover:text-sky-600

                    dark:border-slate-700
                    dark:bg-[#0B1628]
                    dark:text-slate-300

                    dark:hover:border-slate-600
                    dark:hover:bg-slate-800
                    dark:hover:text-white
                  `
              }
            `}
          >
            <FaCommentDots aria-hidden="true" />
          </button>

          {/* ==================================
              NOTIFICATIONS
             ================================== */}

          <NotificationBell
            compact
            items={portal?.notifications || []}
            menuClassName="-left-[38px] w-[215px]"
          />

          {/* ==================================
              ENTER CONNECTION CODE
             ================================== */}

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenCode?.();
            }}
            className="
              lf-btn lf-cta

              flex h-9 min-w-0
              flex-1 items-center
              justify-center

              rounded-full

              bg-gradient-to-r
              from-sky-500 to-cyan-400

              px-2

              text-[10px]
              font-semibold text-slate-950

              shadow-lg
              shadow-sky-500/20

              transition-all duration-200

              hover:from-sky-400
              hover:to-cyan-300

              focus-visible:outline-none
              focus-visible:ring-2
              focus-visible:ring-sky-500
            "
          >
            <span className="truncate">
              Enter Connection Code
            </span>
          </button>
        </div>

        {/* ======================================
            CREATIVES SECTION HEADING
           ====================================== */}

        <h3
          className="
            mb-3 mt-7

            text-[11px]
            font-semibold uppercase
            tracking-[0.2em]

            text-slate-500
            dark:text-slate-400
          "
        >
          Creatives
        </h3>

        {/* ======================================
            NO CONNECTIONS
           ====================================== */}

        {connections.length === 0 ? (
          <div
            className="
              rounded-xl

              border border-dashed
              border-slate-300

              bg-slate-50/70
              px-3 py-6

              text-center
              text-xs text-slate-500

              dark:border-slate-700
              dark:bg-slate-800/30
              dark:text-slate-400
            "
          >
            No creatives connected yet.
          </div>
        ) : (

          /* ==================================
              CONNECTED PHOTOGRAPHERS
             ================================== */

          <ul className="space-y-2">
            {connections.map((connection, index) => {
              const {
                id,
                active,
                name,
                avatarPath,
                signedUrl,
              } = describe(connection);

              return (
                <li key={id ?? index}>
                  <button
                    type="button"
                    onClick={() =>
                      handlePhotographerClick(id)
                    }
                    disabled={!id}
                    title={`View ${name}'s portfolio`}
                    aria-label={`View ${name}'s portfolio`}
                    aria-pressed={active}
                    className={`
                      lf-row

                      group flex w-full
                      min-w-0 items-center
                      gap-3

                      rounded-xl border
                      p-2.5

                      text-left

                      transition-all duration-200
                      ease-out

                      focus-visible:outline-none
                      focus-visible:ring-2
                      focus-visible:ring-sky-400

                      disabled:cursor-not-allowed
                      disabled:opacity-50

                      ${
                        active
                          ? `
                            border-sky-400
                            bg-sky-50

                            shadow-sm
                            shadow-sky-100

                            dark:border-sky-500/50
                            dark:bg-sky-500/10
                            dark:shadow-none
                          `
                          : `
                            border-slate-200
                            bg-white

                            hover:border-sky-200
                            hover:bg-slate-50

                            dark:border-slate-700/60
                            dark:bg-white/[0.02]

                            dark:hover:border-slate-600
                            dark:hover:bg-white/[0.05]
                          `
                      }
                    `}
                  >
                    {/* PHOTOGRAPHER AVATAR */}
                    <Avatar
                      path={avatarPath}
                      signedUrl={signedUrl}
                    />

                    {/* PHOTOGRAPHER NAME */}
                    <span
                      className={`
                        min-w-0 flex-1 truncate

                        text-sm font-semibold

                        transition-colors duration-200

                        ${
                          active
                            ? `
                              text-slate-900
                              dark:text-white
                            `
                            : `
                              text-slate-700
                              group-hover:text-slate-900

                              dark:text-slate-200
                              dark:group-hover:text-white
                            `
                        }
                      `}
                    >
                      {name}
                    </span>

                    {/* ACTIVE INDICATOR */}
                    {active && (
                      <span
                        className="
                          h-2 w-2 shrink-0
                          rounded-full

                          bg-sky-500

                          shadow-sm
                          shadow-sky-500/30
                        "
                        title="Selected photographer"
                        aria-label="Selected photographer"
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </>
  );
}
