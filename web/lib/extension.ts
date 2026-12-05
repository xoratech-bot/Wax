// Talks to the Wax Chrome extension from the dashboard, for the sign-in handoff
// (docs/INTERFACES.md §7). The extension lists our site under `externally_connectable`, so
// only our pages can message it, and it has a stable ID (the `key` in its manifest).
// Every call is best effort: no extension, no answer or a bad answer all give null.

/**
 * The extension's ID, fixed for every install by the `key` in extension/manifest.json.
 * NEXT_PUBLIC_EXTENSION_ID overrides it; setting it empty turns the handoff off.
 */
export const EXTENSION_ID =
  (process.env.NEXT_PUBLIC_EXTENSION_ID ?? "fgcghgehofjnobgkfmnnjbjficmfgkmd") || null;

/** Message types the extension answers (docs/INTERFACES.md §7). */
export const MSG = {
  status: "wax/status", // → { signedIn, email }
  signInCode: "wax/sign-in-code", // → { email, code }: a one-time code for its user
  signIn: "wax/sign-in", // { email, code } → { ok }: sign in with this code
} as const;

export type ChromeRuntime = {
  sendMessage(extensionId: string, message: unknown, callback: (response: unknown) => void): void;
  lastError?: { message?: string };
};
export type ExtensionStatus = { signedIn: boolean; email: string | null };
export type SignInCode = { email: string; code: string };

/** chrome.runtime when this page may message an extension (Chrome only); null elsewhere. */
export function chromeRuntime(): ChromeRuntime | null {
  const runtime = (globalThis as { chrome?: { runtime?: Partial<ChromeRuntime> } }).chrome?.runtime;
  return typeof runtime?.sendMessage === "function" ? (runtime as ChromeRuntime) : null;
}

/** Sends one message to the extension and returns its answer, or null. */
export function askExtension(
  message: unknown,
  { id, runtime, timeoutMs = 2_000 }: { id: string | null; runtime: ChromeRuntime | null; timeoutMs?: number },
): Promise<unknown | null> {
  if (!id || !runtime) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    try {
      runtime.sendMessage(id, message, (response) => {
        clearTimeout(timer);
        // Reading lastError also stops Chrome logging "Unchecked runtime.lastError".
        resolve(runtime.lastError ? null : (response ?? null));
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

/**
 * What this browser remembers about the handoff, so signing out stays per side (§7):
 * - `signedOut`: the user pressed "Sign out" on the dashboard. The dashboard doesn't pull the
 *   extension's account until the user signs in here again.
 * - `linkedUser`: the dashboard user already shared with the extension. If the extension is
 *   signed out after that, the user did it there, so the dashboard doesn't push it back in.
 */
export type HandoffMemory = { signedOut: boolean; linkedUser: string | null };

const MEMORY_KEY = "wax:handoff";
const NO_MEMORY: HandoffMemory = { signedOut: false, linkedUser: null };

export function readHandoffMemory(storage: Pick<Storage, "getItem"> | null = localStorageOrNull()): HandoffMemory {
  try {
    const o = JSON.parse(storage?.getItem(MEMORY_KEY) ?? "null") as Partial<HandoffMemory> | null;
    return {
      signedOut: o?.signedOut === true,
      linkedUser: typeof o?.linkedUser === "string" ? o.linkedUser : null,
    };
  } catch {
    return NO_MEMORY;
  }
}

export function writeHandoffMemory(
  memory: HandoffMemory,
  storage: Pick<Storage, "setItem"> | null = localStorageOrNull(),
) {
  try {
    storage?.setItem(MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // storage blocked: the handoff just behaves as before
  }
}

/** Call when the user presses "Sign out" on the dashboard. */
export function rememberSignOut() {
  writeHandoffMemory({ signedOut: true, linkedUser: null });
}

function localStorageOrNull(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Which way the sign-in goes: the signed-out side gets a one-time code from the signed-in one.
 * "pull": the dashboard signs in with the extension's account. "push": the extension signs in
 * with the dashboard's. Nothing happens when both (or neither) are signed in, so one side never
 * replaces the other's account, or when there's no extension. A side the user signed out of
 * on purpose isn't signed back in (see HandoffMemory).
 */
export function handoffAction(
  dashboardUser: string | null,
  extension: ExtensionStatus | null,
  memory: HandoffMemory = NO_MEMORY,
) {
  if (!extension) return "none" as const;
  if (!dashboardUser && extension.signedIn && !memory.signedOut) return "pull" as const;
  if (dashboardUser && !extension.signedIn && memory.linkedUser !== dashboardUser) return "push" as const;
  return "none" as const;
}

export function parseStatus(r: unknown): ExtensionStatus | null {
  const o = r as { signedIn?: unknown; email?: unknown } | null;
  if (!o || typeof o.signedIn !== "boolean") return null;
  return { signedIn: o.signedIn, email: typeof o.email === "string" ? o.email : null };
}

export function parseSignInCode(r: unknown): SignInCode | null {
  const o = r as { email?: unknown; code?: unknown } | null;
  if (!o || typeof o.email !== "string" || typeof o.code !== "string") return null;
  if (!o.email.includes("@") || !/^\d{8}$/.test(o.code)) return null;
  return { email: o.email, code: o.code };
}
