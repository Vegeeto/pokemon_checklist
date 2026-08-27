import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("../firebase", async () => (await import("../test/mocks")).appFirebaseModuleMock());
vi.mock("firebase/auth", async () => (await import("../test/mocks")).authModuleMock());

const { Login } = await import("./Login");
const { signInWithPopup } = await import("firebase/auth");

describe("Login", () => {
  it("renders the sign-in call to action", () => {
    render(<Login />);
    expect(screen.getByRole("heading", { name: "Pokémon GO" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sign in with Google/i })).toBeInTheDocument();
  });

  it("starts the Google popup flow on click", async () => {
    render(<Login />);
    await userEvent.click(screen.getByRole("button", { name: /Sign in with Google/i }));
    expect(signInWithPopup).toHaveBeenCalledOnce();
  });

  it("stays on the login screen when the popup is dismissed", async () => {
    vi.mocked(signInWithPopup).mockRejectedValueOnce(
      Object.assign(new Error("popup closed"), { code: "auth/popup-closed-by-user" })
    );
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Login />);
    await userEvent.click(screen.getByRole("button", { name: /Sign in with Google/i }));
    expect(consoleError).toHaveBeenCalled();
    // No error surfaced to the user: the button is still there to retry.
    expect(screen.getByRole("button", { name: /Sign in with Google/i })).toBeInTheDocument();
    consoleError.mockRestore();
  });
});
