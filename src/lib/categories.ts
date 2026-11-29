import {
  BuiltInCategory,
  CATEGORIES,
  CATEGORY_COLORS,
  CustomCategory,
  UserPreferences,
} from '../types/expense';

export const DEFAULT_CATEGORY_COLOR = '#64748B';
export const MAX_CATEGORY_NAME_LENGTH = 40;

/**
 * Allowed characters for a category name. Mirrors `isValidCategoryName` in
 * `firestore.rules` exactly: if the two drift, a name that saves locally is
 * silently rejected by the backend on sync.
 */
export const CATEGORY_NAME_PATTERN = /^[a-zA-Z0-9 &_.+-]+$/;

export interface ResolvedCategory {
  name: string;
  color: string;
  /** True for a category shipped with the app (possibly renamed by the user). */
  builtIn: boolean;
  /** For a renamed built-in, the original name; otherwise null. */
  originalName: BuiltInCategory | null;
}

const BUILT_IN_SET = CATEGORIES as readonly string[];

/**
 * Display name -> original built-in name, for every rename the user has made.
 */
function renameLookup(prefs: UserPreferences): Map<string, BuiltInCategory> {
  const map = new Map<string, BuiltInCategory>();
  const renames = prefs.categoryRenames ?? {};
  for (const [original, display] of Object.entries(renames)) {
    if (BUILT_IN_SET.includes(original) && typeof display === 'string' && display.trim()) {
      map.set(display, original as BuiltInCategory);
    }
  }
  return map;
}

/**
 * The full, user-visible category list: built-ins in their original order
 * (renamed in place when the user has renamed them), then custom additions.
 *
 * This is the single source of truth for every category dropdown, so a
 * add/rename made in Settings is immediately selectable everywhere.
 */
export function resolveCategoryList(prefs: UserPreferences): ResolvedCategory[] {
  const renames = prefs.categoryRenames ?? {};
  const builtIns: ResolvedCategory[] = CATEGORIES.map((original) => {
    const display = renames[original];
    const name = typeof display === 'string' && display.trim() ? display.trim() : original;
    return {
      name,
      color: CATEGORY_COLORS[original],
      builtIn: true,
      originalName: original,
    };
  });

  const customs: ResolvedCategory[] = (prefs.customCategories ?? [])
    .filter((c): c is CustomCategory => !!c && typeof c.name === 'string' && !!c.name.trim())
    .map((c) => ({
      name: c.name.trim(),
      color: c.color || DEFAULT_CATEGORY_COLOR,
      builtIn: false,
      originalName: null,
    }));

  return [...builtIns, ...customs];
}

export function resolveCategoryNames(prefs: UserPreferences): string[] {
  return resolveCategoryList(prefs).map((c) => c.name);
}

export function isKnownCategory(name: string, prefs: UserPreferences): boolean {
  return resolveCategoryNames(prefs).includes(name);
}

/**
 * Colour for a stored category name. Resolving by *stored* name is what lets a
 * renamed built-in keep its original colour instead of falling back to grey.
 */
export function resolveCategoryColor(name: string, prefs: UserPreferences): string {
  const custom = (prefs.customCategories ?? []).find((c) => c.name === name);
  if (custom?.color) return custom.color;

  const renamed = renameLookup(prefs).get(name);
  if (renamed) return CATEGORY_COLORS[renamed];

  if (BUILT_IN_SET.includes(name)) return CATEGORY_COLORS[name as BuiltInCategory];
  return DEFAULT_CATEGORY_COLOR;
}

export function buildCategoryColorMap(prefs: UserPreferences): Record<string, string> {
  const map: Record<string, string> = {};
  for (const cat of resolveCategoryList(prefs)) {
    map[cat.name] = cat.color;
  }
  return map;
}

export interface CategoryNameCheck {
  valid: boolean;
  error?: string;
  name?: string;
}

/**
 * Validates a proposed category name against the user's current set.
 *
 * `excludeName` is the display name of the category being renamed, so it does
 * not clash with itself. It must be compared against `name` rather than
 * `originalName`: custom categories have no `originalName`, so filtering on
 * that field would drop every custom category from the duplicate check and
 * allow the same one to be added twice.
 */
export function checkCategoryName(
  raw: string,
  prefs: UserPreferences,
  excludeName?: string,
): CategoryNameCheck {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (!name) return { valid: false, error: 'Enter a category name.' };
  if (name.length > MAX_CATEGORY_NAME_LENGTH) {
    return { valid: false, error: `Keep the name under ${MAX_CATEGORY_NAME_LENGTH} characters.` };
  }
  if (!CATEGORY_NAME_PATTERN.test(name)) {
    return {
      valid: false,
      error: 'Use letters, numbers, spaces and & _ . + - only.',
    };
  }
  const taken = resolveCategoryList(prefs).filter((c) => c.name !== excludeName);
  const clash = taken.find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (clash) return { valid: false, error: `"${clash.name}" already exists.` };
  return { valid: true, name };
}

export function nextCategoryColor(prefs: UserPreferences): string {
  const used = new Set(resolveCategoryList(prefs).map((c) => c.color.toUpperCase()));
  const palette = [
    '#2563EB',
    '#0D9488',
    '#D97706',
    '#6366F1',
    '#E11D48',
    '#8B5CF6',
    '#EC4899',
    '#0284C7',
    '#16A34A',
    '#DC2626',
    '#7C3AED',
    '#0EA5E9',
  ];
  return palette.find((c) => !used.has(c.toUpperCase())) ?? DEFAULT_CATEGORY_COLOR;
}

/**
 * Applies a single rename to any record carrying a category. Renaming must move
 * the records with it, otherwise the rename silently orphans every transaction
 * filed under the old name.
 *
 * Keyed on the *current display name* (`oldName`), because after a cascade the
 * records hold the display name, not the built-in original.
 */
export function applyCategoryRename<T extends { category: string }>(
  records: T[],
  oldName: string,
  newName: string,
): T[] {
  if (!oldName || !newName || oldName === newName) return records;
  let changed = false;
  const next = records.map((record) => {
    if (record.category !== oldName) return record;
    changed = true;
    return { ...record, category: newName };
  });
  return changed ? next : records;
}
