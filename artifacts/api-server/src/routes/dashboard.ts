import { Router, type IRouter } from "express";
import { db, prospectsTable, activitiesTable } from "@workspace/db";
import { sql, gte, desc } from "drizzle-orm";

const router: IRouter = Router();

router.get("/dashboard/stats", async (req, res): Promise<void> => {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [totals] = await db
    .select({
      totalProspects: sql<number>`count(*)::int`,
      totalPipelineValue: sql<number>`coalesce(sum(case when status not in ('won','lost') then deal_value::numeric else 0 end), 0)`,
      wonDealsValue: sql<number>`coalesce(sum(case when status = 'won' then deal_value::numeric else 0 end), 0)`,
    })
    .from(prospectsTable);

  const [weeklyActivities] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(activitiesTable)
    .where(gte(activitiesTable.createdAt, weekAgo));

  const pipeline = await db
    .select({
      status: prospectsTable.status,
      count: sql<number>`count(*)::int`,
      totalValue: sql<number>`coalesce(sum(deal_value::numeric), 0)`,
    })
    .from(prospectsTable)
    .groupBy(prospectsTable.status);

  const recentActivityRows = await db
    .select({
      id: activitiesTable.id,
      type: activitiesTable.type,
      subject: activitiesTable.subject,
      prospectId: activitiesTable.prospectId,
      createdAt: activitiesTable.createdAt,
    })
    .from(activitiesTable)
    .orderBy(desc(activitiesTable.createdAt))
    .limit(10);

  const prospectIds = [...new Set(recentActivityRows.map((a) => a.prospectId))];
  let prospectMap: Record<number, string> = {};

  if (prospectIds.length > 0) {
    const prospects = await db
      .select({ id: prospectsTable.id, name: prospectsTable.name })
      .from(prospectsTable)
      .where(sql`${prospectsTable.id} = any(${sql.raw(`ARRAY[${prospectIds.join(",")}]::int[]`)})`);
    prospectMap = Object.fromEntries(prospects.map((p) => [p.id, p.name]));
  }

  const recentActivities = recentActivityRows.map((a) => ({
    id: a.id,
    type: a.type,
    subject: a.subject,
    prospectName: prospectMap[a.prospectId] ?? "Unknown",
    createdAt: a.createdAt.toISOString(),
  }));

  res.json({
    totalProspects: totals?.totalProspects ?? 0,
    totalPipelineValue: Number(totals?.totalPipelineValue ?? 0),
    activitiesThisWeek: weeklyActivities?.count ?? 0,
    wonDealsValue: Number(totals?.wonDealsValue ?? 0),
    pipeline: pipeline.map((p) => ({
      status: p.status,
      count: p.count,
      totalValue: Number(p.totalValue),
    })),
    recentActivities,
  });
});

export default router;
