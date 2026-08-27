import type * as React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { GENERATIONS, UserPokemonData } from "../types";
import { FilterBar } from "./FilterBar";

type VariantFilters = Record<keyof Omit<UserPokemonData, "updatedAt">, "all" | "owned" | "missing">;

const allVariants: VariantFilters = {
  normal: "all",
  shiny: "all",
  lucky: "all",
  perfect: "all",
  luckyShiny: "all",
  maxLevel: "all",
};

function setup(overrides: Partial<React.ComponentProps<typeof FilterBar>> = {}) {
  const props = {
    search: "",
    setSearch: vi.fn(),
    fromId: "",
    setFromId: vi.fn(),
    toId: "",
    setToId: vi.fn(),
    generation: "All" as const,
    setGeneration: vi.fn(),
    status: "All" as const,
    setStatus: vi.fn(),
    variantFilters: allVariants,
    setVariantFilters: vi.fn(),
    onClear: vi.fn(),
    darkMode: true,
    ...overrides,
  };
  const utils = render(<FilterBar {...(props as React.ComponentProps<typeof FilterBar>)} />);
  return { props, ...utils };
}

describe("FilterBar", () => {
  it("reports every keystroke in the search box", async () => {
    const { props } = setup();
    await userEvent.type(screen.getByPlaceholderText("Search Pokémon..."), "pika");
    expect(props.setSearch).toHaveBeenCalledTimes(4);
    expect(props.setSearch).toHaveBeenLastCalledWith("a");
  });

  it("reports dex range changes", async () => {
    const { props } = setup();
    await userEvent.type(screen.getByPlaceholderText("From"), "1");
    await userEvent.type(screen.getByPlaceholderText("To"), "9");
    expect(props.setFromId).toHaveBeenLastCalledWith("1");
    expect(props.setToId).toHaveBeenLastCalledWith("9");
  });

  it("offers every generation in the region dropdown", () => {
    setup();
    const select = screen.getByDisplayValue("All Regions");
    const options = [...select.querySelectorAll("option")].map((o) => o.value);
    expect(options).toEqual(["All", ...GENERATIONS]);
  });

  it("reports region selection", async () => {
    const { props } = setup();
    await userEvent.selectOptions(screen.getByDisplayValue("All Regions"), "Johto");
    expect(props.setGeneration).toHaveBeenCalledWith("Johto");
  });

  it("reports status selection", async () => {
    const { props } = setup();
    await userEvent.selectOptions(screen.getByDisplayValue("All Status"), "Completed");
    expect(props.setStatus).toHaveBeenCalledWith("Completed");
  });

  it("renders one button per variant, showing its current tri-state", () => {
    setup({
      variantFilters: { ...allVariants, shiny: "owned", lucky: "missing" },
    });
    expect(screen.getByRole("button", { name: /Normal: All/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Shiny: Owned/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Lucky: Missing/i })).toBeInTheDocument();
  });

  it.each([
    ["all", "owned"],
    ["owned", "missing"],
    ["missing", "all"],
  ] as const)("cycles a variant filter from %s to %s", async (from, to) => {
    const { props } = setup({ variantFilters: { ...allVariants, shiny: from } });
    await userEvent.click(screen.getByRole("button", { name: /^Shiny:/i }));
    const updater = (props.setVariantFilters as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(updater({ ...allVariants, shiny: from })).toMatchObject({ shiny: to });
  });

  it("shows every variant filter as All when nothing is filtered", () => {
    // A variant whose key is absent from variantFilters falls through to the
    // "Missing" branch, telling the user a filter is active when none is.
    setup();
    const labels = ["Normal", "Shiny", "Lucky", "Perfect", "L.Shiny", "Max Lvl"];
    const rendered = screen
      .getAllByRole("button")
      .map((b) => b.textContent?.trim())
      .filter((t): t is string => !!t && t.includes(":"));
    expect(rendered).toEqual(labels.map((l) => `${l}: All`));
  });

  it("clears filters from the desktop clear button", async () => {
    const { props } = setup();
    await userEvent.click(screen.getByTitle("Clear Filters"));
    expect(props.onClear).toHaveBeenCalledOnce();
  });

  it("clears filters from the mobile clear button", async () => {
    const { props } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Clear All Filters" }));
    expect(props.onClear).toHaveBeenCalledOnce();
  });

  /** The two sections that collapse on mobile are the only ones marked sm:flex. */
  const collapsibles = (container: HTMLElement) =>
    [...container.querySelectorAll("div")].filter((d) => /(^|\s)sm:flex(\s|$)/.test(d.className));

  it("keeps advanced filters collapsed until the mobile toggle is pressed", async () => {
    const { container } = setup();
    const sections = collapsibles(container);
    expect(sections).toHaveLength(2);
    expect(sections.every((s) => s.className.includes("hidden"))).toBe(true);

    // The mobile-only icon button with no text label is the expand toggle.
    const filterToggle = [...container.querySelectorAll("button")].find(
      (b) => b.className.includes("sm:hidden") && !b.textContent?.trim()
    )!;
    await userEvent.click(filterToggle);

    const expanded = collapsibles(container);
    expect(expanded.every((s) => s.className.includes("hidden"))).toBe(false);
  });
});
