import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary";

function Boom({ message }: { message: string }): never {
  throw new Error(message);
}

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  // React logs the caught error tree; keep the test output readable.
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => consoleError.mockRestore());

describe("ErrorBoundary", () => {
  it("renders children while nothing throws", () => {
    render(
      <ErrorBoundary>
        <p>all good</p>
      </ErrorBoundary>
    );
    expect(screen.getByText("all good")).toBeInTheDocument();
  });

  it("shows the fallback UI when a child throws", () => {
    render(
      <ErrorBoundary>
        <Boom message="kaboom" />
      </ErrorBoundary>
    );
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload Application" })).toBeInTheDocument();
  });

  it("shows a plain error message verbatim", () => {
    render(
      <ErrorBoundary>
        <Boom message="kaboom" />
      </ErrorBoundary>
    );
    expect(screen.getByText("kaboom")).toBeInTheDocument();
  });

  it("unpacks the JSON payload thrown by handleFirestoreError", () => {
    const payload = JSON.stringify({
      error: "Missing or insufficient permissions.",
      operationType: "write",
      path: "users/user-1/pokemon/25",
      authInfo: {},
    });
    render(
      <ErrorBoundary>
        <Boom message={payload} />
      </ErrorBoundary>
    );
    expect(
      screen.getByText(
        "Firestore Error: Missing or insufficient permissions. (Op: write, Path: users/user-1/pokemon/25)"
      )
    ).toBeInTheDocument();
  });

  it("falls back to a generic message when the error has no message", () => {
    render(
      <ErrorBoundary>
        <Boom message="" />
      </ErrorBoundary>
    );
    expect(screen.getByText("An unexpected error occurred.")).toBeInTheDocument();
  });

  it("logs the error for diagnostics", () => {
    render(
      <ErrorBoundary>
        <Boom message="kaboom" />
      </ErrorBoundary>
    );
    expect(consoleError).toHaveBeenCalledWith("Uncaught error:", expect.any(Error), expect.anything());
  });
});
