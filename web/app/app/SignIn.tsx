"use client";

import { useState, type FormEvent } from "react";
import { ApiError, sendSignInCode, verifySignInCode } from "@/lib/api";
import type { Lang } from "../i18n-copy";
import type { DashCopy } from "./copy";

/** Email one-time code, the same flow as the extension (docs/INTERFACES.md §7). */
export default function SignIn({ lang, t }: { lang: Lang; t: DashCopy }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (sent) await verifySignInCode(email, code.trim());
      else await sendSignInCode(email, lang);
      if (!sent) setSent(true);
    } catch (error) {
      console.warn("sign-in", error);
      const tooSoon = error instanceof ApiError && error.status === 429;
      const wrong = sent && error instanceof ApiError && error.status === 401;
      setError(
        tooSoon
          ? sent
            ? t.tooManyTries
            : t.tooSoon
          : wrong
            ? t.codeWrong
            : sent
              ? t.signInFailed
              : t.sendFailed,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="side-box">
      <h2>{t.signInTitle}</h2>
      <p aria-live="polite">{sent ? t.codeSent(email) : t.signInBody}</p>
      <form className="signin" onSubmit={submit}>
        {!sent ? (
          <input
            key="email"
            type="email"
            name="email"
            spellCheck={false}
            required
            autoComplete="email"
            placeholder={t.emailPlaceholder}
            aria-label={t.emailLabel}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        ) : (
          <input
            key="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            spellCheck={false}
            autoFocus
            required
            pattern="[0-9]{8}"
            placeholder={t.codePlaceholder}
            aria-label={t.codeLabel}
            value={code}
            // Digits only, so a pasted code with spaces or dashes still matches the pattern.
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
        )}
        <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
          {busy ? (sent ? t.signingIn : t.sending) : sent ? t.signIn : t.sendCode}
        </button>
      </form>
      {sent && (
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setSent(false);
            setCode("");
            setError(null);
          }}
        >
          {t.otherEmail}
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
