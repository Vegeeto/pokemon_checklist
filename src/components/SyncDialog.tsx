import { useState } from 'react';
import { db } from '../firebase';
import { syncPokedex, type SyncProgress } from '../lib/sync';
import { Modal } from './Modal';

export function SyncDialog({ uid, onClose }: { uid: string; onClose: () => void }) {
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [added, setAdded] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setRunning(true);
    setError(null);
    setAdded(null);
    setProgress(null);
    try {
      setAdded(await syncPokedex(db, uid, setProgress));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  return (
    // Closing mid-sync would hide the result, so wait for it.
    <Modal title="Sync Pokédex" onClose={() => !running && onClose()}>
      <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
        Adds Pokémon that are in PokéAPI but missing here. Existing Pokémon and ticks are not changed.
      </p>
      {running && (
        <div role="status" className="mb-4 text-sm">
          {progress ? `Added ${progress.done} of ${progress.total}` : 'Comparing with PokéAPI…'}
          <progress className="mt-2 w-full accent-emerald-600" value={progress?.done} max={progress?.total || 1} />
        </div>
      )}
      {added !== null && (
        <p role="status" className="mb-4 text-sm text-emerald-700 dark:text-emerald-400">
          {added === 0 ? 'Already up to date.' : `Added ${added} Pokémon.`}
        </p>
      )}
      {error && <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">Sync failed: {error}</p>}
      <button className="btn btn-primary w-full" disabled={running} onClick={start}>
        {running ? 'Syncing…' : 'Start sync'}
      </button>
    </Modal>
  );
}
