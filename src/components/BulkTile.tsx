import { Check } from 'lucide-react';
import { displayNumber, VARIANT_LABELS, VARIANTS, type Pokemon, type Ticks } from '../lib/model';
import { Sprite } from './Sprite';
import { VARIANT_STYLE } from './variants';

interface Props {
  pokemon: Pokemon;
  ticks: Ticks | undefined;
  selected: boolean;
  showImages: boolean;
  onSelect: () => void;
}

export function BulkTile({ pokemon, ticks, selected, showImages, onSelect }: Props) {
  const owned = VARIANTS.filter((v) => ticks?.[v]);
  return (
    <li className="min-w-0">
      <button
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={`Select ${pokemon.name}`}
        title={`${pokemon.name}: ${owned.map((v) => VARIANT_LABELS[v]).join(', ') || 'nothing ticked'}`}
        className={`relative flex size-full flex-col items-center rounded-2xl border p-1.5 ${
          selected
            ? 'border-emerald-500 bg-emerald-100 ring-2 ring-emerald-500 dark:bg-emerald-950'
            : 'border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/60'
        }`}
      >
        {selected && <Check className="absolute top-1 right-1 size-4 rounded-full bg-emerald-600 p-0.5 text-white" />}
        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">{displayNumber(pokemon.id)}</span>
        {showImages && <Sprite pokemon={pokemon} className="size-12" />}
        <span className="w-full truncate text-center text-xs capitalize">{pokemon.name}</span>
        <span className="mt-1 flex h-1.5 gap-0.5">
          {owned.map((v) => <span key={v} className={`size-1.5 rounded-full ${VARIANT_STYLE[v].color}`} />)}
        </span>
      </button>
    </li>
  );
}
