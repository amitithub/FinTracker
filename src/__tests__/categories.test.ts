import { describe, expect, it } from 'vitest';
import {
  applyCategoryRename,
  checkCategoryName,
  isKnownCategory,
  nextCategoryColor,
  resolveCategoryColor,
  resolveCategoryList,
  resolveCategoryNames,
} from '../lib/categories';
import { UserPreferences } from '../types/expense';

const prefs = (over: Partial<UserPreferences> = {}): UserPreferences => ({
  ownerId: 'test',
  baseCurrency: 'INR',
  monthlyBudgetLimit: 50000,
  themePreference: 'system',
  ...over,
});

const withCustom = (...names: string[]) =>
  prefs({ customCategories: names.map((name, i) => ({ name, color: `#00000${i}` })) });

describe('category resolution', () => {
  it('lists the built-ins in order, then custom additions', () => {
    const list = resolveCategoryList(withCustom('Personal Care'));
    expect(list[0].name).toBe('Housing');
    expect(list[0].builtIn).toBe(true);
    expect(list.at(-1)!.name).toBe('Personal Care');
    expect(list.at(-1)!.builtIn).toBe(false);
  });

  it('applies a rename in place, keeping the category built-in and its colour', () => {
    const list = resolveCategoryList(prefs({ categoryRenames: { Housing: 'Residence' } }));
    const residence = list.find((c) => c.name === 'Residence');
    expect(residence).toBeDefined();
    expect(residence!.builtIn).toBe(true);
    expect(residence!.originalName).toBe('Housing');
    // Renaming must not change the position or the colour.
    expect(list.findIndex((c) => c.name === 'Residence')).toBe(0);
    expect(residence!.color).toBe(resolveCategoryList(prefs())[0].color);
    expect(list.some((c) => c.name === 'Housing')).toBe(false);
  });

  it('ignores blank and malformed custom entries instead of rendering them', () => {
    const list = resolveCategoryList(
      prefs({ customCategories: [{ name: '  ', color: '#fff' }, { name: 'Valid', color: '#000' }] }),
    );
    expect(list.some((c) => c.name === 'Valid')).toBe(true);
    expect(list.filter((c) => !c.name.trim())).toHaveLength(0);
  });

  it('resolves colours for built-ins, renamed built-ins and customs', () => {
    const p = withCustom('Personal Care');
    const builtIn = resolveCategoryColor('Housing', p);
    const pRenamed = prefs({
      categoryRenames: { Housing: 'Residence' },
      customCategories: [{ name: 'Personal Care', color: '#ABCDEF' }],
    });
    // A renamed built-in keeps its original colour rather than falling to grey.
    expect(resolveCategoryColor('Residence', pRenamed)).toBe(builtIn);
    expect(resolveCategoryColor('Personal Care', pRenamed)).toBe('#ABCDEF');
    expect(resolveCategoryColor('Never Heard Of It', p)).toBe('#64748B');
  });

  it('never reuses a colour that is already taken', () => {
    const settled = resolveCategoryList(withCustom('A', 'B', 'C'));
    const next = nextCategoryColor(withCustom('A', 'B', 'C'));
    expect(settled.some((c) => c.color.toUpperCase() === next.toUpperCase())).toBe(false);
  });

  it('treats custom and renamed names as known', () => {
    const p = prefs({
      categoryRenames: { Housing: 'Residence' },
      customCategories: [{ name: 'Personal Care', color: '#000' }],
    });
    expect(isKnownCategory('Residence', p)).toBe(true);
    expect(isKnownCategory('Personal Care', p)).toBe(true);
    expect(isKnownCategory('Housing', p)).toBe(false);
    expect(resolveCategoryNames(p)).not.toContain('Housing');
  });
});

describe('checkCategoryName', () => {
  // Regression hotfix: the duplicate check filtered on `originalName`, which is
  // null for every custom category. Passing null as the exclusion therefore
  // dropped all custom categories from the comparison and let the same custom
  // name be added twice.
  it('rejects a duplicate custom category name', () => {
    const p = withCustom('Personal Care');
    const result = checkCategoryName('Personal Care', p);
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/already exists/i);
  });

  it('rejects a duplicate regardless of case and surrounding whitespace', () => {
    const p = withCustom('Personal Care');
    expect(checkCategoryName('  personal care  ', p).valid).toBe(false);
  });

  it('rejects a custom name that collides with a built-in', () => {
    expect(checkCategoryName('Housing', prefs()).valid).toBe(false);
  });

  it('rejects a custom name that collides with a renamed built-in', () => {
    const p = prefs({ categoryRenames: { Housing: 'Residence' } });
    expect(checkCategoryName('Residence', p).valid).toBe(false);
  });

  // A rename must not clash with the name it is replacing.
  it('allows a category to keep its own name when renaming', () => {
    const p = withCustom('Personal Care');
    expect(checkCategoryName('Personal Care', p, 'Personal Care').valid).toBe(true);
  });

  it('allows renaming to a genuinely new name', () => {
    expect(checkCategoryName('Residence', prefs(), 'Housing').valid).toBe(true);
  });

  it('rejects empty, over-long, and malformed names', () => {
    expect(checkCategoryName('   ', prefs()).valid).toBe(false);
    expect(checkCategoryName('x'.repeat(41), prefs()).valid).toBe(false);
    expect(checkCategoryName('Bad;DROP TABLE', prefs()).valid).toBe(false);
    // Charset must match the Firestore rule, or the write is rejected server-side.
    expect(checkCategoryName('Coffee & Tea', prefs()).valid).toBe(true);
    expect(checkCategoryName('A/B', prefs()).valid).toBe(false);
  });
});

describe('applyCategoryRename', () => {
  it('moves matching records and leaves others untouched', () => {
    const records = [
      { id: '1', category: 'Housing' },
      { id: '2', category: 'Food & Dining' },
      { id: '3', category: 'Housing' },
    ];
    const next = applyCategoryRename(records, 'Housing', 'Residence');
    expect(next.map((r) => r.category)).toEqual(['Residence', 'Food & Dining', 'Residence']);
    expect(records[0].category).toBe('Housing'); // original not mutated
  });

  it('returns the same array identity when nothing matches', () => {
    const records = [{ id: '1', category: 'Housing' }];
    expect(applyCategoryRename(records, 'Travel', 'Trips')).toBe(records);
  });

  it('is a no-op for an identical or empty rename', () => {
    const records = [{ id: '1', category: 'Housing' }];
    expect(applyCategoryRename(records, 'Housing', 'Housing')).toBe(records);
    expect(applyCategoryRename(records, '', 'X')).toBe(records);
  });
});
