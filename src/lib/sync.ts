import { collection, doc, getDocsFromServer, serverTimestamp, writeBatch, type Firestore } from 'firebase/firestore';
import { chunk, generationFromId } from './model';

const POKEAPI_LIST = 'https://pokeapi.co/api/v2/pokemon?limit=2000';
const SPRITES = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';
const BATCH_SIZE = 100;

export interface SyncProgress {
  done: number;
  total: number;
}

/**
 * Adds the Pokémon that PokéAPI has and Firestore does not. Existing documents
 * are never written. Returns how many were added.
 */
export async function syncPokedex(
  db: Firestore,
  uid: string,
  onProgress: (progress: SyncProgress) => void = () => {},
): Promise<number> {
  const response = await fetch(POKEAPI_LIST);
  if (!response.ok) throw new Error(`PokéAPI answered with status ${response.status}`);
  const { results } = (await response.json()) as { results: { name: string; url: string }[] };

  // Ask the server: a stale cache would make existing Pokémon look missing.
  const existing = new Set((await getDocsFromServer(collection(db, 'pokemon'))).docs.map((d) => d.id));
  const missing = results
    .map(({ name, url }) => ({ name, id: Number(url.split('/').filter(Boolean).pop()) }))
    .filter(({ id }) => Number.isInteger(id) && !existing.has(String(id)));

  onProgress({ done: 0, total: missing.length });
  let done = 0;
  for (const part of chunk(missing, BATCH_SIZE)) {
    const batch = writeBatch(db);
    for (const { id, name } of part) {
      batch.set(doc(db, 'pokemon', String(id)), {
        id,
        name,
        generation: generationFromId(id),
        sprite: `${SPRITES}/${id}.png`,
        addedAt: serverTimestamp(),
        lastSyncedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    done += part.length;
    onProgress({ done, total: missing.length });
  }

  const totalCount = existing.size + missing.length;
  const summary = writeBatch(db);
  summary.set(doc(db, 'meta', 'pokedex'), {
    totalCount,
    lastUpdatedAt: serverTimestamp(),
    lastUpdatedBy: uid,
    newPokemonAdded: missing.length,
  });
  summary.set(doc(collection(db, 'meta', 'pokedex', 'syncHistory')), {
    timestamp: serverTimestamp(),
    userId: uid,
    newCount: missing.length,
    totalCount,
  });
  await summary.commit();
  return missing.length;
}
