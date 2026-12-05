"use client";

import { useState } from "react";
import type { Copy, WaitlistError } from "./i18n-copy";

type Status = { kind: "idle" | "sending" | "done" | "error"; error?: WaitlistError };

const KNOWN: WaitlistError[] = ["invalid_request", "invalid_email", "consent_required", "not_open", "rate_limited", "server_error"];

export default function WaitlistForm({ t }: { t: Copy["waitlist"] }) {
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setStatus({ kind: "sending" });
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, consent }),
      });
      if (res.ok) return setStatus({ kind: "done" });
      // The API answers with an error code; the text comes from the page's language.
      const data = await res.json().catch(() => ({}));
      setStatus({ kind: "error", error: KNOWN.includes(data.code) ? data.code : "server_error" });
    } catch {
      // The request never reached the server.
      setStatus({ kind: "error", error: "offline" });
    }
  }

  if (status.kind === "done") {
    // Move focus to the confirmation so it's announced and not lost with the form.
    return (
      <p className="waitlist-done" tabIndex={-1} ref={(el) => { el?.focus(); }}>
        {t.done}
      </p>
    );
  }

  return (
    <form className="waitlist" onSubmit={submit}>
      <div className="waitlist-row">
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={t.placeholder}
          aria-label={t.emailLabel}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button type="submit" disabled={status.kind === "sending"}>
          {status.kind === "sending" ? t.joining : t.join}
        </button>
      </div>
      <label className="consent">
        <input
          type="checkbox"
          required
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        <span>{t.consent}</span>
      </label>
      {status.kind === "error" && status.error && (
        <p className="error" role="alert">
          {t.errors[status.error]}
        </p>
      )}
    </form>
  );
}
