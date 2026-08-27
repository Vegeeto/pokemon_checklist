import { describe, expect, it } from "vitest";
import { GENERATIONS, Generation, getGenerationFromId } from "./types";

describe("getGenerationFromId", () => {
  const boundaries: [number, Generation][] = [
    [1, "Kanto"],
    [151, "Kanto"],
    [152, "Johto"],
    [251, "Johto"],
    [252, "Hoenn"],
    [386, "Hoenn"],
    [387, "Sinnoh"],
    [493, "Sinnoh"],
    [494, "Unova"],
    [649, "Unova"],
    [650, "Kalos"],
    [721, "Kalos"],
    [722, "Alola"],
    [809, "Alola"],
    [810, "Galar"],
    [905, "Galar"],
    [906, "Paldea"],
    [1025, "Paldea"],
    [1026, "Future Generations"],
    [2000, "Future Generations"],
  ];

  it.each(boundaries)("maps #%i to %s", (id, expected) => {
    expect(getGenerationFromId(id)).toBe(expected);
  });

  it("returns a generation for every id in the real Pokedex range", () => {
    for (let id = 1; id <= 1025; id++) {
      expect(GENERATIONS).toContain(getGenerationFromId(id));
    }
  });

  it("never returns an empty or undefined generation for non-positive ids", () => {
    // Guard against a future refactor that drops the leading branch.
    expect(getGenerationFromId(0)).toBeTruthy();
    expect(getGenerationFromId(-1)).toBeTruthy();
  });
});

describe("GENERATIONS", () => {
  it("has no duplicates", () => {
    expect(new Set(GENERATIONS).size).toBe(GENERATIONS.length);
  });

  it("is ordered to match the ascending Pokedex ranges", () => {
    const firstIdOfEachGen = [1, 152, 252, 387, 494, 650, 722, 810, 906, 1026];
    expect(firstIdOfEachGen.map(getGenerationFromId)).toEqual(GENERATIONS);
  });

  it("covers every generation getGenerationFromId can produce, so the filter can select it", () => {
    // Pokemon above #1025 are labelled "Future Generations" by
    // getGenerationFromId, but that value is missing from GENERATIONS, which is
    // what FilterBar renders its region dropdown from. Such Pokemon are then
    // unreachable via the region filter.
    const produced = new Set([...Array(1200)].map((_, i) => getGenerationFromId(i + 1)));
    expect([...produced].sort()).toEqual([...GENERATIONS].sort());
  });
});
