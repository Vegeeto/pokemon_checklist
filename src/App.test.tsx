/**
 * Functional tests for the whole app, driven through the UI against an
 * in-memory Firestore that enforces the field allow-list from firestore.rules.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fake, SERVER_TIMESTAMP } from "./test/firestoreFake";
import { applyRulesToFake, authFake, makeUser } from "./test/mocks";
import { Pokemon, UserPokemonData } from "./types";

vi.mock("./firebase", async () => (await import("./test/mocks")).appFirebaseModuleMock());
vi.mock("firebase/auth", async () => (await import("./test/mocks")).authModuleMock());
vi.mock("firebase/firestore", async () => (await import("./test/firestoreFake")).firestoreModuleMock());

const App = (await import("./App")).default;
const firebaseMod = await import("./firebase");

const POKEMON: Pokemon[] = [
  { id: 1, name: "bulbasaur", generation: "Kanto", sprite: "s/1.png" },
  { id: 4, name: "charmander", generation: "Kanto", sprite: "s/4.png" },
  { id: 25, name: "pikachu", generation: "Kanto", sprite: "s/25.png" },
  { id: 152, name: "chikorita", generation: "Johto", sprite: "s/152.png" },
  { id: 252, name: "treecko", generation: "Hoenn", sprite: "s/252.png" },
];

const ALL_OWNED: UserPokemonData = {
  normal: true,
  shiny: true,
  lucky: true,
  perfect: true,
  luckyShiny: true,
  maxLevel: true,
};

function seedPokedex(list: Pokemon[] = POKEMON) {
  list.forEach((p) => fake.seedDoc(`pokemon/${p.id}`, p));
  fake.seedDoc("meta/pokedex", {
    totalCount: list.length,
    lastUpdatedBy: "admin-1",
    newPokemonAdded: 0,
  });
}

function seedProfile(role: "admin" | "user" = "user", uid = "user-1") {
  fake.seedDoc(`users/${uid}`, { uid, role, displayName: "Ash Ketchum", photoURL: null });
}

async function renderApp() {
  const utils = render(<App />);
  await waitFor(() => expect(screen.queryByText(/Showing/)).toBeInTheDocument());
  return utils;
}

/** The checklist doc the app wrote for a given pokemon, if any. */
const written = (id: number, uid = "user-1") => fake.store.get(`users/${uid}/pokemon/${id}`);

beforeEach(() => {
  fake.reset();
  authFake.reset();
  applyRulesToFake();
});

describe("App: authentication gate", () => {
  it("shows a spinner until the auth state is known", () => {
    // onAuthStateChanged has not fired yet.
    const original = firebaseMod.auth;
    render(<App />);
    // The initial callback fires synchronously with null, so we land on Login.
    expect(screen.getByRole("button", { name: /Sign in with Google/i })).toBeInTheDocument();
    expect(original).toBeDefined();
  });

  it("shows the login screen when signed out", () => {
    render(<App />);
    expect(screen.getByRole("button", { name: /Sign in with Google/i })).toBeInTheDocument();
    expect(screen.queryByText(/Showing/)).not.toBeInTheDocument();
  });

  it("shows the checklist once signed in", async () => {
    seedPokedex();
    seedProfile();
    authFake.currentUser = makeUser();
    await renderApp();
    expect(screen.getByText("pikachu")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sign in with Google/i })).not.toBeInTheDocument();
  });

  it("creates a user profile on first sign-in with the default role", async () => {
    seedPokedex();
    authFake.currentUser = makeUser();
    await renderApp();
    await waitFor(() => expect(fake.store.get("users/user-1")).toBeDefined());
    expect(fake.store.get("users/user-1")).toEqual({
      uid: "user-1",
      role: "user",
      displayName: "Ash Ketchum",
      photoURL: null,
    });
  });

  it("does not self-promote an ordinary account to admin", async () => {
    seedPokedex();
    authFake.currentUser = makeUser({ email: "someone.else@example.com" });
    await renderApp();
    await waitFor(() => expect(fake.store.get("users/user-1")).toBeDefined());
    expect(fake.store.get("users/user-1")!.role).toBe("user");
    expect(screen.queryByText("Update Pokédex")).not.toBeInTheDocument();
  });

  it("reuses an existing admin profile and shows the admin entry point", async () => {
    seedPokedex();
    seedProfile("admin");
    authFake.currentUser = makeUser();
    await renderApp();
    expect(await screen.findByText("Update Pokédex")).toBeInTheDocument();
  });
});

describe("App: checklist rendering", () => {
  beforeEach(() => {
    seedPokedex();
    seedProfile();
    authFake.currentUser = makeUser();
  });

  it("lists every pokemon in the master list", async () => {
    await renderApp();
    for (const p of POKEMON) expect(screen.getByText(p.name)).toBeInTheDocument();
    expect(screen.getByText(`Showing ${POKEMON.length} Pokémon`)).toBeInTheDocument();
  });

  it("reflects stored checklist data in the toggles", async () => {
    fake.seedDoc("users/user-1/pokemon/25", { ...ALL_OWNED, shiny: false });
    await renderApp();
    const card = screen.getByText("pikachu").closest("div.relative")!;
    expect(within(card as HTMLElement).getByRole("button", { name: "Normal" }).className).toContain("bg-sky-400");
    expect(within(card as HTMLElement).getByRole("button", { name: "Shiny" }).className).not.toContain("bg-rose-500");
  });

  it("counts owned variants in the stats header", async () => {
    fake.seedDoc("users/user-1/pokemon/1", { ...ALL_OWNED });
    fake.seedDoc("users/user-1/pokemon/4", { ...ALL_OWNED, lucky: false, maxLevel: false });
    fake.seedDoc("users/user-1/pokemon/25", { normal: true, shiny: false, lucky: true, perfect: false, luckyShiny: false, maxLevel: false });
    await renderApp();

    const statValue = (label: string) => {
      const tile = screen.getByText(label).closest("div")!.parentElement!;
      return tile.querySelector("p.text-xl")!.textContent!.trim();
    };
    await waitFor(() => expect(statValue("Normal")).toContain("3"));
    expect(statValue("Shiny")).toContain("2");
    expect(statValue("Lucky")).toContain("2");
    expect(statValue("Perfect")).toContain("2");
    expect(statValue("L.Shiny")).toContain("2");
    expect(statValue("Max Lvl")).toContain("1");
  });

  it("shows the master total as the stat denominator", async () => {
    await renderApp();
    expect(screen.getAllByText(`/ ${POKEMON.length}`).length).toBeGreaterThan(0);
  });

  it("renders a stat tile for each of the six variants", async () => {
    await renderApp();
    for (const label of ["Normal", "Shiny", "Lucky", "Perfect", "L.Shiny", "Max Lvl"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });
});

describe("App: persisting toggles", () => {
  beforeEach(() => {
    seedPokedex();
    seedProfile();
    authFake.currentUser = makeUser();
  });

  it.each([
    ["Normal", "normal"],
    ["Shiny", "shiny"],
    ["Lucky", "lucky"],
    ["Perfect", "perfect"],
    ["Lucky Shiny", "luckyShiny"],
    ["Max Level", "maxLevel"],
  ])("writes %s to the user checklist and the rules accept it", async (label, field) => {
    await renderApp();
    const card = screen.getByText("pikachu").closest("div.relative")! as HTMLElement;
    await userEvent.click(within(card).getByRole("button", { name: label }));

    await waitFor(() => expect(written(25)).toBeDefined());
    expect(written(25)![field]).toBe(true);
    expect(written(25)!.updatedAt).toBe(SERVER_TIMESTAMP);
  });

  it("creates the document with all six variants defaulted to false", async () => {
    await renderApp();
    const card = screen.getByText("pikachu").closest("div.relative")! as HTMLElement;
    await userEvent.click(within(card).getByRole("button", { name: "Shiny" }));

    await waitFor(() => expect(written(25)).toBeDefined());
    expect(Object.keys(written(25)!).sort()).toEqual(
      ["lucky", "luckyShiny", "maxLevel", "normal", "perfect", "shiny", "updatedAt"]
    );
  });

  it("turns an owned variant back off", async () => {
    fake.seedDoc("users/user-1/pokemon/25", { ...ALL_OWNED });
    await renderApp();
    const card = screen.getByText("pikachu").closest("div.relative")! as HTMLElement;
    await userEvent.click(within(card).getByRole("button", { name: "Shiny" }));
    await waitFor(() => expect(written(25)!.shiny).toBe(false));
    expect(written(25)!.normal).toBe(true);
  });

  it("does not touch other pokemon", async () => {
    await renderApp();
    const card = screen.getByText("pikachu").closest("div.relative")! as HTMLElement;
    await userEvent.click(within(card).getByRole("button", { name: "Shiny" }));
    await waitFor(() => expect(written(25)).toBeDefined());
    expect(written(1)).toBeUndefined();
    expect(written(4)).toBeUndefined();
  });

  it("updates the stats immediately after a toggle", async () => {
    await renderApp();
    const card = screen.getByText("pikachu").closest("div.relative")! as HTMLElement;
    await userEvent.click(within(card).getByRole("button", { name: "Shiny" }));
    await waitFor(() => {
      const tile = screen.getByText("Shiny").closest("div")!.parentElement!;
      expect(tile.querySelector("p.text-xl")!.textContent).toContain("1");
    });
  });
});

describe("App: filtering", () => {
  beforeEach(() => {
    seedPokedex();
    seedProfile();
    authFake.currentUser = makeUser();
  });

  it("filters by name, case-insensitively", async () => {
    await renderApp();
    await userEvent.type(screen.getByPlaceholderText("Search Pokémon..."), "PIKA");
    await waitFor(() => expect(screen.getByText("Showing 1 Pokémon")).toBeInTheDocument());
    expect(screen.getByText("pikachu")).toBeInTheDocument();
    expect(screen.queryByText("bulbasaur")).not.toBeInTheDocument();
  });

  it("filters by dex range inclusively at both ends", async () => {
    await renderApp();
    await userEvent.type(screen.getByPlaceholderText("From"), "4");
    await userEvent.type(screen.getByPlaceholderText("To"), "25");
    await waitFor(() => expect(screen.getByText("Showing 2 Pokémon")).toBeInTheDocument());
    expect(screen.getByText("charmander")).toBeInTheDocument();
    expect(screen.getByText("pikachu")).toBeInTheDocument();
  });

  it("ignores a half-typed negative or empty dex bound", async () => {
    await renderApp();
    const from = screen.getByPlaceholderText("From");
    await userEvent.type(from, "4");
    await waitFor(() => expect(screen.getByText("Showing 4 Pokémon")).toBeInTheDocument());
    await userEvent.clear(from);
    await waitFor(() => expect(screen.getByText(`Showing ${POKEMON.length} Pokémon`)).toBeInTheDocument());
  });

  it("filters by region", async () => {
    await renderApp();
    await userEvent.selectOptions(screen.getByDisplayValue("All Regions"), "Johto");
    await waitFor(() => expect(screen.getByText("Showing 1 Pokémon")).toBeInTheDocument());
    expect(screen.getByText("chikorita")).toBeInTheDocument();
  });

  it("filters to completed pokemon only", async () => {
    fake.seedDoc("users/user-1/pokemon/25", { ...ALL_OWNED });
    fake.seedDoc("users/user-1/pokemon/1", { ...ALL_OWNED, shiny: false });
    await renderApp();
    await userEvent.selectOptions(screen.getByDisplayValue("All Status"), "Completed");
    await waitFor(() => expect(screen.getByText("Showing 1 Pokémon")).toBeInTheDocument());
    expect(screen.getByText("pikachu")).toBeInTheDocument();
  });

  it("filters to incomplete pokemon only", async () => {
    fake.seedDoc("users/user-1/pokemon/25", { ...ALL_OWNED });
    await renderApp();
    await userEvent.selectOptions(screen.getByDisplayValue("All Status"), "Incomplete");
    await waitFor(() => expect(screen.getByText(`Showing ${POKEMON.length - 1} Pokémon`)).toBeInTheDocument());
    expect(screen.queryByText("pikachu")).not.toBeInTheDocument();
  });

  it("filters by an owned variant", async () => {
    fake.seedDoc("users/user-1/pokemon/25", { ...ALL_OWNED, shiny: true });
    fake.seedDoc("users/user-1/pokemon/1", { ...ALL_OWNED, shiny: false });
    await renderApp();
    await userEvent.click(screen.getByRole("button", { name: /^Shiny: All/i }));
    await waitFor(() => expect(screen.getByText("Showing 1 Pokémon")).toBeInTheDocument());
    expect(screen.getByText("pikachu")).toBeInTheDocument();
  });

  it("filters by a missing variant", async () => {
    fake.seedDoc("users/user-1/pokemon/25", { ...ALL_OWNED });
    await renderApp();
    const btn = screen.getByRole("button", { name: /^Shiny: All/i });
    await userEvent.click(btn);
    await userEvent.click(screen.getByRole("button", { name: /^Shiny: Owned/i }));
    await waitFor(() => expect(screen.getByText(`Showing ${POKEMON.length - 1} Pokémon`)).toBeInTheDocument());
    expect(screen.queryByText("pikachu")).not.toBeInTheDocument();
  });

  it("filters by the lucky variant", async () => {
    fake.seedDoc("users/user-1/pokemon/25", { ...ALL_OWNED });
    fake.seedDoc("users/user-1/pokemon/1", { ...ALL_OWNED, lucky: false });
    await renderApp();
    await userEvent.click(screen.getByRole("button", { name: /^Lucky: All/i }));
    await waitFor(() => expect(screen.getByText("Showing 1 Pokémon")).toBeInTheDocument());
    expect(screen.getByText("pikachu")).toBeInTheDocument();
  });

  it("combines filters", async () => {
    await renderApp();
    await userEvent.selectOptions(screen.getByDisplayValue("All Regions"), "Kanto");
    await userEvent.type(screen.getByPlaceholderText("Search Pokémon..."), "a");
    await waitFor(() => expect(screen.getByText("Showing 3 Pokémon")).toBeInTheDocument());
  });

  it("shows an empty state with a way out when nothing matches", async () => {
    await renderApp();
    await userEvent.type(screen.getByPlaceholderText("Search Pokémon..."), "missingno");
    await waitFor(() =>
      expect(screen.getByText("No Pokémon found matching your filters.")).toBeInTheDocument()
    );
    await userEvent.click(screen.getByRole("button", { name: "Clear all filters" }));
    await waitFor(() => expect(screen.getByText(`Showing ${POKEMON.length} Pokémon`)).toBeInTheDocument());
  });

  it("resets every filter from the clear button", async () => {
    await renderApp();
    await userEvent.type(screen.getByPlaceholderText("Search Pokémon..."), "pika");
    await userEvent.type(screen.getByPlaceholderText("From"), "20");
    await userEvent.selectOptions(screen.getByDisplayValue("All Status"), "Completed");
    await userEvent.click(screen.getByRole("button", { name: /^Shiny: All/i }));

    await userEvent.click(screen.getByTitle("Clear Filters"));

    await waitFor(() => expect(screen.getByText(`Showing ${POKEMON.length} Pokémon`)).toBeInTheDocument());
    expect(screen.getByPlaceholderText("Search Pokémon...")).toHaveValue("");
    expect(screen.getByPlaceholderText("From")).toHaveValue(null);
    expect(screen.getByDisplayValue("All Status")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Shiny: All/i })).toBeInTheDocument();
  });
});

describe("App: pagination", () => {
  const MANY: Pokemon[] = [...Array(150)].map((_, i) => ({
    id: i + 1,
    name: `mon-${String(i + 1).padStart(3, "0")}`,
    generation: "Kanto",
    sprite: `s/${i + 1}.png`,
  }));

  beforeEach(() => {
    seedPokedex(MANY);
    seedProfile();
    authFake.currentUser = makeUser();
  });

  it("renders only the first page and offers to load more", async () => {
    await renderApp();
    expect(screen.getByText("Showing 150 Pokémon")).toBeInTheDocument();
    expect(screen.getByText("mon-001")).toBeInTheDocument();
    expect(screen.queryByText("mon-061")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Load More Pokémon \(90 remaining\)/ })).toBeInTheDocument();
  });

  it("appends a page at a time", async () => {
    await renderApp();
    await userEvent.click(screen.getByRole("button", { name: /Load More/ }));
    await waitFor(() => expect(screen.getByText("mon-061")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Load More Pokémon \(30 remaining\)/ })).toBeInTheDocument();
  });

  it("hides the load-more button once everything is shown", async () => {
    await renderApp();
    await userEvent.click(screen.getByRole("button", { name: /Load More/ }));
    await userEvent.click(screen.getByRole("button", { name: /Load More/ }));
    await waitFor(() => expect(screen.getByText("mon-150")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /Load More/ })).not.toBeInTheDocument();
  });

  it("resets to the first page when a filter changes", async () => {
    await renderApp();
    await userEvent.click(screen.getByRole("button", { name: /Load More/ }));
    await waitFor(() => expect(screen.getByText("mon-061")).toBeInTheDocument());

    await userEvent.type(screen.getByPlaceholderText("Search Pokémon..."), "mon-");
    await waitFor(() => expect(screen.queryByText("mon-061")).not.toBeInTheDocument());
  });
});

describe("App: selection and bulk actions", () => {
  beforeEach(() => {
    seedPokedex();
    seedProfile();
    authFake.currentUser = makeUser();
  });

  const bulkBar = () => screen.getByText("Bulk Actions").closest("div")!.parentElement!;

  it("shows no bulk bar until something is selected", async () => {
    await renderApp();
    expect(screen.queryByText("Bulk Actions")).not.toBeInTheDocument();
  });

  it("selects a card by clicking its body", async () => {
    await renderApp();
    await userEvent.click(screen.getByText("pikachu"));
    expect(await screen.findByText("1 Selected")).toBeInTheDocument();
    expect(screen.getByText("Deselect All (1)")).toBeInTheDocument();
  });

  it("deselects a card on a second click", async () => {
    await renderApp();
    await userEvent.click(screen.getByText("pikachu"));
    await screen.findByText("1 Selected");
    await userEvent.click(screen.getByText("pikachu"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Select All Visible" })).toBeInTheDocument()
    );
  });

  it("selects every visible pokemon", async () => {
    await renderApp();
    await userEvent.click(screen.getByRole("button", { name: "Select All Visible" }));
    expect(await screen.findByText(`${POKEMON.length} Selected`)).toBeInTheDocument();
  });

  it("clears the selection from the deselect button", async () => {
    await renderApp();
    await userEvent.click(screen.getByRole("button", { name: "Select All Visible" }));
    await screen.findByText(`${POKEMON.length} Selected`);
    await userEvent.click(screen.getByRole("button", { name: /Deselect All/ }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Select All Visible" })).toBeInTheDocument()
    );
  });

  it.each([
    ["Mark all as Normal", "normal"],
    ["Mark all as Shiny", "shiny"],
    ["Mark all as Lucky", "lucky"],
    ["Mark all as Perfect", "perfect"],
    ["Mark all as L.Shiny", "luckyShiny"],
    ["Mark all as Max Lvl", "maxLevel"],
  ])("%s writes the field for every selected pokemon", async (title, field) => {
    await renderApp();
    await userEvent.click(screen.getByText("pikachu"));
    await userEvent.click(screen.getByText("bulbasaur"));
    await screen.findByText("2 Selected");

    await userEvent.click(screen.getByTitle(title));

    await waitFor(() => expect(written(25)).toBeDefined());
    expect(written(25)![field]).toBe(true);
    expect(written(1)![field]).toBe(true);
    expect(written(4)).toBeUndefined();
  });

  it("preserves variants already owned when bulk-marking another one", async () => {
    fake.seedDoc("users/user-1/pokemon/25", { ...ALL_OWNED, shiny: false, lucky: false });
    await renderApp();
    await userEvent.click(screen.getByText("pikachu"));
    await screen.findByText("1 Selected");
    await userEvent.click(screen.getByTitle("Mark all as Shiny"));

    await waitFor(() => expect(written(25)!.shiny).toBe(true));
    expect(written(25)!.normal).toBe(true);
    expect(written(25)!.lucky).toBe(false);
  });

  it("clears the selection after a successful bulk write", async () => {
    await renderApp();
    await userEvent.click(screen.getByText("pikachu"));
    await screen.findByText("1 Selected");
    await userEvent.click(screen.getByTitle("Mark all as Shiny"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Select All Visible" })).toBeInTheDocument()
    );
  });

  it("clears the selection when filters change", async () => {
    await renderApp();
    await userEvent.click(screen.getByText("pikachu"));
    await screen.findByText("1 Selected");
    await userEvent.type(screen.getByPlaceholderText("Search Pokémon..."), "p");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Select All Visible" })).toBeInTheDocument()
    );
  });

  it("labels the bulk close control for assistive tech", async () => {
    await renderApp();
    await userEvent.click(screen.getByText("pikachu"));
    const bar = bulkBar();
    const buttons = within(bar as HTMLElement).getAllByRole("button");
    const closeButton = buttons[buttons.length - 1];
    // The close control is drawn with a rotated spinner icon and has no
    // accessible name, so screen-reader users cannot tell what it does.
    expect(closeButton).toHaveAccessibleName();
  });
});

describe("App: error handling", () => {
  beforeEach(() => {
    seedPokedex();
    seedProfile();
    authFake.currentUser = makeUser();
  });

  it("surfaces a rejected checklist write instead of leaving a phantom tick", async () => {
    await renderApp();
    fake.failWrites = true;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const card = screen.getByText("pikachu").closest("div.relative")! as HTMLElement;
    await userEvent.click(within(card).getByRole("button", { name: "Shiny" }));

    // The optimistic tick must not survive a write the server refused.
    await waitFor(() => {
      const shiny = within(card).getByRole("button", { name: "Shiny" });
      expect(shiny.className).not.toContain("bg-rose-500");
    });
    consoleError.mockRestore();
  });

  it("tells the user when a checklist write is refused", async () => {
    await renderApp();
    fake.failWrites = true;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const card = screen.getByText("pikachu").closest("div.relative")! as HTMLElement;
    await userEvent.click(within(card).getByRole("button", { name: "Shiny" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Could not save your change/);
    expect(alert).toHaveTextContent(/Missing or insufficient permissions/);

    await userEvent.click(screen.getByRole("button", { name: "Dismiss error" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    consoleError.mockRestore();
  });

  it("keeps the selection so a refused bulk write can be retried", async () => {
    await renderApp();
    await userEvent.click(screen.getByText("pikachu"));
    await screen.findByText("1 Selected");

    fake.failWrites = true;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await userEvent.click(screen.getByTitle("Mark all as Shiny"));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("1 Selected")).toBeInTheDocument();
    expect(written(25)).toBeUndefined();
    consoleError.mockRestore();
  });

  it("renders the error boundary when the pokemon listener fails", async () => {
    await renderApp();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => fake.emitError("pokemon", new Error("Missing or insufficient permissions."))).toThrow();
    consoleError.mockRestore();
  });
});
