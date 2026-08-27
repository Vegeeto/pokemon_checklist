/**
 * A tiny in-memory stand-in for the parts of the Firestore SDK this app uses.
 *
 * It is deliberately strict about one thing: writes are validated against the
 * field allow-list in `firestore.rules`, so a client that writes a field the
 * deployed rules reject fails here too instead of passing silently.
 */
import { vi } from "vitest";

export type DocData = Record<string, any>;

export interface DocRef {
  __kind: "doc";
  path: string;
  id: string;
}
export interface CollRef {
  __kind: "collection";
  path: string;
}
export interface QueryRef {
  __kind: "query";
  path: string;
  orderBy: { field: string; dir: "asc" | "desc" }[];
}

type Listener = { path: string; kind: "doc" | "collection"; next: Function; error?: Function };

export const SERVER_TIMESTAMP = { __sentinel: "serverTimestamp" } as const;

export class FakeTimestamp {
  constructor(public seconds: number) {}
  toDate() {
    return new Date(this.seconds * 1000);
  }
  static fromDate(d: Date) {
    return new FakeTimestamp(Math.floor(d.getTime() / 1000));
  }
}

export class FirestoreFake {
  /** docPath -> data */
  store = new Map<string, DocData>();
  listeners: Listener[] = [];
  writes: { path: string; data: DocData; op: string }[] = [];
  /** collectionPath -> allowed field names; a write outside the list is rejected. */
  fieldRules = new Map<string, string[]>();
  /** Force the next N writes to fail, to exercise error paths. */
  failWrites = false;
  private autoId = 0;

  reset() {
    this.store.clear();
    this.listeners = [];
    this.writes = [];
    this.failWrites = false;
    this.autoId = 0;
  }

  seedDoc(path: string, data: DocData) {
    this.store.set(path, data);
  }

  /** Collection path of a doc path: "users/u1/pokemon/25" -> "users/u1/pokemon" */
  private parentPath(docPath: string) {
    return docPath.split("/").slice(0, -1).join("/");
  }

  /** Rule keys use wildcards: "users/{userId}/pokemon" */
  private rulesFor(collPath: string): string[] | undefined {
    const parts = collPath.split("/");
    for (const [pattern, fields] of this.fieldRules) {
      const pp = pattern.split("/");
      if (pp.length !== parts.length) continue;
      const ok = pp.every((seg, i) => (seg.startsWith("{") ? true : seg === parts[i]));
      if (ok) return fields;
    }
    return undefined;
  }

  private enforce(docPath: string, data: DocData) {
    if (this.failWrites) {
      const err: any = new Error("Missing or insufficient permissions.");
      err.code = "permission-denied";
      throw err;
    }
    const allowed = this.rulesFor(this.parentPath(docPath));
    if (!allowed) return;
    const rejected = Object.keys(data).filter((k) => !allowed.includes(k));
    if (rejected.length > 0) {
      const err: any = new Error(
        `PERMISSION_DENIED: write to ${docPath} contains fields not permitted by firestore.rules: ` +
          rejected.join(", ")
      );
      err.code = "permission-denied";
      throw err;
    }
  }

  write(docPath: string, data: DocData, op: "set" | "update") {
    const next = op === "update" ? { ...(this.store.get(docPath) ?? {}), ...data } : { ...data };
    this.enforce(docPath, next);
    this.store.set(docPath, next);
    this.writes.push({ path: docPath, data: next, op });
    this.notify(docPath);
  }

  deleteDocPath(docPath: string) {
    this.store.delete(docPath);
    this.notify(docPath);
  }

  newId() {
    return `auto-${++this.autoId}`;
  }

  notify(docPath: string) {
    const coll = this.parentPath(docPath);
    for (const l of this.listeners) {
      if (l.kind === "doc" && l.path === docPath) l.next(this.docSnapshot(docPath));
      if (l.kind === "collection" && l.path === coll) l.next(this.querySnapshot(l.path));
    }
  }

  /** Push an error into every listener on a path, simulating a rules failure on read. */
  emitError(path: string, error: unknown) {
    for (const l of this.listeners) {
      if (l.path === path) l.error?.(error);
    }
  }

  docSnapshot(docPath: string) {
    const data = this.store.get(docPath);
    return {
      id: docPath.split("/").pop()!,
      ref: { path: docPath },
      exists: () => data !== undefined,
      // Firestore resolves serverTimestamp() sentinels to a real Timestamp once
      // the server acknowledges the write; reads never see the sentinel.
      data: () => (data === undefined ? undefined : resolveSentinels(data)),
    };
  }

  querySnapshot(collPath: string, orderByField?: { field: string; dir: "asc" | "desc" }) {
    const prefixLen = collPath.split("/").length + 1;
    let docs = [...this.store.entries()]
      .filter(([p]) => this.parentPath(p) === collPath && p.split("/").length === prefixLen)
      .map(([p]) => this.docSnapshot(p));
    if (orderByField) {
      const { field, dir } = orderByField;
      docs = docs.sort((a, b) => {
        const av = a.data()?.[field];
        const bv = b.data()?.[field];
        const c = av < bv ? -1 : av > bv ? 1 : 0;
        return dir === "desc" ? -c : c;
      });
    }
    return { docs, size: docs.length, empty: docs.length === 0 };
  }
}

/** Mirrors how the SDK hands resolved server timestamps back to readers. */
export function resolveSentinels(data: DocData): DocData {
  const out: DocData = {};
  for (const [k, v] of Object.entries(data)) {
    out[k] = v === SERVER_TIMESTAMP ? new FakeTimestamp(1_700_000_000) : v;
  }
  return out;
}

export const fake = new FirestoreFake();

/** The module mock for `firebase/firestore`. */
export function firestoreModuleMock() {
  const refFor = (parent: any, segments: string[]): any => {
    const base = typeof parent === "object" && parent?.path ? `${parent.path}/` : "";
    const path = base + segments.join("/");
    const isDoc = path.split("/").length % 2 === 0;
    return isDoc
      ? ({ __kind: "doc", path, id: path.split("/").pop()! } as DocRef)
      : ({ __kind: "collection", path } as CollRef);
  };

  return {
    // refs
    doc: vi.fn((parent: any, ...segments: string[]) => {
      if (segments.length === 0) {
        // doc(collectionRef) -> auto id
        return { __kind: "doc", path: `${parent.path}/${fake.newId()}`, id: fake.newId() } as DocRef;
      }
      return refFor(parent, segments);
    }),
    collection: vi.fn((parent: any, ...segments: string[]) => refFor(parent, segments)),
    query: vi.fn((ref: CollRef, ...constraints: any[]) => ({
      __kind: "query",
      path: ref.path,
      orderBy: constraints.filter((c) => c?.__kind === "orderBy"),
    })),
    orderBy: vi.fn((field: string, dir: "asc" | "desc" = "asc") => ({ __kind: "orderBy", field, dir })),
    where: vi.fn((field: string, op: string, value: any) => ({ __kind: "where", field, op, value })),
    limit: vi.fn((n: number) => ({ __kind: "limit", n })),

    // reads
    getDoc: vi.fn(async (ref: DocRef) => fake.docSnapshot(ref.path)),
    getDocFromServer: vi.fn(async (ref: DocRef) => fake.docSnapshot(ref.path)),
    getDocs: vi.fn(async (ref: any) => fake.querySnapshot(ref.path, ref.orderBy?.[0])),

    onSnapshot: vi.fn((ref: any, next: Function, error?: Function) => {
      const kind = ref.__kind === "doc" ? "doc" : "collection";
      const listener: Listener = { path: ref.path, kind, next, error };
      fake.listeners.push(listener);
      // Firestore fires the current state immediately.
      if (kind === "doc") next(fake.docSnapshot(ref.path));
      else next(fake.querySnapshot(ref.path, ref.orderBy?.[0]));
      return () => {
        fake.listeners = fake.listeners.filter((l) => l !== listener);
      };
    }),

    // writes
    setDoc: vi.fn(async (ref: DocRef, data: DocData) => fake.write(ref.path, data, "set")),
    updateDoc: vi.fn(async (ref: DocRef, data: DocData) => fake.write(ref.path, data, "update")),
    deleteDoc: vi.fn(async (ref: DocRef) => fake.deleteDocPath(ref.path)),
    addDoc: vi.fn(async (ref: CollRef, data: DocData) => {
      const path = `${ref.path}/${fake.newId()}`;
      fake.write(path, data, "set");
      return { __kind: "doc", path, id: path.split("/").pop()! } as DocRef;
    }),
    writeBatch: vi.fn(() => {
      const ops: { path: string; data: DocData; op: "set" | "update" }[] = [];
      return {
        set: (ref: DocRef, data: DocData) => ops.push({ path: ref.path, data, op: "set" }),
        update: (ref: DocRef, data: DocData) => ops.push({ path: ref.path, data, op: "update" }),
        delete: (ref: DocRef) => ops.push({ path: ref.path, data: {}, op: "set" }),
        commit: async () => ops.forEach((o) => fake.write(o.path, o.data, o.op)),
      };
    }),

    serverTimestamp: vi.fn(() => SERVER_TIMESTAMP),
    Timestamp: FakeTimestamp,
    getFirestore: vi.fn(() => ({ __kind: "db", path: "" })),
    initializeFirestore: vi.fn(() => ({ __kind: "db", path: "" })),
  };
}
