import { CircleCheck, NotebookPen } from 'lucide-react';
import { displayNumber, isComplete, regionOf, VARIANT_LABELS, VARIANTS, type Pokemon, type Ticks, type Variant } from '../lib/model';
import { Sprite } from './Sprite';
import { VARIANT_STYLE } from './variants';

interface Props {
  pokemon: Pokemon;
  ticks: Ticks | undefined;
  note: string | undefined;
  notesAvailable: boolean;
  showImages: boolean;
  onToggle: (variant: Variant, value: boolean) => void;
  onNote: () => void;
}

export function PokemonCard({ pokemon, ticks, note, notesAvailable, showImages, onToggle, onNote }: Props) {
  const complete = isComplete(ticks);
  return (
    <li
      aria-label={pokemon.name}
      className={`flex min-w-0 flex-col rounded-3xl border p-3 sm:p-4 ${
        complete
          ? 'border-emerald-500/60 bg-emerald-50 dark:bg-emerald-950/50'
          : 'border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/60'
      }`}
    >
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1 font-mono">
          {displayNumber(pokemon.id)}
          {complete && <CircleCheck aria-label="Complete" className="size-4 text-emerald-500" />}
        </span>
        <button
          onClick={onNote}
          disabled={!notesAvailable}
          aria-label={`${note ? 'Edit' : 'Add'} note for ${pokemon.name}`}
          title={notesAvailable ? note || 'Add note' : 'Notes are not available yet'}
          className={`rounded-lg p-2 disabled:opacity-30 ${
            note ? 'bg-amber-400 text-slate-950' : 'hover:bg-slate-100 dark:hover:bg-white/10'
          }`}
        >
          <NotebookPen className="size-4" />
        </button>
      </div>
      {showImages && <Sprite pokemon={pokemon} className="mx-auto size-24" />}
      <h3 className="mt-1 truncate text-center font-bold capitalize" title={pokemon.name}>{pokemon.name}</h3>
      <p className="mb-3 truncate text-center text-xs text-slate-500 dark:text-slate-400">{regionOf(pokemon)}</p>
      <div className="mt-auto grid grid-cols-3 gap-2">
        {VARIANTS.map((v) => {
          const { icon: Icon, color } = VARIANT_STYLE[v];
          const on = !!ticks?.[v];
          return (
            <button
              key={v}
              onClick={() => onToggle(v, !on)}
              aria-pressed={on}
              aria-label={`${VARIANT_LABELS[v]} ${pokemon.name}`}
              title={VARIANT_LABELS[v]}
              className={`flex items-center justify-center rounded-xl border p-2.5 ${
                on
                  ? `${color} border-transparent text-white`
                  : 'border-slate-200 bg-slate-100 text-slate-400 hover:bg-slate-200 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-500 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="size-5" />
            </button>
          );
        })}
      </div>
    </li>
  );
}
