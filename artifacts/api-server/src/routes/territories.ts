import { Router, type IRouter } from "express";
import { eq, count } from "drizzle-orm";
import { z } from "zod";
import { db, territoriesTable, rotationStateTable, prospectsTable } from "@workspace/db";

const router: IRouter = Router();

const CHANNELS = ["calls", "texts", "emails", "off"] as const;
type Channel = (typeof CHANNELS)[number];

function getChannelForTerritory(phaseOffset: number, currentWeekNumber: number): Channel {
  return CHANNELS[(currentWeekNumber + phaseOffset) % 4];
}

async function getOrCreateRotationState() {
  const [state] = await db.select().from(rotationStateTable).where(eq(rotationStateTable.id, 1));
  if (state) {
    // One-time correction: rotation always starts at week 1, never week 0
    if (state.currentWeekNumber === 0) {
      const [updated] = await db
        .update(rotationStateTable)
        .set({ currentWeekNumber: 1 })
        .where(eq(rotationStateTable.id, 1))
        .returning();
      return updated!;
    }
    return state;
  }
  const today = new Date().toISOString().split("T")[0];
  const [created] = await db
    .insert(rotationStateTable)
    .values({ rotationStartDate: today!, currentWeekNumber: 1 })
    .returning();
  return created!;
}

async function getOrSeedTerritories() {
  const existing = await db.select().from(territoriesTable);
  if (existing.length > 0) return existing;
  const seeds = [
    { name: "A", displayName: "Territory A", phaseOffset: 0 },
    { name: "B", displayName: "Territory B", phaseOffset: 1 },
    { name: "C", displayName: "Territory C", phaseOffset: 2 },
    { name: "D", displayName: "Territory D", phaseOffset: 3 },
  ];
  return db.insert(territoriesTable).values(seeds).returning();
}

// GET /territories — list all territories with current channel
router.get("/territories", async (_req, res): Promise<void> => {
  const [territories, rotationState] = await Promise.all([
    getOrSeedTerritories(),
    getOrCreateRotationState(),
  ]);
  res.json(
    territories.map((t) => ({
      ...t,
      currentChannel: getChannelForTerritory(t.phaseOffset, rotationState.currentWeekNumber),
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }))
  );
});

// PATCH /territories/:id — update display name and/or phaseOffset
router.patch("/territories/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const parsed = z.object({
    displayName: z.string().min(1).optional(),
    phaseOffset: z.number().int().min(0).max(3).optional(),
  }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  if (!parsed.data.displayName && parsed.data.phaseOffset === undefined) {
    res.status(400).json({ error: "Nothing to update" }); return;
  }

  const [territory] = await db
    .update(territoriesTable)
    .set({
      ...(parsed.data.displayName ? { displayName: parsed.data.displayName } : {}),
      ...(parsed.data.phaseOffset !== undefined ? { phaseOffset: parsed.data.phaseOffset } : {}),
    })
    .where(eq(territoriesTable.id, id))
    .returning();

  if (!territory) { res.status(404).json({ error: "Territory not found" }); return; }

  const rotationState = await getOrCreateRotationState();
  res.json({
    ...territory,
    currentChannel: getChannelForTerritory(territory.phaseOffset, rotationState.currentWeekNumber),
    createdAt: territory.createdAt.toISOString(),
    updatedAt: territory.updatedAt.toISOString(),
  });
});

// POST /territories — create a new territory
router.post("/territories", async (req, res): Promise<void> => {
  const parsed = z.object({
    displayName: z.string().min(1),
    phaseOffset: z.number().int().min(0).max(3).optional(),
  }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const existing = await db.select().from(territoriesTable);
  const phaseOffset = parsed.data.phaseOffset ?? existing.length % 4;
  // Auto-name: next unused letter A-Z, then fallback to number
  const usedNames = new Set(existing.map((t) => t.name));
  let name = "";
  for (let i = 0; i < 26; i++) {
    const candidate = String.fromCharCode(65 + i);
    if (!usedNames.has(candidate)) { name = candidate; break; }
  }
  if (!name) name = String(existing.length + 1);

  const [territory] = await db
    .insert(territoriesTable)
    .values({ name, displayName: parsed.data.displayName, phaseOffset })
    .returning();

  const rotationState = await getOrCreateRotationState();
  res.status(201).json({
    ...territory!,
    currentChannel: getChannelForTerritory(territory!.phaseOffset, rotationState.currentWeekNumber),
    createdAt: territory!.createdAt.toISOString(),
    updatedAt: territory!.updatedAt.toISOString(),
  });
});

// DELETE /territories/:id — delete territory if no prospects remain
router.delete("/territories/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [{ value: prospectCount }] = await db
    .select({ value: count() })
    .from(prospectsTable)
    .where(eq(prospectsTable.territoryId, id));

  if (prospectCount > 0) {
    res.status(400).json({
      error: `Cannot delete: ${prospectCount} prospect${prospectCount !== 1 ? "s" : ""} are assigned to this territory. Reassign or remove them first.`,
    });
    return;
  }

  await db.delete(territoriesTable).where(eq(territoriesTable.id, id));
  res.status(204).send();
});

export { getOrCreateRotationState, getOrSeedTerritories, getChannelForTerritory };
export default router;
