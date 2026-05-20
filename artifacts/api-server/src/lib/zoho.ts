import { db, zohoIntegrationTable } from "@workspace/db";
import { eq } from "drizzle-orm";

const DC_API: Record<string, string> = {
  com: "www.zohoapis.com",
  eu: "www.zohoapis.eu",
  in: "www.zohoapis.in",
  au: "www.zohoapis.com.au",
  jp: "www.zohoapis.jp",
  ca: "www.zohoapis.ca",
};

const DC_ACCOUNTS: Record<string, string> = {
  com: "accounts.zoho.com",
  eu: "accounts.zoho.eu",
  in: "accounts.zoho.in",
  au: "accounts.zoho.com.au",
  jp: "accounts.zoho.jp",
  ca: "accounts.zoho.ca",
};

function apiBase(dc: string) {
  return `https://${DC_API[dc] ?? DC_API.com}/crm/v6`;
}

function accountsBase(dc: string) {
  return `https://${DC_ACCOUNTS[dc] ?? DC_ACCOUNTS.com}`;
}

function requireEnv() {
  const clientId = process.env.ZOHO_CLIENT_ID;
  const clientSecret = process.env.ZOHO_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("ZOHO_CLIENT_ID and ZOHO_CLIENT_SECRET must be set in .env");
  }
  return { clientId, clientSecret };
}

export function getAuthUrl(): string {
  const { clientId } = requireEnv();
  const redirectUri = process.env.ZOHO_REDIRECT_URI ?? "http://localhost:3001/api/sync/zoho/callback";
  const dc = process.env.ZOHO_DATA_CENTER ?? "com";
  const scope = [
    "ZohoCRM.modules.contacts.READ",
    "ZohoCRM.modules.contacts.UPDATE",
    "ZohoCRM.modules.accounts.READ",
    "ZohoCRM.settings.territories.READ",
    "ZohoCRM.modules.Notes.ALL",
  ].join(",");
  return (
    `${accountsBase(dc)}/oauth/v2/auth` +
    `?scope=${encodeURIComponent(scope)}` +
    `&client_id=${encodeURIComponent(clientId)}` +
    `&response_type=code` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&access_type=offline`
  );
}

export async function exchangeCode(code: string): Promise<void> {
  const { clientId, clientSecret } = requireEnv();
  const redirectUri = process.env.ZOHO_REDIRECT_URI ?? "http://localhost:3001/api/sync/zoho/callback";
  const dc = process.env.ZOHO_DATA_CENTER ?? "com";

  const res = await fetch(`${accountsBase(dc)}/oauth/v2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const data = await res.json() as Record<string, unknown>;
  if (data["error"]) throw new Error(`Zoho OAuth error: ${data["error"]}`);

  const accessToken = data["access_token"] as string;
  const refreshToken = data["refresh_token"] as string;
  const expiresIn = (data["expires_in"] as number) ?? 3600;
  const tokenExpiresAt = new Date(Date.now() + expiresIn * 1000);

  await db
    .insert(zohoIntegrationTable)
    .values({ id: "singleton", accessToken, refreshToken, tokenExpiresAt, dataCenter: dc })
    .onConflictDoUpdate({
      target: zohoIntegrationTable.id,
      set: { accessToken, refreshToken, tokenExpiresAt, dataCenter: dc },
    });
}

export async function getValidToken(): Promise<{ token: string; dc: string }> {
  const { clientId, clientSecret } = requireEnv();
  const [row] = await db.select().from(zohoIntegrationTable).where(eq(zohoIntegrationTable.id, "singleton"));

  if (!row?.refreshToken) throw new Error("Zoho not connected — authorize via Settings.");

  const dc = row.dataCenter ?? "com";
  const bufferMs = 60_000;
  const now = Date.now();

  if (row.accessToken && row.tokenExpiresAt && row.tokenExpiresAt.getTime() - bufferMs > now) {
    return { token: row.accessToken, dc };
  }

  // Refresh
  const res = await fetch(`${accountsBase(dc)}/oauth/v2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: row.refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
    }),
  });
  const data = await res.json() as Record<string, unknown>;
  if (data["error"]) throw new Error(`Zoho token refresh failed: ${data["error"]}`);

  const accessToken = data["access_token"] as string;
  const expiresIn = (data["expires_in"] as number) ?? 3600;
  const tokenExpiresAt = new Date(now + expiresIn * 1000);

  await db
    .update(zohoIntegrationTable)
    .set({ accessToken, tokenExpiresAt })
    .where(eq(zohoIntegrationTable.id, "singleton"));

  return { token: accessToken, dc };
}

// ─── Zoho entity types ────────────────────────────────────────────────────────

export interface ZohoContact {
  id: string;
  First_Name: string | null;
  Last_Name: string;
  Email: string | null;
  Phone: string | null;
  Mobile: string | null;
  Account_Name: { id: string; name: string } | null;
  Mailing_Street: string | null;
  Mailing_City: string | null;
  Mailing_State: string | null;
  Mailing_Zip: string | null;
  Listings_per_year: number | null;
  Average_Order_Value: number | null;
  Territories: { id: string; name: string }[];
  Segment: string | null;
  Level: string | null;
  Modified_Time: string;
}

export interface ZohoTerritory {
  id: string;
  name: string;
  api_name: string;
  reporting_to: { id: string; name: string } | null;
}

const CONTACT_FIELDS = [
  "id",
  "First_Name",
  "Last_Name",
  "Email",
  "Phone",
  "Mobile",
  "Account_Name",
  "Mailing_Street",
  "Mailing_City",
  "Mailing_State",
  "Mailing_Zip",
  "Listings_per_year",
  "Average_Order_Value",
  "Territories",
  "Segment",
  "Level",
  "Modified_Time",
].join(",");

// ─── API calls ────────────────────────────────────────────────────────────────

export async function fetchZohoTerritories(): Promise<ZohoTerritory[]> {
  const { token, dc } = await getValidToken();
  const res = await fetch(`${apiBase(dc)}/settings/territories?per_page=200`, {
    headers: { Authorization: `Zoho-oauthtoken ${token}` },
  });
  if (!res.ok) throw new Error(`Zoho territories fetch failed: ${res.statusText}`);
  const data = await res.json() as { territories: ZohoTerritory[] };
  return data.territories ?? [];
}

export async function createZohoNote(
  zohoContactId: string,
  title: string,
  content: string
): Promise<void> {
  const { token, dc } = await getValidToken();
  const res = await fetch(`${apiBase(dc)}/Notes`, {
    method: "POST",
    headers: {
      Authorization: `Zoho-oauthtoken ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      data: [
        {
          Note_Title: title,
          Note_Content: content,
          Parent_Id: zohoContactId,
          $se_module: "Contacts",
        },
      ],
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { data?: { message?: string }[] };
    throw new Error(`Zoho note create failed: ${err.data?.[0]?.message ?? res.statusText}`);
  }
}

export async function updateZohoContact(
  zohoContactId: string,
  fields: {
    First_Name?: string;
    Last_Name?: string;
    Email?: string | null;
    Phone?: string | null;
    Listings_per_year?: number | null;
  }
): Promise<void> {
  const { token, dc } = await getValidToken();
  // Strip nulls — Zoho uses empty string to clear a field
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    data[k] = v ?? "";
  }
  const res = await fetch(`${apiBase(dc)}/Contacts/${zohoContactId}`, {
    method: "PUT",
    headers: {
      Authorization: `Zoho-oauthtoken ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ data: [data] }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { data?: { message?: string }[] };
    throw new Error(
      `Zoho contact update failed: ${err.data?.[0]?.message ?? res.statusText}`
    );
  }
}

export async function fetchAllContacts(): Promise<ZohoContact[]> {
  const { token, dc } = await getValidToken();
  const base = apiBase(dc);
  // Zoho allows page=N only for the first 2000 records.
  // Beyond that the response includes next_page_token which must replace page=N.
  const fieldsParam = encodeURIComponent(CONTACT_FIELDS);
  const results: ZohoContact[] = [];
  let nextPageToken: string | null = null;
  let pageNum = 1;

  while (true) {
    // Use the same field encoding that worked before; just swap page vs page_token.
    const pagination = nextPageToken
      ? `page_token=${encodeURIComponent(nextPageToken)}`
      : `page=${pageNum}`;
    const url = `${base}/Contacts?fields=${fieldsParam}&per_page=200&${pagination}`;

    const res = await fetch(url, {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
    });

    if (res.status === 204) break;
    if (!res.ok) {
      const err = await res.json().catch(() => ({})) as Record<string, unknown>;
      throw new Error(
        `Zoho Contacts fetch failed (page ${pageNum}): ${err["message"] ?? res.statusText}`
      );
    }

    const body = await res.json() as {
      data?: unknown;
      info?: { more_records?: boolean; next_page_token?: string };
    };

    // Guard: Zoho sometimes returns HTTP 200 with an error body where data is
    // an object, not an array. Only spread when it's actually a record array.
    if (Array.isArray(body.data)) {
      results.push(...(body.data as ZohoContact[]));
    } else if (body.data !== undefined) {
      // Non-array data means an API-level error — surface it clearly.
      const apiErr = body.data as Record<string, unknown>;
      throw new Error(`Zoho API error: ${apiErr["message"] ?? JSON.stringify(body.data)}`);
    }

    if (!body.info?.more_records) break;

    nextPageToken = body.info.next_page_token ?? null;
    if (!nextPageToken) pageNum++;
  }

  return results;
}
