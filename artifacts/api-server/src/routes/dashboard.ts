import { Router, type IRouter } from "express";
import { db, prospectsTable, activitiesTable, territoriesTable, engagementsTable } from "@workspace/db";
import { sql, eq, desc, and } from "drizzle-orm";
import { getOrCreateRotationState, getChannelForTerritory } from "./territories";

const router: IRouter = Router();

router.get("/dashboard/stats", async (_req, res): Promise<void> => {
  const rotationState = await getOrCreateRotationState();
  const territories = await db.select().from(territoriesTable);

  // Active prospects per territory, broken down by track
  const territoryStats = await Promise.all(
    territories.map(async (territory) => {
      const rows = await db
        .select({
          track: prospectsTable.track,
          count: sql<number>`count(*)::int`,
          cycleNumber: prospectsTable.cycleNumber,
        })
        .from(prospectsTable)
        .where(
          and(
            eq(prospectsTable.territoryId, territory.id),
            eq(prospectsTable.isActive, true),
            eq(prospectsTable.status, "active")
          )
        )
        .groupBy(prospectsTable.track, prospectsTable.cycleNumber);

      const byTrack = { decision_maker: 0, top_agent: 0, under_15: 0 };
      const byCycle = { 1: 0, 2: 0, 3: 0 };
      let total = 0;

      for (const row of rows) {
        byTrack[row.track] = (byTrack[row.track] ?? 0) + row.count;
        const c = row.cycleNumber as 1 | 2 | 3;
        byCycle[c] = (byCycle[c] ?? 0) + row.count;
        total += row.count;
      }

      // Engagement rate: prospects with at least 1 engagement this cycle / total
      const [engagedRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(prospectsTable)
        .where(
          and(
            eq(prospectsTable.territoryId, territory.id),
            eq(prospectsTable.isActive, true),
            sql`${prospectsTable.engagementCountThisCycle} > 0`
          )
        );

      const engaged = engagedRow?.count ?? 0;

      // Conversions
      const [convRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(prospectsTable)
        .where(
          and(
            eq(prospectsTable.territoryId, territory.id),
            eq(prospectsTable.status, "converted")
          )
        );

      const [shootRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(prospectsTable)
        .where(
          and(
            eq(prospectsTable.territoryId, territory.id),
            eq(prospectsTable.conversionType, "shoot_booked")
          )
        );

      const [meetingRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(prospectsTable)
        .where(
          and(
            eq(prospectsTable.territoryId, territory.id),
            eq(prospectsTable.conversionType, "meeting_booked")
          )
        );

      return {
        territory: {
          id: territory.id,
          name: territory.name,
          displayName: territory.displayName,
          currentChannel: getChannelForTerritory(
            territory.phaseOffset,
            rotationState.currentWeekNumber
          ),
        },
        totalActive: total,
        byTrack,
        byCycle,
        engagementRate: total > 0 ? Math.round((engaged / total) * 100) : 0,
        conversions: convRow?.count ?? 0,
        shootsBooked: shootRow?.count ?? 0,
        meetingsBooked: meetingRow?.count ?? 0,
      };
    })
  );

  // Global totals
  const [totals] = await db
    .select({
      totalActive: sql<number>`count(case when is_active = true and status = 'active' then 1 end)::int`,
      totalRemoved: sql<number>`count(case when status = 'removed' then 1 end)::int`,
      totalConverted: sql<number>`count(case when status = 'converted' then 1 end)::int`,
      totalDisqualified: sql<number>`count(case when status = 'disqualified' then 1 end)::int`,
    })
    .from(prospectsTable);

  // Recent activities with prospect name
  const recentActivities = await db
    .select({
      id: activitiesTable.id,
      kind: activitiesTable.kind,
      outcome: activitiesTable.outcome,
      subject: activitiesTable.subject,
      notes: activitiesTable.notes,
      prospectId: activitiesTable.prospectId,
      prospectFirstName: prospectsTable.firstName,
      prospectLastName: prospectsTable.lastName,
      createdAt: activitiesTable.createdAt,
    })
    .from(activitiesTable)
    .leftJoin(prospectsTable, eq(activitiesTable.prospectId, prospectsTable.id))
    .orderBy(desc(activitiesTable.createdAt))
    .limit(10);

  res.json({
    rotationState: {
      currentWeekNumber: rotationState.currentWeekNumber,
      rotationStartDate: rotationState.rotationStartDate,
    },
    territories: territoryStats,
    totals: {
      active: totals?.totalActive ?? 0,
      removed: totals?.totalRemoved ?? 0,
      converted: totals?.totalConverted ?? 0,
      disqualified: totals?.totalDisqualified ?? 0,
    },
    recentActivities: recentActivities.map((a) => ({
      id: a.id,
      kind: a.kind,
      outcome: a.outcome,
      subject: a.subject,
      notes: a.notes,
      prospectId: a.prospectId,
      prospectName: a.prospectFirstName
        ? `${a.prospectFirstName} ${a.prospectLastName}`
        : "Unknown",
      createdAt: a.createdAt.toISOString(),
    })),
  });
});

export default router;
