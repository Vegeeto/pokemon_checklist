import type * as React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authFake, appFirebaseModuleMock } from "../test/mocks";
import { UserProfile } from "../types";

vi.mock("../firebase", async () => (await import("../test/mocks")).appFirebaseModuleMock());

const { Navbar } = await import("./Navbar");

const userProfile: UserProfile = {
  uid: "user-1",
  role: "user",
  displayName: "Ash Ketchum",
  photoURL: "https://example.test/ash.png",
};

function setup(overrides: Partial<React.ComponentProps<typeof Navbar>> = {}) {
  const props = {
    userProfile,
    onOpenAdmin: vi.fn(),
    darkMode: true,
    setDarkMode: vi.fn(),
    showImages: true,
    setShowImages: vi.fn(),
    ...overrides,
  };
  const utils = render(<Navbar {...props} />);
  return { props, ...utils };
}

beforeEach(() => authFake.reset());

describe("Navbar", () => {
  it("renders the app title", () => {
    setup();
    expect(screen.getByRole("heading", { name: "Pokémon GO" })).toBeInTheDocument();
    expect(screen.getByText("Checklist")).toBeInTheDocument();
  });

  it("shows the signed-in user name and role", () => {
    setup();
    expect(screen.getByText("Ash Ketchum")).toBeInTheDocument();
    expect(screen.getByText("user")).toBeInTheDocument();
  });

  it("uses the profile photo when present", () => {
    setup();
    expect(screen.getByAltText("Ash Ketchum")).toHaveAttribute("src", "https://example.test/ash.png");
  });

  it("falls back to a generated avatar when there is no photo", () => {
    setup({ userProfile: { ...userProfile, photoURL: null } });
    expect(screen.getByAltText("Ash Ketchum").getAttribute("src")).toContain("ui-avatars.com");
  });

  it("hides the admin button from a normal user", () => {
    setup();
    expect(screen.queryByText("Update Pokédex")).not.toBeInTheDocument();
  });

  it("shows the admin button to an admin and opens the modal", async () => {
    const { props } = setup({ userProfile: { ...userProfile, role: "admin" } });
    await userEvent.click(screen.getByText("Update Pokédex"));
    expect(props.onOpenAdmin).toHaveBeenCalledOnce();
  });

  it("renders nothing user-specific when there is no profile yet", () => {
    setup({ userProfile: null });
    expect(screen.queryByTitle("Logout")).not.toBeInTheDocument();
    expect(screen.queryByText("Update Pokédex")).not.toBeInTheDocument();
  });

  it("toggles dark mode", async () => {
    const { props } = setup();
    await userEvent.click(screen.getByTitle("Switch to Light Mode"));
    expect(props.setDarkMode).toHaveBeenCalledWith(false);
  });

  it("toggles image visibility", async () => {
    const { props } = setup();
    await userEvent.click(screen.getByTitle("Hide Images"));
    expect(props.setShowImages).toHaveBeenCalledWith(false);
  });

  it("signs the user out", async () => {
    authFake.setUser({ uid: "user-1", email: "a@b.c", displayName: "Ash", photoURL: null });
    setup();
    await userEvent.click(screen.getByTitle("Logout"));
    expect(authFake.signOut).toHaveBeenCalledOnce();
    expect(authFake.currentUser).toBeNull();
  });

  it("does not crash the UI when sign-out rejects", async () => {
    authFake.signOut.mockRejectedValueOnce(new Error("network down"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    setup();
    await userEvent.click(screen.getByTitle("Logout"));
    expect(consoleError).toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Pokémon GO" })).toBeInTheDocument();
    consoleError.mockRestore();
  });
});
