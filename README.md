# Pokémon Go Dex

A client-side Pokémon GO checklist, with Google sign-in and data in Firestore.

- **Cards** with six variants each, filters, and progress per generation.
- **Bulk mode**: a compact grid to select several Pokémon and tick a variant for all of them.
- **Tick a generation**: tick every Pokémon of a generation at once, with Undo.
- **Notes**: optional text per Pokémon. They need the `pokemonNotes` rule in `firestore.rules` to be published; until then the note buttons are disabled.
- **Sync Pokédex** (admins only): adds Pokémon that PokéAPI has and Firestore does not.

## Run

```sh
cp .env.example .env   # fill in the Firebase values
npm install
npm run dev            # http://localhost:3100/pokemon_checklist/
```

## Test

`npm test` runs the unit and interface tests. `npm run test:rules` runs the real reads and writes against the
rules in `firestore.rules` (or `FIRESTORE_RULES`). It needs a Firestore emulator on
`127.0.0.1:8085` (or `FIRESTORE_EMULATOR_HOST`), and never touches live data.

## Deploy

Run `npm run build`, commit `dist/`, and push to `main`. The GitHub workflow
publishes `dist/` to the `gh-pages` branch. `VITE_BASE_URL` must match the repository name.

`firestore.rules` is published by hand in the Firebase console, in the database named in `VITE_FIREBASE_DATABASE_ID`.
