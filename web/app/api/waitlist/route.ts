import { NextResponse } from "next/server";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  let body: { email?: unknown; consent?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request.", code: "invalid_request" }, { status: 400 });
  }

  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "Please enter a valid email address.", code: "invalid_email" }, { status: 400 });
  }
  if (body.consent !== true) {
    return NextResponse.json({ error: "Please tick the box to continue.", code: "consent_required" }, { status: 400 });
  }

  const apiUrl = process.env.WAX_API_URL ?? process.env.NEXT_PUBLIC_API_URL;
  if (!apiUrl) {
    console.error("waitlist: WAX_API_URL or NEXT_PUBLIC_API_URL is not set");
    return NextResponse.json({ error: "The waitlist isn't open yet. Please try again soon.", code: "not_open" }, { status: 503 });
  }

  let res: Response;
  try {
    res = await fetch(`${apiUrl.replace(/\/+$/, "")}/v1/waitlist`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, consent: true }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (e) {
    console.error("waitlist: API request failed", e);
    return NextResponse.json({ error: "Something went wrong. Please try again.", code: "server_error" }, { status: 502 });
  }

  if (res.status === 429) {
    return NextResponse.json({ error: "Too many requests. Please try again later.", code: "rate_limited" }, { status: 429 });
  }
  if (!res.ok) {
    console.error("waitlist: API insert failed", res.status, await res.text());
    return NextResponse.json({ error: "Something went wrong. Please try again.", code: "server_error" }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
