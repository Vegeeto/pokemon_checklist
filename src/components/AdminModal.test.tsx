import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fake } from "../test/firestoreFake";
import { applyRulesToFake, authFake, makeUser } from "../test/mocks";

vi.mock("../firebase", async () => (await import("../test/mocks")).appFirebaseModuleMock());
vi.mock("firebase/firestore", async () => (await import("../test/firestoreFake")).firestoreModuleMock());

const { AdminModal } = await import("./AdminModal");

/** A PokeAPI-shaped index response. */
function pokeApiIndex(ids: number[]) {
  return {
    count: ids.length,
    results: ids.map((id) => ({ name: `mon-${id}`, url: `https://pokeapi.co/api/v2/pokemon/${id}/` })),
  };
}

function mockFetch(ids: number[], detailOverrides: Record<number, unknown> = {}) {
  return vi.fn(async (url: string) => {
    if (url.includes("?limit=")) {
      return { ok: true, json: async () => pokeApiIndex(ids) } as Response;
    }
    const id = Number(url.split("/").filter(Boolean).pop());
    return {
      ok: true,
      json: async () => detailOverrides[id] ?? { id, name: `mon-${id}` },
    } as Response;
  });
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  fake.reset();
  authFake.reset();
  applyRulesToFake();
  authFake.currentUser = makeUser({ uid: "admin-1", email: "admin@example.com" });
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  consoleError.mockRestore();
  vi.unstubAllGlobals();
});

describe("AdminModal", () => {
  it("renders nothing when closed", () => {
    const { container } = render(<AdminModal isOpen={false} onClose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the current pokedex totals when open", () => {
    fake.seedDoc("meta/pokedex", { totalCount: 1025, lastUpdatedBy: "admin-1", newPokemonAdded: 0 });
    render(<AdminModal isOpen onClose={vi.fn()} />);
    expect(screen.getByText("Pokédex Admin")).toBeInTheDocument();
    expect(screen.getByText("1025")).toBeInTheDocument();
  });

  it("shows Never when the pokedex has never been synced", () => {
    render(<AdminModal isOpen onClose={vi.fn()} />);
    expect(screen.getByText("Never")).toBeInTheDocument();
  });

  it("closes via the header button", async () => {
    const onClose = vi.fn();
    render(<AdminModal isOpen onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("adds only pokemon that are not already stored", async () => {
    fake.seedDoc("pokemon/1", { id: 1, name: "bulbasaur", generation: "Kanto", sprite: "s/1.png" });
    fake.seedDoc("meta/pokedex", { totalCount: 1, lastUpdatedBy: "x", newPokemonAdded: 0 });
    vi.stubGlobal("fetch", mockFetch([1, 2, 3]));

    render(<AdminModal isOpen onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Sync Pokédex Now/i }));

    await waitFor(() => expect(screen.getByText(/Sync complete! Added 2 new Pokémon/)).toBeInTheDocument());
    expect(fake.store.get("pokemon/2")).toMatchObject({ id: 2, name: "mon-2", generation: "Kanto" });
    expect(fake.store.get("pokemon/3")).toMatchObject({ id: 3 });
    // The pre-existing entry must not be overwritten.
    expect(fake.store.get("pokemon/1")!.name).toBe("bulbasaur");
  });

  it("derives the generation and sprite URL for each new pokemon", async () => {
    vi.stubGlobal("fetch", mockFetch([152]));
    render(<AdminModal isOpen onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Sync Pokédex Now/i }));

    await waitFor(() => expect(fake.store.get("pokemon/152")).toBeDefined());
    expect(fake.store.get("pokemon/152")).toMatchObject({
      id: 152,
      generation: "Johto",
      sprite: "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/152.png",
    });
  });

  it("updates the pokedex meta total and attribution", async () => {
    fake.seedDoc("meta/pokedex", { totalCount: 5, lastUpdatedBy: "x", newPokemonAdded: 0 });
    vi.stubGlobal("fetch", mockFetch([1, 2]));
    render(<AdminModal isOpen onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Sync Pokédex Now/i }));

    await waitFor(() => expect(screen.getByText(/Sync complete/)).toBeInTheDocument());
    expect(fake.store.get("meta/pokedex")).toMatchObject({
      totalCount: 7,
      newPokemonAdded: 2,
      lastUpdatedBy: "admin-1",
    });
  });

  it("records the sync in the history log", async () => {
    vi.stubGlobal("fetch", mockFetch([1]));
    render(<AdminModal isOpen onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Sync Pokédex Now/i }));

    await waitFor(() => expect(screen.getByText(/Sync complete/)).toBeInTheDocument());
    const history = [...fake.store.entries()].filter(([p]) => p.startsWith("meta/pokedex/syncHistory/"));
    expect(history).toHaveLength(1);
    expect(history[0][1]).toMatchObject({ userId: "admin-1", newCount: 1, totalCount: 1 });
  });

  it("reports a failure from PokeAPI without leaving the spinner up", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("network down");
    }));
    render(<AdminModal isOpen onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Sync Pokédex Now/i }));

    await waitFor(() =>
      expect(screen.getByText("Failed to sync with PokéAPI. Please try again.")).toBeInTheDocument()
    );
    expect(screen.getByRole("button", { name: /Sync Pokédex Now/i })).toBeInTheDocument();
  });

  it("does not report a bogus percentage before the total is known", async () => {
    let releaseIndex: (v: unknown) => void = () => {};
    const indexPromise = new Promise((res) => {
      releaseIndex = res;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("?limit=")) {
          await indexPromise;
          return { ok: true, json: async () => pokeApiIndex([1]) } as Response;
        }
        return { ok: true, json: async () => ({ id: 1, name: "bulbasaur" }) } as Response;
      })
    );

    render(<AdminModal isOpen onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Sync Pokédex Now/i }));

    // While progress.total is still 0 the component computes 0/0.
    await waitFor(() => expect(screen.getByText(/Syncing with PokéAPI/)).toBeInTheDocument());
    expect(screen.queryByText("NaN%")).not.toBeInTheDocument();

    releaseIndex(null);
    await waitFor(() => expect(screen.getByText(/Sync complete/)).toBeInTheDocument());
  });

  it("skips entries whose URL carries no numeric id", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("?limit=")) {
          return {
            ok: true,
            json: async () => ({ results: [{ name: "weird", url: "https://pokeapi.co/api/v2/pokemon/abc/" }] }),
          } as Response;
        }
        return { ok: true, json: async () => ({}) } as Response;
      })
    );
    render(<AdminModal isOpen onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Sync Pokédex Now/i }));

    await waitFor(() => expect(screen.getByText(/Sync complete! Added 0 new Pokémon/)).toBeInTheDocument());
    expect([...fake.store.keys()].filter((k) => k.startsWith("pokemon/"))).toHaveLength(0);
  });

  it("ignores a second click while a sync is running", async () => {
    const fetchMock = mockFetch([1, 2]);
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminModal isOpen onClose={vi.fn()} />);
    const button = screen.getByRole("button", { name: /Sync Pokédex Now/i });
    await userEvent.click(button);
    await waitFor(() => expect(screen.getByText(/Sync complete/)).toBeInTheDocument());

    const indexCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes("?limit="));
    expect(indexCalls).toHaveLength(1);
  });

  it("does not double-count the total when the same sync is run twice", async () => {
    vi.stubGlobal("fetch", mockFetch([1, 2]));
    render(<AdminModal isOpen onClose={vi.fn()} />);
    const button = () => screen.getByRole("button", { name: /Sync Pokédex Now/i });

    await userEvent.click(button());
    await waitFor(() => expect(screen.getByText(/Added 2 new/)).toBeInTheDocument());
    expect(fake.store.get("meta/pokedex")!.totalCount).toBe(2);

    await userEvent.click(button());
    await waitFor(() => expect(screen.getByText(/Added 0 new/)).toBeInTheDocument());
    // Nothing new was added, so the total must stay put.
    expect(fake.store.get("meta/pokedex")!.totalCount).toBe(2);
  });
});
