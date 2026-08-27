import { readFileSync } from "node:fs";
import path from "node:path";
import { vi } from "vitest";
import { fake } from "./firestoreFake";

// ---------------------------------------------------------------------------
// firebase/auth
// ---------------------------------------------------------------------------

export interface FakeUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified?: boolean;
  isAnonymous?: boolean;
  tenantId?: string | null;
  providerData?: { providerId: string; displayName: string | null; email: string | null; photoURL: string | null }[];
}

export const authFake = {
  currentUser: null as FakeUser | null,
  listeners: [] as Function[],
  signOut: vi.fn(async () => {
    authFake.setUser(null);
  }),
  setUser(user: FakeUser | null) {
    authFake.currentUser = user;
    authFake.listeners.forEach((l) => l(user));
  },
  reset() {
    authFake.currentUser = null;
    authFake.listeners = [];
  },
};

export function makeUser(overrides: Partial<FakeUser> = {}): FakeUser {
  return {
    uid: "user-1",
    email: "trainer@example.com",
    displayName: "Ash Ketchum",
    photoURL: null,
    emailVerified: true,
    isAnonymous: false,
    tenantId: null,
    providerData: [
      { providerId: "google.com", displayName: "Ash Ketchum", email: "trainer@example.com", photoURL: null },
    ],
    ...overrides,
  };
}

export function authModuleMock() {
  return {
    getAuth: vi.fn(() => authFake),
    GoogleAuthProvider: class {
      addScope() {}
      setCustomParameters() {}
    },
    signInWithPopup: vi.fn(async () => ({ user: makeUser() })),
    signOut: vi.fn(async () => authFake.setUser(null)),
    onAuthStateChanged: vi.fn((_auth: unknown, cb: Function) => {
      authFake.listeners.push(cb);
      // Firebase always delivers an initial callback.
      cb(authFake.currentUser);
      return () => {
        authFake.listeners = authFake.listeners.filter((l) => l !== cb);
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// src/firebase.ts — mocked so no real Firebase app is initialised
// ---------------------------------------------------------------------------

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

/** Mirrors the real implementation in src/firebase.ts. */
export function handleFirestoreError(error: unknown, operationType: OperationType, p: string | null) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: authFake.currentUser?.uid,
      email: authFake.currentUser?.email,
      emailVerified: authFake.currentUser?.emailVerified,
      isAnonymous: authFake.currentUser?.isAnonymous,
      tenantId: authFake.currentUser?.tenantId,
      providerInfo: authFake.currentUser?.providerData ?? [],
    },
    operationType,
    path: p,
  };
  throw new Error(JSON.stringify(errInfo));
}

export function appFirebaseModuleMock() {
  return {
    auth: authFake,
    db: { __kind: "db", path: "" },
    googleProvider: {},
    signOut: vi.fn(async () => authFake.setUser(null)),
    OperationType,
    handleFirestoreError: vi.fn(handleFirestoreError),
  };
}

// ---------------------------------------------------------------------------
// firestore.rules field allow-lists
// ---------------------------------------------------------------------------

const RULES_PATH = path.resolve(__dirname, "../../firestore.rules");

export function readRules(): string {
  return readFileSync(RULES_PATH, "utf8");
}

/**
 * Extracts `match /path { ... hasOnlyAllowedFields([...]) }` pairs from
 * firestore.rules so tests can assert the client never writes a field the
 * deployed rules would reject.
 */
export function parseAllowedFields(rules = readRules()): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const matchRe = /match\s+\/(\S+)\s*\{/g;
  let m: RegExpExecArray | null;
  const opens: { path: string; index: number }[] = [];
  while ((m = matchRe.exec(rules))) opens.push({ path: m[1], index: m.index });

  for (let i = 0; i < opens.length; i++) {
    const start = opens[i].index;
    const end = i + 1 < opens.length ? opens[i + 1].index : rules.length;
    const body = rules.slice(start, end);
    const fieldsMatch = body.match(/hasOnlyAllowedFields\(\s*\[([^\]]*)\]\s*\)/);
    if (!fieldsMatch) continue;
    const fields = fieldsMatch[1]
      .split(",")
      .map((s) => s.trim().replace(/^[\x27"]|[\x27"]$/g, ""))
      .filter(Boolean);
    // Rule paths are relative to /databases/{db}/documents, e.g. "users/{userId}/pokemon/{pokemonId}"
    const collPath = opens[i].path.split("/").slice(0, -1).join("/");
    out.set(collPath, fields);
  }
  return out;
}

/** Loads the rules allow-lists into the Firestore fake. */
export function applyRulesToFake() {
  fake.fieldRules = parseAllowedFields();
}
