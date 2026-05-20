import { Router, type IRouter } from "express";
import { eq, isNotNull } from "drizzle-orm";
import {
  db,
  zohoIntegrationTable,
  prospectsTable,
  territoriesTable,
  type TerritoryMapping,
} from "@workspace/db";
import {
  getAuthUrl,
  exchangeCode,
  getValidToken,
  fetchZohoTerritories,
  fetchAllContacts,
  type ZohoContact,
} from "../lib/zoho";

const router: IRouter = Router();

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function getIntegration() {
  const [row] = await db.select().from(zohoIntegrationTable).where(eq(zohoIntegrationTable.id, "singleton"));
  return row ?? null;
}

function deriveTrack(c: ZohoContact): "decision_maker" | "top_agent" | "under_15" {
  if (c.Segment === "Broker") return "decision_maker";
  if (c.Listings_per_year != null && c.Listings_per_year >= 15) return "top_agent";
  return "under_15";
}

function buildAddress(c: ZohoContact): string | null {
  const parts = [c.Mailing_Street, c.Mailing_City, c.Mailing_State, c.Mailing_Zip].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

function findOurTerritoryId(
  contact: ZohoContact,
  zohoToOurs: Record<string, number> // zohoTerritoryId → our DB territoryId
): number | null {
  for (const t of contact.Territories ?? []) {
    const ourId = zohoToOurs[t.id];
    if (ourId) return ourId;
  }
  return null;
}

// ─── GET /api/sync/status ─────────────────────────────────────────────────────

router.get("/sync/status", async (_req, res): Promise<void> => {
  const row = await getIntegration();
  const connected = !!(row?.refreshToken);
  res.json({
    connected,
    lastSyncAt: row?.lastSyncAt?.toISOString() ?? null,
    lastSyncStatus: row?.lastSyncStatus ?? null,
    lastSyncMessage: row?.lastSyncMessage ?? null,
    lastSyncCount: row?.lastSyncCount ?? null,
    territoryMapping: row?.territoryMapping ?? {},
    dataCenter: row?.dataCenter ?? (process.env.ZOHO_DATA_CENTER ?? "com"),
  });
});

// ─── GET /api/sync/zoho/auth-url ─────────────────────────────────────────────

router.get("/sync/zoho/auth-url", (_req, res): void => {
  try {
    const url = getAuthUrl();
    res.json({ url });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ─── GET /api/sync/zoho/callback ─────────────────────────────────────────────
// Zoho redirects here after authorization.

router.get("/sync/zoho/callback", async (req, res): Promise<void> => {
  const code = req.query["code"] as string | undefined;
  const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:5173";

  if (!code) {
    res.redirect(`${frontendUrl}/settings?zoho=error&msg=${encodeURIComponent("No authorization code returned")}`);
    return;
  }

  try {
    await exchangeCode(code);
    res.redirect(`${frontendUrl}/settings?zoho=connected`);
  } catch (err: unknown) {
    const msg = (err as Error).message;
    res.redirect(`${frontendUrl}/settings?zoho=error&msg=${encodeURIComponent(msg)}`);
  }
});

// ─── GET /api/sync/zoho/territories ──────────────────────────────────────────
// Returns available Zoho territories so the frontend can build the mapping UI.

router.get("/sync/zoho/territories", async (_req, res): Promise<void> => {
  try {
    const territories = await fetchZohoTerritories();
    // Exclude the root org territory and umbrella (those with null or root reporting_to)
    const working = territories.filter((t) => t.reporting_to !== null);
    res.json(working);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ─── PATCH /api/sync/zoho/territory-mapping ───────────────────────────────────
// Body: { mapping: { "1": "zohoTerritoryId", "2": "...", ... } }

router.patch("/sync/zoho/territory-mapping", async (req, res): Promise<void> => {
  const { mapping } = req.body as { mapping?: TerritoryMapping };
  if (!mapping || typeof mapping !== "object") {
    res.status(400).json({ error: "mapping object required" });
    return;
  }

  await db
    .insert(zohoIntegrationTable)
    .values({ id: "singleton", territoryMapping: mapping })
    .onConflictDoUpdate({ target: zohoIntegrationTable.id, set: { territoryMapping: mapping } });

  res.json({ ok: true, mapping });
});

// ─── DELETE /api/sync/zoho/disconnect ────────────────────────────────────────

router.delete("/sync/zoho/disconnect", async (_req, res): Promise<void> => {
  await db
    .update(zohoIntegrationTable)
    .set({ accessToken: null, refreshToken: null, tokenExpiresAt: null })
    .where(eq(zohoIntegrationTable.id, "singleton"));
  res.json({ ok: true });
});

// ─── POST /api/sync/zoho/pull ─────────────────────────────────────────────────
// Pulls all Zoho contacts in mapped territories and upserts into prospects.

router.post("/sync/zoho/pull", async (_req, res): Promise<void> => {
  // Mark sync as running
  await db
    .insert(zohoIntegrationTable)
    .values({ id: "singleton", lastSyncStatus: "running", lastSyncMessage: null })
    .onConflictDoUpdate({
      target: zohoIntegrationTable.id,
      set: { lastSyncStatus: "running", lastSyncMessage: null },
    });

  try {
    const integration = await getIntegration();
    const mapping = (integration?.territoryMapping ?? {}) as TerritoryMapping;

    // Build reverse map: zohoTerritoryId → our DB territoryId (number)
    const zohoToOurs: Record<string, number> = {};
    for (const [ourId, zohoId] of Object.entries(mapping)) {
      if (zohoId) zohoToOurs[zohoId] = parseInt(ourId);
    }

    const hasMappings = Object.keys(zohoToOurs).length > 0;

    // Fetch all contacts from Zoho
    const contacts = await fetchAllContacts();

    // Filter to contacts in our mapped territories (or all if no mapping set)
    const relevant = hasMappings
      ? contacts.filter((c) => c.Territories?.some((t) => zohoToOurs[t.id]))
      : contacts;

    if (relevant.length === 0) {
      await db
        .update(zohoIntegrationTable)
        .set({
          lastSyncAt: new Date(),
          lastSyncStatus: "success",
          lastSyncCount: 0,
          lastSyncMessage: hasMappings
            ? "No Zoho contacts found in your mapped territories"
            : "No territory mapping set — no contacts to import",
        })
        .where(eq(zohoIntegrationTable.id, "singleton"));

      res.json({ synced: 0, message: "No contacts to import" });
      return;
    }

    // Upsert each contact — new contacts land in "pool" (not active rotation)
    // Existing contacts: only CRM identity fields are updated; status/sprint/cycle preserved
    let syncedCount = 0;
    for (const contact of relevant) {
      const track = deriveTrack(contact);
      const territoryId = findOurTerritoryId(contact, zohoToOurs);
      const officeAddress = buildAddress(contact);
      const phone = contact.Phone ?? contact.Mobile ?? null;
      const brokerage = contact.Account_Name?.name ?? null;
      const avgPricePoint = contact.Average_Order_Value
        ? String(contact.Average_Order_Value)
        : null;

      await db
        .insert(prospectsTable)
        .values({
          zohoId: contact.id,
          firstName: contact.First_Name ?? "",
          lastName: contact.Last_Name,
          email: contact.Email,
          phone,
          brokerage,
          officeAddress,
          territoryId,
          track,
          listingsPerYear: contact.Listings_per_year,
          avgPricePoint,
          tier: 1,
          sprintStep: 1,
          cycleNumber: 1,
          cycleStartWeek: 0,
          status: "pool",   // must be manually activated before appearing in Daily List
          isActive: false,
        })
        .onConflictDoUpdate({
          target: prospectsTable.zohoId,
          set: {
            // Zoho is authoritative for contact identity & CRM data only.
            // Activation state (status, isActive, tier, sprint, cycle) is never overwritten.
            firstName: contact.First_Name ?? "",
            lastName: contact.Last_Name,
            email: contact.Email,
            phone,
            brokerage,
            officeAddress,
            territoryId,
            track,
            listingsPerYear: contact.Listings_per_year,
            avgPricePoint,
          },
        });

      syncedCount++;
    }

    await db
      .update(zohoIntegrationTable)
      .set({
        lastSyncAt: new Date(),
        lastSyncStatus: "success",
        lastSyncCount: syncedCount,
        lastSyncMessage: `Synced ${syncedCount} contact${syncedCount !== 1 ? "s" : ""} from Zoho`,
      })
      .where(eq(zohoIntegrationTable.id, "singleton"));

    res.json({ synced: syncedCount });
  } catch (err: unknown) {
    const message = (err as Error).message;
    await db
      .update(zohoIntegrationTable)
      .set({ lastSyncStatus: "error", lastSyncMessage: message })
      .where(eq(zohoIntegrationTable.id, "singleton"));
    res.status(500).json({ error: message });
  }
});

// ─── POST /api/sync/zoho/reset-pool ──────────────────────────────────────────
// Resets all Zoho-imported contacts back to pool status.
// Safe to re-run: only affects rows with a zohoId.

router.post("/sync/zoho/reset-pool", async (_req, res): Promise<void> => {
  try {
    const updated = await db
      .update(prospectsTable)
      .set({ status: "pool", isActive: false, sprintStartedAt: null, cycleStartWeek: 0 })
      .where(isNotNull(prospectsTable.zohoId))
      .returning({ id: prospectsTable.id });

    res.json({ ok: true, reset: updated.length });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ─── POST /api/sync/zoho/sync-territory-names ─────────────────────────────────
// Reads the saved territory mapping, fetches Zoho territory names, and updates
// each local territory's displayName to the real city/region name.

router.post("/sync/zoho/sync-territory-names", async (_req, res): Promise<void> => {
  const integration = await getIntegration();
  if (!integration?.territoryMapping) {
    res.status(400).json({ error: "No territory mapping saved yet." });
    return;
  }

  const mapping = integration.territoryMapping as TerritoryMapping;
  if (Object.keys(mapping).length === 0) {
    res.status(400).json({ error: "Territory mapping is empty." });
    return;
  }

  try {
    const zohoTerritories = await fetchZohoTerritories();
    const zohoById = Object.fromEntries(zohoTerritories.map((t) => [t.id, t]));

    let updated = 0;
    for (const [ourIdStr, zohoId] of Object.entries(mapping)) {
      if (!zohoId) continue;
      const zohoTerritory = zohoById[zohoId];
      if (!zohoTerritory) continue;

      const ourId = parseInt(ourIdStr);
      // Strip numeric prefix like "1034 - " → "Orlando"
      const displayName = zohoTerritory.name.replace(/^\d+\s*[-–]\s*/, "").trim();

      await db
        .update(territoriesTable)
        .set({ displayName })
        .where(eq(territoriesTable.id, ourId));

      updated++;
    }

    res.json({ ok: true, updated });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

export default router;
