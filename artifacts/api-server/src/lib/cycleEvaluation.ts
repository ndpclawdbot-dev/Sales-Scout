import { db, prospectsTable, activitiesTable } from "@workspace/db";
import { eq, and, gte, inArray, isNotNull } from "drizzle-orm";

const CYCLE_THRESHOLDS: Record<number, number> = {
  1: 3,
  2: 2,
  3: 1,
};

const CYCLE_DURATION_WEEKS = 8;
const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Decision Maker cadence: 4 weeks total, advances every 7 days.
// If a DM reaches week > DM_MAX_WEEKS without a meeting booked, they're dropped.
const DM_MAX_WEEKS = 4;
const DM_ADVANCE_AFTER_DAYS = 7;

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

// ---------------------------------------------------------------------------
// Decision Maker cycle evaluation
// ---------------------------------------------------------------------------
// Decision Makers follow a separate 4-week cadence. Each week advances every
// 7 days from dmWeekStartedAt. Channels by week: 1 & 3 = call/text, 2 & 4 = email.
// If a DM reaches week > DM_MAX_WEEKS without a booked meeting, they're marked
// "unresponsive" and removed from the active cycle.
export async function evaluateDecisionMakers(): Promise<{
  evaluated: number;
  advanced: number;
  droppedUnresponsive: number;
}> {
  const now = new Date();
  let evaluated = 0;
  let advanced = 0;
  let droppedUnresponsive = 0;

  const dms = await db
    .select()
    .from(prospectsTable)
    .where(
      and(
        eq(prospectsTable.track, "decision_maker"),
        eq(prospectsTable.status, "active"),
        eq(prospectsTable.isActive, true),
        isNotNull(prospectsTable.dmWeek),
        isNotNull(prospectsTable.dmWeekStartedAt)
      )
    );

  for (const dm of dms) {
    if (dm.conversionType === "meeting_booked") continue;
    if (dm.dmWeek === null || dm.dmWeekStartedAt === null) continue;

    const startedAt = new Date(dm.dmWeekStartedAt);
    const daysElapsed = (now.getTime() - startedAt.getTime()) / MS_PER_DAY;
    if (daysElapsed < DM_ADVANCE_AFTER_DAYS) continue;

    evaluated++;
    const nextWeek = dm.dmWeek + 1;

    if (nextWeek > DM_MAX_WEEKS) {
      await db
        .update(prospectsTable)
        .set({
          status: "unresponsive",
          isActive: false,
          cycleEvaluatedAt: now,
        })
        .where(eq(prospectsTable.id, dm.id));
      droppedUnresponsive++;
    } else {
      await db
        .update(prospectsTable)
        .set({
          dmWeek: nextWeek,
          dmWeekStartedAt: now,
        })
        .where(eq(prospectsTable.id, dm.id));
      advanced++;
    }
  }

  return { evaluated, advanced, droppedUnresponsive };
}

// Initialize a prospect into the Decision Maker cycle.
export async function startDecisionMakerCycle(prospectId: number): Promise<void> {
  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, prospectId));

  if (!prospect) return;
  if (prospect.track !== "decision_maker") return;
  if (prospect.dmWeek !== null) return;

  await db
    .update(prospectsTable)
    .set({ dmWeek: 1, dmWeekStartedAt: new Date() })
    .where(eq(prospectsTable.id, prospectId));
}

// Reset / re-engage a Decision Maker into a fresh cycle.
export async function reEngageDecisionMaker(prospectId: number): Promise<void> {
  await db
    .update(prospectsTable)
    .set({
      status: "active",
      isActive: true,
      dmWeek: 1,
      dmWeekStartedAt: new Date(),
      cycleEvaluatedAt: null,
    })
    .where(eq(prospectsTable.id, prospectId));
}

// Channel a Decision Maker should be touched on for a given week.
export function decisionMakerChannelForWeek(
  week: number | null
): "call" | "text" | "email" | null {
  if (week === null || week < 1 || week > DM_MAX_WEEKS) return null;
  if (week === 1) return "call";
  if (week === 2) return "email";
  if (week === 3) return "text";
  if (week === 4) return "email";
  return null;
}
