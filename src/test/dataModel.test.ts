/**
 * Cross-file consistency of the checklist data model.
 *
 * The variant field names live in four places at once: the `UserPokemonData`
 * type, the UI that reads them (PokemonCard, FilterBar), the code that writes
 * them (App), and the `firestore.rules` allow-list. A rename applied to only
 * some of them produces silent data loss, so pin them together.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseAllowedFields } from "./mocks";

const SRC = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(SRC, p), "utf8");

/** The single source of truth for the six trackable variants. */
export const VARIANT_FIELDS = ["normal", "shiny", "lucky", "perfect", "luckyShiny", "maxLevel"] as const;

describe("UserPokemonData variant fields", () => {
  it("types.ts declares exactly the six variants plus updatedAt", () => {
    const types = read("types.ts");
    const body = types.match(/export interface UserPokemonData \{([\s\S]*?)\n\}/);
    expect(body, "UserPokemonData interface not found").toBeTruthy();
    const declared = [...body![1].matchAll(/^\s*(\w+)\??:/gm)].map((m) => m[1]);
    expect(declared).toEqual([...VARIANT_FIELDS, "updatedAt"]);
  });

  it("firestore.rules allows exactly the six variants plus updatedAt on the user checklist", () => {
    const allowed = parseAllowedFields();
    expect(allowed.get("users/{userId}/pokemon")).toEqual([...VARIANT_FIELDS, "updatedAt"]);
  });

  it.each([
    ["App.tsx", "App.tsx"],
    ["components/PokemonCard.tsx", "PokemonCard"],
    ["components/FilterBar.tsx", "FilterBar"],
  ])("%s references every variant field by its canonical name", (file) => {
    const source = read(file);
    for (const field of VARIANT_FIELDS) {
      expect(source, `${file} never mentions "${field}"`).toContain(field);
    }
  });

  it("no source file writes a variant field the rules would reject", () => {
    // Any identifier used as a checklist field must be in the allow-list.
    // "suerte" is the Spanish word for "lucky" and appeared in a partial
    // rename; Firestore rules reject it, so every write silently fails.
    const files = ["App.tsx", "types.ts", "components/PokemonCard.tsx", "components/FilterBar.tsx"];
    const offenders: string[] = [];
    for (const file of files) {
      const source = read(file);
      for (const stray of ["suerte", "afortunado", "brillante", "nivelMaximo"]) {
        if (new RegExp(`\\b${stray}\\b`).test(source)) offenders.push(`${file} -> ${stray}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("firestore.rules", () => {
  const rules = readFileSync(path.resolve(__dirname, "../../firestore.rules"), "utf8");

  it("requires authentication for the master pokemon collection", () => {
    expect(rules).toMatch(/match \/pokemon\/\{pokemonId\}[\s\S]*?allow read: if isAuthenticated\(\)/);
  });

  it("restricts checklist reads to the owner", () => {
    expect(rules).toMatch(/match \/users\/\{userId\}\/pokemon\/\{pokemonId\}[\s\S]*?allow read: if isOwner\(userId\)/);
  });

  it("does not let a user grant themselves the admin role", () => {
    // The users/{userId} update rule must compare against the stored role.
    expect(rules).toMatch(/request\.resource\.data\.role == resource\.data\.role \|\| isAdmin\(\)/);
  });

  it("has no unguarded write rule on the user checklist subtree", () => {
    // `match /users/{userId}/pokemon/bulk { allow write: if isOwner(userId); }`
    // has no field allow-list, so it is a hole in the field validation above.
    const bulk = rules.match(/match \/users\/\{userId\}\/pokemon\/bulk \{([\s\S]*?)\}/);
    if (bulk) {
      expect(
        bulk[1],
        "the /pokemon/bulk rule allows writes without validating fields"
      ).toMatch(/hasOnlyAllowedFields/);
    }
  });
});
