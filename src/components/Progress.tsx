import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { countOwned, regionOf, VARIANT_LABELS, VARIANTS, type Checklist, type Pokemon, type Variant } from '../lib/model';
import { VARIANT_STYLE } from './variants';

interface Props {
  pokemon: Pokemon[];
  checklist: Checklist;
  regions: string[];
  onTickRegion: (region: string, variant: Variant) => void;
}

export function Progress({ pokemon, checklist, regions, onTickRegion }: Props) {
  const [variant, setVariant] = useState<Variant | null>(null);

  return (
    <section aria-label="Progress" className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {VARIANTS.map((v) => {
          const { icon: Icon, color } = VARIANT_STYLE[v];
          return (
            <button
              key={v}
              aria-expanded={variant === v}
              onClick={() => setVariant(variant === v ? null : v)}
              className={`flex items-center gap-3 rounded-2xl border bg-white p-3 text-left dark:bg-slate-900/60 ${
                variant === v ? 'border-emerald-500' : 'border-slate-200 dark:border-white/10'
              }`}
            >
              <span className={`rounded-xl p-2 text-white ${color}`}><Icon className="size-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{VARIANT_LABELS[v]}</span>
                <span className="font-bold tabular-nums">{countOwned(pokemon, checklist, v)}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400"> / {pokemon.length}</span>
              </span>
              <ChevronDown className={`size-4 text-slate-400 ${variant === v ? 'rotate-180' : ''}`} />
            </button>
          );
        })}
      </div>
      {variant && (
        <ul aria-label={`${VARIANT_LABELS[variant]} by generation`} className="grid gap-x-8 gap-y-2 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-2 dark:border-white/10 dark:bg-slate-900/60">
          {regions.map((region) => {
            const list = pokemon.filter((p) => regionOf(p) === region);
            const owned = countOwned(list, checklist, variant);
            return (
              <li key={region} className="flex items-center gap-3 text-sm">
                <span className="w-24 truncate" title={region}>{region}</span>
                <progress aria-label={region} value={owned} max={list.length} className="h-2 min-w-0 flex-1 accent-emerald-600" />
                <span className="w-20 text-right text-xs tabular-nums">{owned} / {list.length}</span>
                <button className="btn px-2 py-1 text-xs" disabled={owned === list.length} aria-label={`Tick all ${region}`} onClick={() => onTickRegion(region, variant)}>
                  Tick all
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
