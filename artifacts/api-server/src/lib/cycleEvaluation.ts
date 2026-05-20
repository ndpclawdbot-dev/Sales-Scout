import { db, prospectsTable, activitiesTable } from "@workspace/db";
import { eq, and, gte, inArray } from "drizzle-orm";

const CYCLE_THRESHOLDS: Record<number, number> = {
  1: 3,
  2: 2,
  3: 1,
};

const CYCLE_DURATION_WEEKS = 8;
const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

// Engagements that count toward retention
const QUALIFYING_OUTCOMES = ["connected", "text_reply", "email_reply"];

export async function evaluateCycles(): Promise<{
  evaluated: number;
  advanced: number;
  deactivated: number;
}> {
  const now = new Date();
  let evaluated = 0;
  let advanced = 0;
  let deactivated = 0;

  // Find all active prospects whose cycle has started and 8 weeks have elapsed
  const prospects = await db
    .select()
    .from(prospectsTable)
    .where(
      and(
        eq(prospectsTable.status, "active"),
        eq(prospectsTable.isActive, true)
      )
    );

  for (const prospect of prospects) {
    if (!prospect.cycleStartDate) continue;

    const cycleStartDate = new Date(prospect.cycleStartDate);
    const weeksElapsed =
      (now.getTime() - cycleStartDate.getTime()) / MS_PER_WEEK;

    if (weeksElapsed < CYCLE_DURATION_WEEKS) continue;

    evaluated++;

    // Count qualifying engagements since cycle started
    const activities = await db
      .select()
      .from(activitiesTable)
      .where(
        and(
          eq(activitiesTable.prospectId, prospect.id),
          gte(activitiesTable.completedAt, cycleStartDate)
        )
      );

    const engagementCount = activities.filter((a) =>
      QUALIFYING_OUTCOMES.includes(a.outcome ?? "")
    ).length;

    const threshold = CYCLE_THRESHOLDS[prospect.cycleNumber] ?? 1;

    if (engagementCount >= threshold) {
      // Advance to next cycle or stay on cycle 3
      const nextCycle = Math.min(prospect.cycleNumber + 1, 3);
      await db
        .update(prospectsTable)
        .set({
          cycleNumber: nextCycle,
          cycleStartDate: now,
          engagementCountThisCycle: 0,
          cycleEvaluatedAt: now,
        })
        .where(eq(prospectsTable.id, prospect.id));
      advanced++;
    } else {
      // Below threshold — move to inactive
      await db
        .update(prospectsTable)
        .set({
          status: "inactive",
          isActive: false,
          cycleEvaluatedAt: now,
        })
        .where(eq(prospectsTable.id, prospect.id));
      deactivated++;
    }
  }

  return { evaluated, advanced, deactivated };
}

// Call this when a prospect has their first connected call
export async function startCycle(prospectId: number): Promise<void> {
  const prospect = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, prospectId))
    .then((rows) => rows[0]);

  if (!prospect || prospect.cycleStartDate) return; // already started

  await db
    .update(prospectsTable)
    .set({ cycleStartDate: new Date() })
    .where(eq(prospectsTable.id, prospectId));
}

// Re-engage an inactive prospect
export async function reEngageProspect(prospectId: number): Promise<void> {
  await db
    .update(prospectsTable)
    .set({
      status: "active",
      isActive: true,
      cycleNumber: 1,
      cycleStartDate: null,
      cycleEvaluatedAt: null,
      engagementCountThisCycle: 0,
    })
    .where(eq(prospectsTable.id, prospectId));
}