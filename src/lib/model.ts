import type { Timestamp } from 'firebase/firestore';

/** The six checklist fields. These names are fixed by the Firestore rules. */
export const VARIANTS = ['normal', 'shiny', 'lucky', 'perfect', 'luckyShiny', 'maxLevel'] as const;
export type Variant = (typeof VARIANTS)[number];

export const VARIANT_LABELS: Record<Variant, string> = {
  normal: 'Normal',
  shiny: 'Shiny',
  lucky: 'Lucky',
  perfect: 'Perfect',
  luckyShiny: 'Lucky Shiny',
  maxLevel: 'Max Level',
};

export interface Pokemon {
  id: number;
  name: string;
  generation: string;
  sprite: string;
}

export type Ticks = Partial<Record<Variant, boolean>> & { updatedAt?: Timestamp | null };
/** Checklist documents by Pokémon ID. */
export type Checklist = Record<string, Ticks>;
export type Notes = Record<string, string>;

export const MAX_NOTE_LENGTH = 1000;

const GENERATION_LIMITS: [string, number][] = [
  ['Kanto', 151],
  ['Johto', 251],
  ['Hoenn', 386],
  ['Sinnoh', 493],
  ['Unova', 649],
  ['Kalos', 721],
  ['Alola', 809],
  ['Galar', 905],
  ['Paldea', 1025],
];

/** The value stored in `/pokemon`. */
export function generationFromId(id: number): string {
  return GENERATION_LIMITS.find(([, last]) => id <= last)?.[0] ?? 'Future Generations';
}

/** PokéAPI numbers alternate forms from 10001; they are not a generation. */
export const FORMS = 'Forms';
export const REGIONS = [...GENERATION_LIMITS.map(([name]) => name), 'Future Generations', FORMS];

export function regionOf(pokemon: Pokemon): string {
  return pokemon.id > 10000 ? FORMS : pokemon.generation;
}

export type VariantFilter = 'all' | 'owned' | 'missing';

export interface Filters {
  search: string;
  fromId: string;
  toId: string;
  region: string;
  status: 'all' | 'complete' | 'incomplete';
  variants: Partial<Record<Variant, VariantFilter>>;
  withNotes: boolean;
}

export const NO_FILTERS: Filters = {
  search: '',
  fromId: '',
  toId: '',
  region: 'all',
  status: 'all',
  variants: {},
  withNotes: false,
};

export function isComplete(ticks: Ticks | undefined): boolean {
  return VARIANTS.every((v) => ticks?.[v]);
}

export function filterPokemon(list: Pokemon[], checklist: Checklist, notes: Notes, f: Filters): Pokemon[] {
  const search = f.search.trim().toLowerCase();
  const number = /^#?\d+$/.test(search) ? Number(search.replace('#', '')) : null;
  return list.filter((p) => {
    const ticks = checklist[p.id];
    if (number !== null ? p.id !== number : !p.name.toLowerCase().includes(search)) return false;
    if (f.fromId && p.id < Number(f.fromId)) return false;
    if (f.toId && p.id > Number(f.toId)) return false;
    if (f.region !== 'all' && regionOf(p) !== f.region) return false;
    if (f.status !== 'all' && isComplete(ticks) !== (f.status === 'complete')) return false;
    if (f.withNotes && !notes[p.id]) return false;
    return VARIANTS.every((v) => {
      const wanted = f.variants[v] ?? 'all';
      return wanted === 'all' || !!ticks?.[v] === (wanted === 'owned');
    });
  });
}

export function countOwned(list: Pokemon[], checklist: Checklist, variant: Variant): number {
  return list.reduce((n, p) => n + (checklist[p.id]?.[variant] ? 1 : 0), 0);
}

/** IDs in `list` that do not have `variant` ticked yet. */
export function missingIds(list: Pokemon[], checklist: Checklist, variant: Variant): number[] {
  return list.filter((p) => !checklist[p.id]?.[variant]).map((p) => p.id);
}

export function displayNumber(id: number): string {
  return `#${String(id).padStart(3, '0')}`;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
