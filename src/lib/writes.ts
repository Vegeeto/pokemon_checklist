import { deleteDoc, doc, serverTimestamp, setDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { chunk, MAX_NOTE_LENGTH, type Variant } from './model';

/** Some Pokémon could not be saved; the others were. */
export class PartialSaveError extends Error {
  constructor(
    readonly failedIds: number[],
    reason: unknown,
  ) {
    super(reason instanceof Error ? reason.message : String(reason));
  }
}

/**
 * One write per Pokémon makes the page redraw for each and takes far too long
 * for a generation; one big batch loses every tick if a single one is refused.
 */
const GROUP_SIZE = 20;

/**
 * Sets one variant on any number of Pokémon. Merge writes touch only that
 * field, so ticks made elsewhere (e.g. on another device) are kept.
 *
 * Saves in small groups, and one by one within a group that is refused. All
 * groups are queued at once, so offline they are sent on reconnecting; the
 * promise settles when the server has answered.
 */
export async function setVariant(
  db: Firestore,
  uid: string,
  ids: number[],
  variant: Variant,
  value: boolean,
  onProgress: (done: number) => void = () => {},
) {
  const save = (group: number[]) => {
    const batch = writeBatch(db);
    for (const id of group) {
      batch.set(doc(db, 'users', uid, 'pokemon', String(id)), { [variant]: value, updatedAt: serverTimestamp() }, { merge: true });
    }
    return batch.commit();
  };

  const failedIds: number[] = [];
  let reason: unknown;
  let done = 0;
  await Promise.all(
    chunk(ids, GROUP_SIZE).map(async (group) => {
      try {
        await save(group);
      } catch (groupError) {
        if (group.length === 1) {
          failedIds.push(group[0]);
          reason = groupError;
        } else {
          const results = await Promise.allSettled(group.map((id) => save([id])));
          results.forEach((result, i) => {
            if (result.status === 'fulfilled') return;
            failedIds.push(group[i]);
            reason = result.reason;
          });
        }
      }
      done += group.length;
      onProgress(done);
    }),
  );
  if (failedIds.length > 0) throw new PartialSaveError(failedIds, reason);
}

/** Saves a note; an empty one is deleted. */
export async function saveNote(db: Firestore, uid: string, id: number, text: string) {
  const ref = doc(db, 'users', uid, 'pokemonNotes', String(id));
  const trimmed = text.trim().slice(0, MAX_NOTE_LENGTH);
  if (trimmed) await setDoc(ref, { text: trimmed, updatedAt: serverTimestamp() });
  else await deleteDoc(ref);
}
