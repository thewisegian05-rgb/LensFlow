import {
  FaUser,
  FaMobileAlt,
  FaUsers,
  FaUserFriends,
  FaWalking,
  FaMountain,
  FaLeaf,
  FaPaw,
  FaUtensils,
  FaBuilding,
  FaCar,
  FaMoon,
  FaFileAlt,
  FaImage,
} from "react-icons/fa";

/*
  src/lib/photoCategories.js

  Keys must match the keys produced by categorization.py:
  people categories (selfie, portrait, pair, group) and the SCENE_CATEGORIES keys.
  Tailwind classes are written out in full so they are not purged.
*/
export const CATEGORY_META = {
  group: {
    label: "Group Photos",
    icon: FaUsers,
    tint: "bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-400",
  },
  pair: {
    label: "Two People",
    icon: FaUserFriends,
    tint: "bg-pink-50 text-pink-600 dark:bg-pink-500/10 dark:text-pink-400",
  },
  portrait: {
    label: "Portraits",
    icon: FaUser,
    tint: "bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-400",
  },
  selfie: {
    label: "Selfies",
    icon: FaMobileAlt,
    tint: "bg-fuchsia-50 text-fuchsia-600 dark:bg-fuchsia-500/10 dark:text-fuchsia-400",
  },
  people: {
    label: "Candids",
    icon: FaWalking,
    tint: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400",
  },
  landscape: {
    label: "Landscapes",
    icon: FaMountain,
    tint: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400",
  },
  plants: {
    label: "Plants & Flowers",
    icon: FaLeaf,
    tint: "bg-green-50 text-green-600 dark:bg-green-500/10 dark:text-green-400",
  },
  animals: {
    label: "Pets & Animals",
    icon: FaPaw,
    tint: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400",
  },
  food: {
    label: "Food",
    icon: FaUtensils,
    tint: "bg-orange-50 text-orange-600 dark:bg-orange-500/10 dark:text-orange-400",
  },
  architecture: {
    label: "Architecture",
    icon: FaBuilding,
    tint: "bg-slate-100 text-slate-600 dark:bg-slate-500/10 dark:text-slate-300",
  },
  vehicles: {
    label: "Vehicles",
    icon: FaCar,
    tint: "bg-cyan-50 text-cyan-600 dark:bg-cyan-500/10 dark:text-cyan-400",
  },
  night: {
    label: "Night & Low Light",
    icon: FaMoon,
    tint: "bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300",
  },
  documents: {
    label: "Documents & Screenshots",
    icon: FaFileAlt,
    tint: "bg-stone-100 text-stone-600 dark:bg-stone-500/10 dark:text-stone-300",
  },
  other: {
    label: "Other",
    icon: FaImage,
    tint: "bg-slate-100 text-slate-500 dark:bg-slate-500/10 dark:text-slate-400",
  },
};

// Order the albums appear in.
export const CATEGORY_ORDER = [
  "portrait",
  "selfie",
  "pair",
  "group",
  "people",
  "landscape",
  "plants",
  "animals",
  "food",
  "architecture",
  "vehicles",
  "night",
  "documents",
  "other",
];

export function getCategoryMeta(key) {
  return (
    CATEGORY_META[key] || {
      ...CATEGORY_META.other,
      label: String(key).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    }
  );
}