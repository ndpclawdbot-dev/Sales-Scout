const RC_SERVER = process.env.RC_SERVER_URL ?? "https://platform.ringcentral.com";

// ── In-memory token cache (survives within one process lifetime) ───────────────
let tokenCache: { token: string; expiresAt: number } | null = null;

async function getToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 30_000) {
    return tokenCache.token;
  }

  const clientId = process.env.RC_CLIENT_ID;
  const clientSecret = process.env.RC_CLIENT_SECRET;
  const jwt = process.env.RC_JWT;

  if (!clientId || !clientSecret || !jwt) {
    throw new Error(
      "RingCentral not configured. Set RC_CLIENT_ID, RC_CLIENT_SECRET, and RC_JWT in .env"
    );
  }

  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

  const res = await fetch(`${RC_SERVER}/restapi/oauth/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${credentials}`,
    },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as Record<string, unknown>;
    throw new Error(
      `RingCentral auth failed: ${(err["error_description"] as string | undefined) ?? res.statusText}`
    );
  }

  const data = await res.json() as { access_token: string; expires_in: number };
  tokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  return tokenCache.token;
}

export function rcConfigured(): boolean {
  return !!(
    process.env.RC_CLIENT_ID &&
    process.env.RC_CLIENT_SECRET &&
    process.env.RC_JWT &&
    process.env.RC_FROM_NUMBER
  );
}

export async function sendRCSms(to: string, text: string): Promise<void> {
  const fromNumber = process.env.RC_FROM_NUMBER;
  if (!fromNumber) throw new Error("RC_FROM_NUMBER not set in .env");

  const token = await getToken();

  const res = await fetch(
    `${RC_SERVER}/restapi/v1.0/account/~/extension/~/sms`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        from: { phoneNumber: fromNumber },
        to: [{ phoneNumber: to }],
        text,
      }),
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { message?: string };
    throw new Error(err.message ?? `RC SMS failed: ${res.statusText}`);
  }
}
