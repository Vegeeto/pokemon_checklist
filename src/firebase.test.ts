import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const initializeApp = vi.fn(() => ({ name: "test-app" }));
const getAuth = vi.fn(() => authStub);
const getFirestore = vi.fn(() => ({ __kind: "db" }));
const getDocFromServer = vi.fn(async () => ({ exists: () => false }));

const authStub: {
  currentUser: Record<string, unknown> | null;
} = { currentUser: null };

vi.mock("firebase/app", () => ({ initializeApp }));
vi.mock("firebase/auth", () => ({
  getAuth,
  GoogleAuthProvider: class {},
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(),
}));
vi.mock("firebase/firestore", () => ({
  getFirestore,
  collection: vi.fn(),
  doc: vi.fn((_db: unknown, ...segs: string[]) => ({ path: segs.join("/") })),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  getDocs: vi.fn(),
  onSnapshot: vi.fn(),
  getDocFromServer,
  Timestamp: class {},
}));

/** Fresh import of the module under test, so top-level effects re-run. */
async function loadFirebase() {
  vi.resetModules();
  return import("./firebase");
}

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.clearAllMocks();
  authStub.currentUser = null;
  getDocFromServer.mockResolvedValue({ exists: () => false } as never);
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => consoleError.mockRestore());

describe("firebase initialisation", () => {
  it("initialises exactly one app and exports auth, db and the Google provider", async () => {
    const mod = await loadFirebase();
    expect(initializeApp).toHaveBeenCalledOnce();
    expect(mod.auth).toBeDefined();
    expect(mod.db).toBeDefined();
    expect(mod.googleProvider).toBeDefined();
  });

  it("falls back to the default Firestore database id when none is configured", async () => {
    await loadFirebase();
    expect(getFirestore).toHaveBeenCalledWith(expect.anything(), "(default)");
  });

  it("warns loudly when no API key is configured", async () => {
    // firebase-applet-config.json ships with empty strings, and the test env
    // sets no VITE_FIREBASE_* values, so this is the misconfigured case.
    await loadFirebase();
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("Firebase API Key is missing"));
  });

  it("probes the connection on import and swallows an offline error", async () => {
    getDocFromServer.mockRejectedValueOnce(new Error("Failed to get document because the client is offline."));
    await loadFirebase();
    await vi.waitFor(() => expect(getDocFromServer).toHaveBeenCalled());
    await vi.waitFor(() =>
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("Please check your Firebase configuration"))
    );
  });

  it("does not reject on import when the connection probe fails for another reason", async () => {
    getDocFromServer.mockRejectedValueOnce(new Error("permission-denied"));
    await expect(loadFirebase()).resolves.toBeDefined();
  });
});

describe("handleFirestoreError", () => {
  it("throws a JSON payload carrying the operation and path", async () => {
    const { handleFirestoreError, OperationType } = await loadFirebase();
    expect(() =>
      handleFirestoreError(new Error("boom"), OperationType.WRITE, "users/u1/pokemon/25")
    ).toThrow();

    try {
      handleFirestoreError(new Error("boom"), OperationType.WRITE, "users/u1/pokemon/25");
    } catch (err) {
      const payload = JSON.parse((err as Error).message);
      expect(payload).toMatchObject({
        error: "boom",
        operationType: "write",
        path: "users/u1/pokemon/25",
      });
    }
  });

  it("stringifies a non-Error rejection value", async () => {
    const { handleFirestoreError, OperationType } = await loadFirebase();
    try {
      handleFirestoreError("permission-denied", OperationType.GET, null);
    } catch (err) {
      expect(JSON.parse((err as Error).message)).toMatchObject({
        error: "permission-denied",
        path: null,
      });
    }
  });

  it("reports an empty provider list when nobody is signed in", async () => {
    const { handleFirestoreError, OperationType } = await loadFirebase();
    try {
      handleFirestoreError(new Error("boom"), OperationType.LIST, "pokemon");
    } catch (err) {
      const payload = JSON.parse((err as Error).message);
      expect(payload.authInfo.userId).toBeUndefined();
      expect(payload.authInfo.providerInfo).toEqual([]);
    }
  });

  it("attaches the signed-in user identity for diagnostics", async () => {
    authStub.currentUser = {
      uid: "user-1",
      email: "trainer@example.com",
      emailVerified: true,
      isAnonymous: false,
      tenantId: null,
      providerData: [
        { providerId: "google.com", displayName: "Ash", email: "trainer@example.com", photoURL: null },
      ],
    };
    const { handleFirestoreError, OperationType } = await loadFirebase();
    try {
      handleFirestoreError(new Error("boom"), OperationType.LIST, "pokemon");
    } catch (err) {
      const payload = JSON.parse((err as Error).message);
      expect(payload.authInfo).toMatchObject({
        userId: "user-1",
        email: "trainer@example.com",
        emailVerified: true,
      });
      expect(payload.authInfo.providerInfo).toEqual([
        { providerId: "google.com", displayName: "Ash", email: "trainer@example.com", photoUrl: null },
      ]);
    }
  });

  it("logs the payload as well as throwing it", async () => {
    const { handleFirestoreError, OperationType } = await loadFirebase();
    consoleError.mockClear();
    expect(() => handleFirestoreError(new Error("boom"), OperationType.DELETE, "pokemon/1")).toThrow();
    expect(consoleError).toHaveBeenCalledWith("Firestore Error: ", expect.stringContaining("boom"));
  });

  it("covers every declared operation type", async () => {
    const { handleFirestoreError, OperationType } = await loadFirebase();
    for (const op of Object.values(OperationType)) {
      expect(() => handleFirestoreError(new Error("boom"), op, "p")).toThrow();
    }
  });
});
