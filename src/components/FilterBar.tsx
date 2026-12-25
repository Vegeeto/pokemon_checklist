import { useState } from 'react';
import { Filter, X } from 'lucide-react';
import { NO_FILTERS, VARIANT_LABELS, VARIANTS, type Filters, type VariantFilter } from '../lib/model';
import { VARIANT_STYLE } from './variants';

const NEXT: Record<VariantFilter, VariantFilter> = { all: 'owned', owned: 'missing', missing: 'all' };
const COLOR: Record<VariantFilter, string> = {
  all: 'border-slate-300 text-slate-600 dark:border-white/15 dark:text-slate-400',
  owned: 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  missing: 'border-red-500 bg-red-500/15 text-red-700 dark:text-red-300',
};

interface Props {
  filters: Filters;
  regions: string[];
  onChange: (filters: Filters) => void;
}

export function FilterBar({ filters, regions, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const set = (change: Partial<Filters>) => onChange({ ...filters, ...change });

  return (
    <section aria-label="Filters" className="space-y-3">
      <div className="flex gap-2">
        <input
          type="search"
          aria-label="Search"
          placeholder="Name or number"
          value={filters.search}
          onChange={(e) => set({ search: e.target.value })}
          className="field min-w-0 flex-1"
        />
        <button className="btn sm:hidden" aria-expanded={open} aria-label="More filters" onClick={() => setOpen(!open)}>
          <Filter className="size-4" />
        </button>
        <button className="btn" onClick={() => onChange(NO_FILTERS)}>
          <X className="size-4" /> Clear
        </button>
      </div>
      <div className={`${open ? 'flex' : 'hidden'} flex-wrap items-center gap-2 sm:flex`}>
        <input type="number" min="1" aria-label="From number" placeholder="From" value={filters.fromId} onChange={(e) => set({ fromId: e.target.value })} className="field w-24" />
        <input type="number" min="1" aria-label="To number" placeholder="To" value={filters.toId} onChange={(e) => set({ toId: e.target.value })} className="field w-24" />
        <select aria-label="Generation" value={filters.region} onChange={(e) => set({ region: e.target.value })} className="field">
          <option value="all">All generations</option>
          {regions.map((r) => <option key={r}>{r}</option>)}
        </select>
        <select aria-label="Status" value={filters.status} onChange={(e) => set({ status: e.target.value as Filters['status'] })} className="field">
          <option value="all">Any status</option>
          <option value="complete">Complete</option>
          <option value="incomplete">Incomplete</option>
        </select>
        <label className="flex items-center gap-2 px-2 text-sm">
          <input type="checkbox" checked={filters.withNotes} onChange={(e) => set({ withNotes: e.target.checked })} className="accent-emerald-600" />
          With notes
        </label>
        {VARIANTS.map((v) => {
          const state = filters.variants[v] ?? 'all';
          const Icon = VARIANT_STYLE[v].icon;
          return (
            <button
              key={v}
              onClick={() => set({ variants: { ...filters.variants, [v]: NEXT[state] } })}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${COLOR[state]}`}
            >
              <Icon className="size-3.5" /> {VARIANT_LABELS[v]}: {state}
            </button>
          );
        })}
      </div>
    </section>
  );
}
