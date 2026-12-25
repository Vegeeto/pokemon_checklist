/** Runs the app's real reads and writes against the real rules, in an emulator. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, type Firestore } from 'firebase/firestore';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { VARIANTS } from '../src/lib/model';
import { syncPokedex } from '../src/lib/sync';
import { saveNote, setVariant } from '../src/lib/writes';

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8085').split(':');
const rules = process.env.FIRESTORE_RULES ?? resolve(__dirname, '../firestore.rules');

let env: RulesTestEnvironment;
let me: Firestore;
let other: Firestore;
let admin: Firestore;
const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-pokemon-dex',
    firestore: { host, port: Number(port), rules: readFileSync(rules, 'utf8') },
  });
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, 'users/boss'), { uid: 'boss', role: 'admin' });
    await setDoc(doc(db, 'users/me'), { uid: 'me', role: 'user' });
    await setDoc(doc(db, 'pokemon/1'), { id: 1, name: 'kept as is', generation: 'Kanto', sprite: 's' });
    await setDoc(doc(db, 'users/me/pokemon/1'), { normal: true, shiny: false, lucky: true });
  });
  [me, other, admin] = [as('me'), as('other'), as('boss')];
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => env?.cleanup());

it('ticks one variant and keeps the others', async () => {
  await assertSucceeds(setVariant(me, 'me', [1], 'shiny', true));
  expect((await getDoc(doc(me, 'users/me/pokemon/1'))).data()).toMatchObject({ normal: true, shiny: true, lucky: true });
});

it('ticks hundreds of Pokémon at once', async () => {
  await assertSucceeds(setVariant(me, 'me', Array.from({ length: 450 }, (_, i) => i + 1), 'normal', true));
  expect((await getDocs(collection(me, 'users/me/pokemon'))).size).toBe(450);
});

it.each(VARIANTS)('ticks %s', async (variant) => {
  await assertSucceeds(setVariant(me, 'me', [2], variant, true));
  expect((await getDoc(doc(me, 'users/me/pokemon/2'))).data()).toMatchObject({ [variant]: true });
});

it('saves the rest when one Pokémon is refused', async () => {
  // An old document with a field the rules no longer allow refuses every update.
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore() as unknown as Firestore, 'users/me/pokemon/2'), { normal: true, obsolete: true });
  });
  const error = await setVariant(me, 'me', [1, 2, 3], 'shiny', true).catch((e: unknown) => e);
  const shiny = async (id: number) => (await getDoc(doc(me, `users/me/pokemon/${id}`))).data()?.shiny;
  expect([await shiny(1), await shiny(2), await shiny(3)]).toEqual([true, undefined, true]);
  expect(error).toMatchObject({ failedIds: [2] });
});

it("keeps other users out of someone's ticks and notes", async () => {
  await assertSucceeds(saveNote(me, 'me', 1, 'mine'));
  await assertFails(setVariant(other, 'me', [1], 'shiny', true));
  await assertFails(saveNote(other, 'me', 1, 'hacked'));
  await assertFails(saveNote(other, 'me', 1, ''));
  await assertFails(getDoc(doc(other, 'users/me/pokemonNotes/1')));
  await assertFails(getDocs(collection(other, 'users/me/pokemon')));
});

it('saves, replaces and deletes a note', async () => {
  const note = doc(me, 'users/me/pokemonNotes/1');
  await assertSucceeds(saveNote(me, 'me', 1, '  first '));
  await assertSucceeds(saveNote(me, 'me', 1, 'second'));
  expect((await getDoc(note)).data()?.text).toBe('second');
  await assertSucceeds(saveNote(me, 'me', 1, '   '));
  expect((await getDoc(note)).exists()).toBe(false);
});

it('refuses malformed notes', async () => {
  const note = doc(me, 'users/me/pokemonNotes/1');
  await assertSucceeds(setDoc(note, { text: 'é'.repeat(1000) }));
  await assertFails(setDoc(note, { text: 'x'.repeat(1001) }));
  await assertFails(setDoc(note, { text: '' }));
  await assertFails(setDoc(note, { text: 5 }));
  await assertFails(setDoc(note, { text: 'ok', extra: true }));
});

function stubPokeApi() {
  const results = [1, 2, 152, 10001].map((id) => ({ name: `mon-${id}`, url: `https://pokeapi.co/api/v2/pokemon/${id}/` }));
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ results })));
}

it('syncs only missing Pokémon for an admin, and is repeatable', async () => {
  stubPokeApi();
  expect(await syncPokedex(admin, 'boss')).toBe(3);
  expect((await getDoc(doc(admin, 'pokemon/1'))).data()?.name).toBe('kept as is');
  expect((await getDoc(doc(admin, 'pokemon/152'))).data()).toMatchObject({ id: 152, name: 'mon-152', generation: 'Johto' });
  expect((await getDoc(doc(admin, 'meta/pokedex'))).data()).toMatchObject({ totalCount: 4, newPokemonAdded: 3, lastUpdatedBy: 'boss' });
  expect(await syncPokedex(admin, 'boss')).toBe(0);
  expect((await getDocs(collection(admin, 'meta/pokedex/syncHistory'))).size).toBe(2);
});

it('refuses a sync by anyone else', async () => {
  stubPokeApi();
  await assertFails(syncPokedex(me, 'me'));
  expect((await getDocs(collection(me, 'pokemon'))).size).toBe(1);
});
