import { useEffect, useMemo, useRef, useState } from 'react';
import { signOut, type User } from 'firebase/auth';
import { Image as ImageIcon, ImageOff, LayoutGrid, ListChecks, LogOut, Moon, RefreshCw, Sun, X } from 'lucide-react';
import { auth, db } from '../firebase';
import { filterPokemon, missingIds, NO_FILTERS, REGIONS, regionOf, VARIANT_LABELS, VARIANTS, type Filters, type Pokemon, type Variant } from '../lib/model';
import { useChecklist } from '../lib/useChecklist';
import { usePreference } from '../lib/usePreference';
import { PartialSaveError, saveNote, setVariant } from '../lib/writes';
import { BulkTile } from './BulkTile';
import { FilterBar } from './FilterBar';
import { NoteDialog } from './NoteDialog';
import { PokemonCard } from './PokemonCard';
import { Progress } from './Progress';
import { SyncDialog } from './SyncDialog';
import { TickGenerationDialog } from './TickGenerationDialog';
import { VARIANT_STYLE } from './variants';

const CARD_PAGE = Number(import.meta.env.VITE_PAGINATION_LIMIT) || 60;
const BULK_PAGE = 300;

/** The message at the bottom; `ids` are what Undo would untick. */
type Notice = { message: string; ids: number[]; variant: Variant } | null;

export function ChecklistPage({ user }: { user: User }) {
  const data = useChecklist(user.uid);
  const { pokemon, checklist, notes } = data;

  const [dark, setDark] = usePreference('dark', true);
  const [showImages, setShowImages] = usePreference('images', true);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [bulk, setBulk] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [pages, setPages] = useState(1);
  const [generation, setGeneration] = useState<{ region: string; variant: Variant } | null>(null);
  const [noteFor, setNoteFor] = useState<Pokemon | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const lastJob = useRef(0);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const regions = useMemo(() => {
    const present = new Set(pokemon.map(regionOf));
    return REGIONS.filter((r) => present.has(r));
  }, [pokemon]);
  const filtered = useMemo(() => filterPokemon(pokemon, checklist, notes, filters), [pokemon, checklist, notes, filters]);
  const visible = filtered.slice(0, pages * (bulk ? BULK_PAGE : CARD_PAGE));

  const showError = (err: unknown) => {
    const failed = err instanceof PartialSaveError ? err.failedIds : [];
    const names = pokemon.filter((p) => failed.includes(p.id)).map((p) => p.name);
    const which = names.length > 0 ? ` for ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} more` : ''}` : '';
    setWriteError(`Could not save${which}: ${err instanceof Error ? err.message : String(err)}`);
  };

  /** Firestore shows a write at once and reverts it itself if it is refused. */
  const report = (write: Promise<void>) => {
    setWriteError(null);
    write.catch(showError);
  };

  /** Undo is offered once saving has finished, for exactly what was saved. */
  const tickMany = async (ids: number[], variant: Variant, where = '') => {
    if (ids.length === 0) return;
    const job = ++lastJob.current;
    const update = (next: Notice) => {
      if (job === lastJob.current) setNotice(next);
    };
    const what = `as ${VARIANT_LABELS[variant]}${where}`;
    const progress = (done: number) => update({ message: `Saving ${done} of ${ids.length} Pokémon ${what}…`, ids: [], variant });
    setWriteError(null);
    progress(0);
    try {
      await setVariant(db, user.uid, ids, variant, true, progress);
      update({ message: `Ticked ${ids.length} Pokémon ${what}.`, ids, variant });
    } catch (err) {
      const failed = err instanceof PartialSaveError ? err.failedIds : ids;
      const saved = ids.filter((id) => !failed.includes(id));
      update(saved.length > 0 ? { message: `Ticked ${saved.length} of ${ids.length} Pokémon ${what}.`, ids: saved, variant } : null);
      showError(err);
    }
  };

  const changeFilters = (next: Filters) => {
    setFilters(next);
    setPages(1);
    // A selection you can no longer see would be ticked by surprise.
    setSelected(new Set());
  };

  const changeMode = () => {
    setBulk(!bulk);
    setPages(1);
    setSelected(new Set());
  };

  const toggleSelected = (id: number) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  };

  const tickSelected = (variant: Variant) => {
    const ids = missingIds(pokemon.filter((p) => selected.has(p.id)), checklist, variant);
    if (ids.length === 0) setNotice({ message: `All selected are already ticked as ${VARIANT_LABELS[variant]}.`, ids, variant });
    void tickMany(ids, variant);
    setSelected(new Set());
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-40 text-slate-900 dark:bg-slate-950 dark:text-white">
      <header className="border-b border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/60">
        <div className="mx-auto flex max-w-7xl items-center gap-1 px-4 py-3 sm:gap-2">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className="size-9 rounded-xl" />
          <h1 className="mr-auto text-base leading-tight font-bold sm:text-lg">Pokémon Go Dex</h1>
          {data.saving && <span role="status" className="text-xs text-slate-500 dark:text-slate-400">Saving…</span>}
          {data.isAdmin && (
            <button className="btn" aria-label="Sync Pokédex" onClick={() => setSyncing(true)}>
              <RefreshCw className="size-4" /> <span className="hidden sm:inline">Sync Pokédex</span>
            </button>
          )}
          <button className="btn" onClick={() => setDark(!dark)} aria-label={dark ? 'Use light mode' : 'Use dark mode'}>
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <button className="btn" onClick={() => setShowImages(!showImages)} aria-label={showImages ? 'Hide images' : 'Show images'}>
            {showImages ? <ImageIcon className="size-4" /> : <ImageOff className="size-4" />}
          </button>
          <button className="btn" onClick={() => signOut(auth)} aria-label="Sign out" title={user.displayName ?? undefined}>
            <LogOut className="size-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        {data.error && (
          <p role="alert" className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
            Could not load your data: {data.error}
          </p>
        )}

        {data.loading ? (
          !data.error && <p role="status" className="py-20 text-center text-slate-500">Loading your checklist…</p>
        ) : pokemon.length === 0 ? (
          <p className="py-20 text-center text-slate-500">
            No Pokémon yet. {data.isAdmin ? 'Use “Sync Pokédex” to add them.' : 'If you are offline, connect once to load them.'}
          </p>
        ) : (
          <>
            <Progress pokemon={pokemon} checklist={checklist} regions={regions} onTickRegion={(region, variant) => setGeneration({ region, variant })} />
            <FilterBar filters={filters} regions={regions} onChange={changeFilters} />

            <div className="flex flex-wrap items-center gap-2">
              <h2 className="w-full text-sm sm:mr-auto sm:w-auto text-slate-600 dark:text-slate-400">Showing {filtered.length} Pokémon</h2>
              {bulk && (
                <button className="btn" disabled={filtered.length === 0} onClick={() => setSelected(new Set(filtered.map((p) => p.id)))}>
                  Select all {filtered.length}
                </button>
              )}
              <button
                className="btn"
                onClick={() => setGeneration({ region: regions.includes(filters.region) ? filters.region : regions[0], variant: 'normal' })}
              >
                <ListChecks className="size-4" /> Tick a generation
              </button>
              <button className={`btn ${bulk ? 'btn-primary' : ''}`} aria-pressed={bulk} onClick={changeMode}>
                <LayoutGrid className="size-4" /> Bulk mode
              </button>
            </div>

            {bulk ? (
              <ul aria-label="Pokémon" className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 xl:grid-cols-12">
                {visible.map((p) => (
                  <BulkTile key={p.id} pokemon={p} ticks={checklist[p.id]} selected={selected.has(p.id)} showImages={showImages} onSelect={() => toggleSelected(p.id)} />
                ))}
              </ul>
            ) : (
              <ul aria-label="Pokémon" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {visible.map((p) => (
                  <PokemonCard
                    key={p.id}
                    pokemon={p}
                    ticks={checklist[p.id]}
                    note={notes[p.id]}
                    notesAvailable={data.notesAvailable}
                    showImages={showImages}
                    onToggle={(variant, value) => report(setVariant(db, user.uid, [p.id], variant, value))}
                    onNote={() => setNoteFor(p)}
                  />
                ))}
              </ul>
            )}
            {filtered.length === 0 && <p className="py-12 text-center text-slate-500">No Pokémon match these filters.</p>}
            {visible.length < filtered.length && (
              <button className="btn mx-auto flex" onClick={() => setPages(pages + 1)}>
                Load more ({filtered.length - visible.length} left)
              </button>
            )}
          </>
        )}
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-2xl flex-col gap-2 p-4 *:pointer-events-auto">
        {writeError && (
          <div role="alert" className="flex items-center gap-3 rounded-2xl bg-red-800 p-3 pl-4 text-sm text-white shadow-xl">
            <span className="min-w-0 flex-1 break-words">{writeError}</span>
            <button aria-label="Dismiss error" className="rounded-lg p-1 hover:bg-white/10" onClick={() => setWriteError(null)}>
              <X className="size-4" />
            </button>
          </div>
        )}
        {notice && (
          <div role="status" className="flex items-center gap-3 rounded-2xl bg-slate-800 p-3 pl-4 text-sm text-white shadow-xl ring-1 ring-white/15">
            <span className="flex-1">{notice.message}</span>
            {notice.ids.length > 0 && (
              <button
                className="rounded-lg px-3 py-1 font-bold text-emerald-300 hover:bg-white/10"
                onClick={() => {
                  report(setVariant(db, user.uid, notice.ids, notice.variant, false));
                  setNotice(null);
                }}
              >
                Undo
              </button>
            )}
            <button aria-label="Dismiss" className="rounded-lg p-1 hover:bg-white/10" onClick={() => setNotice(null)}>
              <X className="size-4" />
            </button>
          </div>
        )}
        {selected.size > 0 && (
          <div role="toolbar" aria-label="Tick selected" className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl dark:border-white/15 dark:bg-slate-900">
            <span className="mr-auto text-sm font-bold">{selected.size} selected</span>
            {VARIANTS.map((v) => {
              const { icon: Icon, color } = VARIANT_STYLE[v];
              return (
                <button key={v} onClick={() => tickSelected(v)} aria-label={`Tick selected as ${VARIANT_LABELS[v]}`} title={VARIANT_LABELS[v]} className={`rounded-xl p-2.5 text-white ${color}`}>
                  <Icon className="size-5" />
                </button>
              );
            })}
            <button className="btn" aria-label="Clear selection" onClick={() => setSelected(new Set())}><X className="size-4" /></button>
          </div>
        )}
      </div>

      {generation && (
        <TickGenerationDialog
          pokemon={pokemon}
          checklist={checklist}
          regions={regions}
          initial={generation}
          onClose={() => setGeneration(null)}
          onConfirm={(ids, variant, region) => {
            void tickMany(ids, variant, ` in ${region}`);
            setGeneration(null);
          }}
        />
      )}
      {noteFor && (
        <NoteDialog
          pokemon={noteFor}
          note={notes[noteFor.id] ?? ''}
          onClose={() => setNoteFor(null)}
          onSave={(text) => {
            report(saveNote(db, user.uid, noteFor.id, text));
            setNoteFor(null);
          }}
        />
      )}
      {syncing && data.isAdmin && <SyncDialog uid={user.uid} onClose={() => setSyncing(false)} />}
    </div>
  );
}
