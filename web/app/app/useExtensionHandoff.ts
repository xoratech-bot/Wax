"use client";

import { useEffect, useRef } from "react";
import { createHandoffCode, verifyHandoffCode, type ApiSession } from "@/lib/api";
import {
  askExtension,
  chromeRuntime,
  EXTENSION_ID,
  handoffAction,
  MSG,
  parseSignInCode,
  parseStatus,
  readHandoffMemory,
  writeHandoffMemory,
  type HandoffMemory,
} from "@/lib/extension";

const CODE_TIMEOUT_MS = 8_000;

/**
 * Sign in once (docs/INTERFACES.md §7): the signed-out side receives a one-time code. Each side
 * keeps its own session. Signing out stays per side. Best effort; errors don't change either side.
 * Connexion unique (docs/INTERFACES.md §7) : le côté déconnecté reçoit un code à usage unique.
 * Chaque côté garde sa session. La déconnexion reste propre à chaque côté ; une erreur ne change rien.
 */
export function useExtensionHandoff(session: ApiSession | null | undefined) {
  const done = useRef<string | null>(null); // once per sign-in state

  useEffect(() => {
    if (session === undefined || !EXTENSION_ID) return;
    const state = session?.user.id ?? "signed-out";
    if (done.current === state) return;
    done.current = state;

    const id = EXTENSION_ID;
    const runtime = chromeRuntime();
    (async () => {
      const user = session?.user.id ?? null;
      // Merge into what's stored now, not a copy from before the awaits below: the user may
      // press Sign out meanwhile (rememberSignOut), and that has to stick (§7).
      const remember = (patch: Partial<HandoffMemory>) => {
        const now = readHandoffMemory();
        if (now.signedOut && patch.linkedUser) return; // signed out meanwhile: don't link
        writeHandoffMemory({ ...now, ...patch });
      };
      // Signed in here again after a sign-out: pulling is allowed again.
      if (user && readHandoffMemory().signedOut) remember({ signedOut: false });

      const status = parseStatus(await askExtension({ type: MSG.status }, { id, runtime }));
      // Both sides on the same account (after a pull, or signed in on each side): linked.
      const email = session?.user.email?.toLowerCase();
      if (user && status?.signedIn && email && status.email?.toLowerCase() === email && readHandoffMemory().linkedUser !== user)
        remember({ linkedUser: user });

      const action = handoffAction(user, status, readHandoffMemory());
      if (action === "pull") {
        const code = parseSignInCode(
          await askExtension({ type: MSG.signInCode }, { id, runtime, timeoutMs: CODE_TIMEOUT_MS }),
        );
        if (code) await verifyHandoffCode(code.email, code.code);
      } else if (action === "push") {
        const code = await createHandoffCode();
        const reply = await askExtension(
          { type: MSG.signIn, email: code.email, code: code.code },
          { id, runtime, timeoutMs: CODE_TIMEOUT_MS },
        );
        if ((reply as { ok?: unknown } | null)?.ok === true) remember({ linkedUser: user });
      }
    })().catch((e) => console.warn("extension sign-in handoff", e));
  }, [session]);
}
