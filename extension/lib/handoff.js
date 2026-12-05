// Sign in once (docs/INTERFACES.md §7): wax.pages.dev's dashboard asks the extension, through
// chrome.runtime.sendMessage, either for a one-time code to sign itself in, or to sign the
// extension in with a code it minted. Each side keeps its own session; nothing is shared.
// Only our site may ask: the manifest's externally_connectable lists it, and we check again here.

export const HANDOFF_ORIGINS = ['https://wax.pages.dev', 'https://wax.pages.dev', 'http://localhost:3000'];

const CODE = /^\d{8}$/;

/**
 * Answers one message from the dashboard. Never throws: every failure is an { error } answer.
 * @param {{ type?: string, email?: unknown, code?: unknown }} msg
 * @param {string | undefined} origin the sender's origin (sender.origin)
 * @param {{ session(): Promise<any>, signInCode(): Promise<any>, verifyHandoffCode(email: string, code: string): Promise<any> }} api
 */
export async function answerHandoff(msg, origin, api) {
  if (!HANDOFF_ORIGINS.includes(origin)) return { error: 'forbidden' };
  try {
    const s = await api.session().catch(() => null);
    switch (msg?.type) {
      case 'wax/status':
        return { signedIn: !!s, email: s?.user?.email ?? null };

      case 'wax/sign-in-code': {
        if (!s) return { error: 'not_signed_in' };
        const r = await api.signInCode();
        return typeof r?.email === 'string' && CODE.test(String(r?.code)) ? { email: r.email, code: String(r.code) } : { error: 'failed' };
      }

      case 'wax/sign-in': {
        // Never replace the account the extension is already signed in with.
        if (s) return { ok: false, error: 'already_signed_in' };
        if (typeof msg.email !== 'string' || !msg.email.includes('@') || !CODE.test(String(msg.code))) return { ok: false, error: 'bad_input' };
        await api.verifyHandoffCode(msg.email, String(msg.code));
        return { ok: true };
      }

      default:
        return { error: 'unknown_message' };
    }
  } catch (e) {
    // Pass the API's error code through (not_signed_in, otp_expired, ...): it makes failures easy to read.
    const code = typeof e?.code === 'string' && /^[a-z0-9_]{1,40}$/.test(e.code) ? e.code : 'failed';
    return { error: code };
  }
}
