import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import type { Checklist, Notes, Pokemon } from './model';

/** Live data for one user. Mount it with a `key` of the uid so users never mix. */
export function useChecklist(uid: string) {
  const [pokemon, setPokemon] = useState<Pokemon[] | null>(null);
  const [checklist, setChecklist] = useState<Checklist | null>(null);
  const [notes, setNotes] = useState<Notes>({});
  const [notesAvailable, setNotesAvailable] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [pendingTicks, setPendingTicks] = useState(false);
  const [pendingNotes, setPendingNotes] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fail = (err: Error) => setError(err.message);
    const live = { includeMetadataChanges: true };
    const unsubscribe = [
      onSnapshot(
        query(collection(db, 'pokemon'), orderBy('id', 'asc')),
        (snap) => setPokemon(snap.docs.map((d) => d.data() as Pokemon)),
        fail,
      ),
      onSnapshot(
        collection(db, 'users', uid, 'pokemon'),
        live,
        (snap) => {
          setChecklist(Object.fromEntries(snap.docs.map((d) => [d.id, d.data()])));
          setPendingTicks(snap.metadata.hasPendingWrites);
        },
        fail,
      ),
      onSnapshot(
        collection(db, 'users', uid, 'pokemonNotes'),
        live,
        (snap) => {
          setNotes(Object.fromEntries(snap.docs.map((d) => [d.id, String(d.data().text ?? '')])));
          setPendingNotes(snap.metadata.hasPendingWrites);
          setNotesAvailable(true);
        },
        // Refused until the notes rule is published; the rest keeps working.
        () => setNotesAvailable(false),
      ),
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => setIsAdmin(snap.data()?.role === 'admin'),
        () => setIsAdmin(false),
      ),
    ];
    return () => unsubscribe.forEach((stop) => stop());
  }, [uid]);

  return {
    pokemon: pokemon ?? [],
    checklist: checklist ?? {},
    // Both must be known, or everything would briefly look unticked.
    loading: pokemon === null || checklist === null,
    notes,
    notesAvailable,
    isAdmin,
    saving: pendingTicks || pendingNotes,
    error,
  };
}
