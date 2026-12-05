import { voiceSession } from "@/lib/voice-session";

export async function POST(req: Request) {
  const env = {
    ELEVENLABS_API_KEY: process.env.ELEVENLABS_API_KEY,
    ELEVENLABS_AGENT_ID: process.env.ELEVENLABS_AGENT_ID,
  };
  return voiceSession(req, env, async (token) => {
    const url = (process.env.WAX_API_URL ?? process.env.NEXT_PUBLIC_API_URL)?.replace(/\/+$/, "");
    if (!url) return { data: { user: null }, error: new Error("Wax API URL is not configured") };
    const response = await fetch(`${url}/v1/me`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return { data: { user: null }, error: new Error(`Wax API returned ${response.status}`) };
    return { data: { user: await response.json() }, error: null };
  }, fetch);
}
