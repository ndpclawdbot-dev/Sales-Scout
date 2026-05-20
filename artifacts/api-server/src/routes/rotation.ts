import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, rotationStateTable, prospectsTable } from "@workspace/db";
import { getOrCreateRotationState, getOrSeedTerritories, getChannelForTerritory } from "./territories";

const router: IRouter = Router();

// GET /rotation — current rotation state with territory channels
router.get("/rotation", async (_req, res): Promise<void> => {
  const [rotationState, territories] = await Promise.all([
    getOrCreateRotationState(),
    getOrSeedTerritories(),
  ]);

  res.json({
    ...rotationState,
    territories: territories.map((t) => ({
      ...t,
      currentChannel: getChannelForTerritory(t.phaseOffset, rotationState.currentWeekNumber),
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
  });
});

// POST /rotation/advance — advance to next week, evaluate cycle completions
router.post("/rotation/advance", async (_req, res): Promise<void> => {
  const rotationState = await getOrCreateRotationState();
  const newWeekNumber = rotationState.currentWeekNumber + 1;

  await db
    .update(rotationStateTable)
    .set({ currentWeekNumber: newWeekNumber })
    .where(eq(rotationStateTable.id, 1));

  // Evaluate prospects who completed their 8-week cycle
  const allActive = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.isActive, true));

  for (const prospect of allActive) {
    if (prospect.tier !== 2) continue;
    const cycleWeek = newWeekNumber - prospect.cycleStartWeek + 1;
    if (cycleWeek < 9) continue; // cycle not yet complete

    const threshold = prospect.cycleNumber === 1 ? 3 : prospect.cycleNumber === 2 ? 2 : 1;
    const meetsThreshold = prospect.engagementCountThisCycle >= threshold;

    if (meetsThreshold && prospect.cycleNumber < 3) {
      // Advance to next cycle
      await db
        .update(prospectsTable)
        .set({
          cycleNumber: prospect.cycleNumber + 1,
          cycleStartWeek: newWeekNumber,
          engagementCountThisCycle: 0,
        })
        .where(eq(prospectsTable.id, prospect.id));
    } else if (!meetsThreshold || prospect.cycleNumber >= 3) {
      // Remove from rotation
      await db
        .update(prospectsTable)
        .set({ isActive: false, status: "removed" })
        .where(eq(prospectsTable.id, prospect.id));
    }
  }

  const [updated, territories] = await Promise.all([
    getOrCreateRotationState(),
    getOrSeedTerritories(),
  ]);

  res.json({
    ...updated,
    territories: territories.map((t) => ({
      ...t,
      currentChannel: getChannelForTerritory(t.phaseOffset, updated.currentWeekNumber),
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
  });
});

export default router;
