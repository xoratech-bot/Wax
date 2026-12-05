type VoiceEnv = {
  ELEVENLABS_API_KEY?: string;
  ELEVENLABS_AGENT_ID?: string;
};

type GetUser = (token: string) => Promise<{
  data: { user: unknown | null };
  error: unknown | null;
}>;

export async function voiceSession(
  req: Request,
  env: VoiceEnv,
  getUser: GetUser,
  fetch: typeof globalThis.fetch,
) {
  const key = env.ELEVENLABS_API_KEY;
  const agentId = env.ELEVENLABS_AGENT_ID;
  if (!key || !agentId) return Response.json({ code: "voice_off" }, { status: 503 });

  const token = req.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return Response.json({ code: "unauthorized" }, { status: 401 });
  try {
    const { data, error } = await getUser(token);
    if (error || !data.user) return Response.json({ code: "unauthorized" }, { status: 401 });
  } catch {
    return Response.json({ code: "unauthorized" }, { status: 401 });
  }

  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=${encodeURIComponent(agentId)}`,
      { method: "GET", headers: { "xi-api-key": key }, signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) throw new Error("upstream response");
    const body = await res.json();
    if (typeof body?.token !== "string" || !body.token) throw new Error("missing conversation token");
    return Response.json({ token: body.token });
  } catch {
    // Upstream errors can contain credentials; log no request or response data.
    console.error("voice: conversation token request failed");
    return Response.json({ code: "voice_error" }, { status: 502 });
  }
}
