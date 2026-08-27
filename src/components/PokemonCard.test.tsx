import type * as React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Pokemon, UserPokemonData } from "../types";
import { PokemonCard } from "./PokemonCard";

const pikachu: Pokemon = {
  id: 25,
  name: "pikachu",
  generation: "Kanto",
  sprite: "https://example.test/25.png",
};

const empty: UserPokemonData = {
  normal: false,
  shiny: false,
  lucky: false,
  perfect: false,
  luckyShiny: false,
  maxLevel: false,
};

const complete: UserPokemonData = {
  normal: true,
  shiny: true,
  lucky: true,
  perfect: true,
  luckyShiny: true,
  maxLevel: true,
};

function setup(props: Partial<React.ComponentProps<typeof PokemonCard>> = {}) {
  const onToggle = vi.fn();
  const onSelect = vi.fn();
  const utils = render(
    <PokemonCard
      pokemon={pikachu}
      userData={empty}
      onToggle={onToggle}
      showImages
      darkMode
      isSelected={false}
      onSelect={onSelect}
      {...props}
    />
  );
  return { onToggle, onSelect, ...utils };
}

describe("PokemonCard", () => {
  it("renders the name, zero-padded dex number and generation", () => {
    setup();
    expect(screen.getByText("pikachu")).toBeInTheDocument();
    expect(screen.getByText("#025")).toBeInTheDocument();
    expect(screen.getByText("Kanto")).toBeInTheDocument();
  });

  it("renders the sprite with the name as alt text when images are on", () => {
    setup();
    const img = screen.getByAltText("pikachu");
    expect(img).toHaveAttribute("src", pikachu.sprite);
    expect(img).toHaveAttribute("referrerPolicy", "no-referrer");
  });

  it("still shows the dex number but no sprite when images are off", () => {
    setup({ showImages: false });
    expect(screen.getByText("#025")).toBeInTheDocument();
    expect(screen.queryByAltText("pikachu")).not.toBeInTheDocument();
  });

  it("exposes one labelled toggle per variant", () => {
    setup();
    for (const label of ["Normal", "Shiny", "Lucky", "Perfect", "Lucky Shiny", "Max Level"]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
  });

  it.each([
    ["Normal", "normal"],
    ["Shiny", "shiny"],
    ["Lucky", "lucky"],
    ["Perfect", "perfect"],
    ["Lucky Shiny", "luckyShiny"],
    ["Max Level", "maxLevel"],
  ])("clicking %s toggles the %s field", async (label, field) => {
    const { onToggle } = setup();
    await userEvent.click(screen.getByRole("button", { name: label }));
    expect(onToggle).toHaveBeenCalledExactlyOnceWith(field);
  });

  it("does not trigger card selection when a variant toggle is clicked", async () => {
    const { onSelect, onToggle } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Shiny" }));
    expect(onToggle).toHaveBeenCalledWith("shiny");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("selects the card when the body is clicked", async () => {
    const { onSelect } = setup();
    await userEvent.click(screen.getByText("pikachu"));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it("treats a missing userData document as nothing owned", () => {
    setup({ userData: undefined });
    // Six variant toggles plus nothing marked complete.
    expect(screen.getAllByRole("button")).toHaveLength(6);
  });

  const cardClasses = (container: HTMLElement) => (container.firstChild as HTMLElement).className;

  it("marks the card complete only when all six variants are owned", () => {
    const { container, rerender } = setup({ userData: complete });
    expect(cardClasses(container)).toContain("ring-1");

    rerender(
      <PokemonCard
        pokemon={pikachu}
        userData={{ ...complete, maxLevel: false }}
        onToggle={vi.fn()}
        showImages
        darkMode
        isSelected={false}
        onSelect={vi.fn()}
      />
    );
    expect(cardClasses(container)).not.toContain("ring-1");
  });

  it("shows the selection ring when selected", () => {
    const { container } = setup({ isSelected: true });
    expect(cardClasses(container)).toContain("ring-2");
  });

  it("renders light-mode classes when darkMode is false", () => {
    setup({ darkMode: false });
    expect(screen.getByText("pikachu").className).toContain("text-slate-900");
  });
});
