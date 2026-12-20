import {
  FaCalendarAlt,
  FaClock,
  FaHeart,
  FaRing,
  FaUserFriends,
  FaBaby,
  FaCamera,
  FaGlassCheers,
  FaBriefcase,
  FaBuilding,
  FaBoxOpen,
  FaDove,
  FaPaw,
  FaEllipsisH,
} from "react-icons/fa";

import {
  getEventCategory,
  CATEGORY_KEYS,
  CATEGORY_LABELS,
  CATEGORY_ICON_CLASSES,
} from "./eventCategory";

// One icon per category. Kept here rather than in eventCategory.js so
// that shared logic file doesn't need to depend on an icon library.
// Keys MUST match the keys in eventCategory.js — if a category is
// added/renamed there, mirror it here or it'll silently fall through
// to the default icon.
const CATEGORY_ICONS = {
  wedding: <FaHeart />,
  prenup: <FaRing />,
  "couple-shoot": <FaUserFriends />,
  "family-milestones": <FaBaby />,
  "portrait-lifestyle": <FaCamera />,
  "events-performance": <FaGlassCheers />,
  "corporate-commercial": <FaBriefcase />,
  "real-estate": <FaBuilding />,
  "product-business": <FaBoxOpen />,
  baptism: <FaDove />,
  "pet-photography": <FaPaw />,
  default: <FaEllipsisH />,
};

// Takes the SAME `events` array passed to Calendar / EventCard /
// TodaySchedule, so these counts always match what's actually on screen.
function ScheduleSummary({ events = [] }) {
  const today = new Date();

  const totalEvents = events.length;

  const upcomingEvents = events.filter((event) => {
    if (!event.start) return false;
    return new Date(event.start) >= today;
  }).length;

  // Count events per category using the same fuzzy detection as the rest
  // of the app, instead of an exact `event.category === "Wedding"` check.
  const categoryCounts = events.reduce((counts, event) => {
    const category = getEventCategory(event);
    counts[category] = (counts[category] || 0) + 1;
    return counts;
  }, {});

  // One chip per real category, always — including ones with 0 events,
  // so the row shows the studio's full service lineup at a glance
  // rather than only categories that happen to have bookings today.
  // "Other" (the fuzzy-match fallback) is the exception: it's not a
  // real service category, so it only shows up once something actually
  // lands in it. Order follows CATEGORY_KEYS so the row is stable
  // instead of reshuffling as counts change.
  const CATEGORY_GROUPS = [
    {
      key: "couples",
      title: "Couples",
      categories: ["wedding", "prenup", "couple-shoot"],
    },
    {
      key: "family",
      title: "Family",
      categories: ["family-milestones", "baptism"],
    },
    {
      key: "portraits",
      title: "Portraits",
      categories: ["portrait-lifestyle"],
    },
    {
      key: "events",
      title: "Events",
      categories: ["events-performance"],
    },
    {
      key: "business",
      title: "Business",
      categories: [
        "corporate-commercial",
        "real-estate",
        "product-business",
      ],
    },
    {
      key: "pets",
      title: "Pets",
      categories: ["pet-photography"],
    },
  ];

  const categoryCards = CATEGORY_GROUPS.map((group) => {
    const subcategories = group.categories.map((category) => ({
      key: category,
      title: CATEGORY_LABELS[category],
      value: categoryCounts[category] || 0,
      icon: CATEGORY_ICONS[category] || CATEGORY_ICONS.default,
      iconClass:
        CATEGORY_ICON_CLASSES[category] ||
        CATEGORY_ICON_CLASSES.default,
    }));

    return {
      key: group.key,
      title: group.title,
      value: subcategories.reduce(
        (total, category) => total + category.value,
        0
      ),
      icon: subcategories[0]?.icon || CATEGORY_ICONS.default,
      iconClass:
        subcategories[0]?.iconClass ||
        CATEGORY_ICON_CLASSES.default,
      subcategories,
    };
  });

  // Add Other only when uncategorized events exist.
  if (categoryCounts.default > 0) {
    categoryCards.push({
      key: "other",
      title: "Other",
      value: categoryCounts.default,
      icon: CATEGORY_ICONS.default,
      iconClass: CATEGORY_ICON_CLASSES.default,
      subcategories: [
        {
          key: "default",
          title: CATEGORY_LABELS.default,
          value: categoryCounts.default,
          icon: CATEGORY_ICONS.default,
          iconClass: CATEGORY_ICON_CLASSES.default,
        },
      ],
    });
  }

  return (
    <div className="projects-container custom-scrollbar">
    <div className="mb-6 space-y-4">
      {/* Overview row: exactly two cards, always full-width and even —
          this row's length never changes, so a plain 2-column grid is
          the right tool here. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard
          title="Total Events"
          value={totalEvents}
          subtitle="Scheduled events"
          icon={<FaCalendarAlt />}
          iconClass="bg-sky-500/10 text-sky-400"
        />
        <StatCard
          title="Upcoming"
          value={upcomingEvents}
          subtitle="Future sessions"
          icon={<FaClock />}
          iconClass="bg-sky-500/10 text-sky-400"
        />
      </div>

      {/* Category breakdown: up to 12 possible categories. Rather than
          a horizontally-scrolling strip, this wraps into a responsive
          grid so every category is visible at once without scrolling —
          fewer columns (and more rows) on narrow viewports, up to one
          full row on very wide screens. */}
      {categoryCards.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
            By Category
          </p>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
            {categoryCards.map((card) => (
              <CategoryChip key={card.key} {...card} />
            ))}
          </div>
        </div>
      )}
    </div>
    </div>
  );
}

// Shared stat-card presentation — used for the two pinned overview cards.
function StatCard({ title, value, subtitle, icon, iconClass }) {
  return (
    <div className="bg-slate-900 border border-slate-700 rounded-xl p-5">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-slate-400">{title}</p>
          <h3 className="text-3xl font-bold text-white mt-1">{value}</h3>
          <p className="text-xs text-slate-500 mt-1">{subtitle}</p>
        </div>

        <div className={`w-11 h-11 rounded-lg flex items-center justify-center text-lg flex-shrink-0 ${iconClass}`}>
          {icon}
        </div>
      </div>
    </div>
  );
}

// Compact category chip — icon + count on one row, label below. Fills
// its grid cell rather than a fixed width, so it scales cleanly across
// the responsive column counts above.
// Every chip is always shown in full color, including categories with
// 0 events, so the whole service lineup stays clearly visible.

function CategoryChip({
  title,
  value,
  icon,
  iconClass,
  subcategories = [],
}) {
  return (
    <details
      className="
        group
        min-w-0
        w-full
        bg-white dark:bg-slate-900
        border border-slate-200 dark:border-slate-700
        rounded-xl
        p-3
        hover:border-slate-300 dark:hover:border-slate-500
        hover:bg-slate-50 dark:hover:bg-slate-800/80
        transition-all duration-200
      "
    >
      {/* Main category - always visible */}
      <summary
        className="
          list-none
          [&::-webkit-details-marker]:hidden
          cursor-pointer
          flex items-center justify-between gap-2
          select-none
          outline-none
        "
      >
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm flex-shrink-0 ${iconClass}`}
          >
            {icon}
          </div>

          <p
            className="
              text-sm font-semibold
              text-slate-800 dark:text-slate-200
              truncate
            "
            title={title}
          >
            {title}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            {value}
          </span>

          {/* Expand / collapse arrow */}
          <span
            className="
              text-slate-500 dark:text-slate-400
              transition-transform duration-200
              group-open:rotate-180
            "
            aria-hidden="true"
          >
            ▼
          </span>
        </div>
      </summary>

      {/* Subcategory details */}
      {subcategories.length > 0 && (
        <div className="space-y-2 border-t border-slate-200 dark:border-slate-700/70 pt-3 mt-3">
          {subcategories.map((category) => (
            <div
              key={category.key}
              className="flex items-center justify-between gap-2"
            >
              <span
                className="text-xs text-slate-500 dark:text-slate-400 truncate"
                title={category.title}
              >
                {category.title}
              </span>

              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                {category.value}
              </span>
            </div>
          ))}
        </div>
      )}
    </details>
  );
}


export default ScheduleSummary;