import { Router, type IRouter } from "express";
import { eq, and, ilike, desc, asc, or, sql, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  reEngageProspect,
  startDecisionMakerCycle,
  reEngageDecisionMaker,
  decisionMakerChannelForWeek,
} from "../lib/cycleEvaluation";
import {
  db,
  prospectsTable,
  territoriesTable,
  engagementsTable,
  activitiesTable,
} from "@workspace/db";
import { getOrCreateRotationState, getChannelForTerritory } from "./territories";
import { updateZohoContact } from "../lib/zoho";

const router: IRouter = Router();

const SPRINT_ACTIONS = ["call", "call", "text", "email", "social"] as const;

function computeTodayAction(
  tier: number,
  sprintStep: number,
  phaseOffset: number | null,
  currentWeekNumber: number,
  track: string,
  dmWeek: number | null
): string | null {
  // Decision Makers follow their own 4-week cadence, independent of territory rotation.
  if (track === "decision_maker") {
    if (tier === 1) {
      return SPRINT_ACTIONS[Math.min(sprintStep - 1, 4)] ?? null;
    }
    return decisionMakerChannelForWeek(dmWeek);
  }
  if (tier === 1) {
    return SPRINT_ACTIONS[Math.min(sprintStep - 1, 4)] ?? null;
  }
  if (phaseOffset === null) return null;
  const channels = ["call", "text", "email", null];
  return channels[(currentWeekNumber + phaseOffset) % 4] ?? null;
}

function formatProspect(p: typeof prospectsTable.$inferSelect) {
  return {
    ...p,
    engagementScore: p.engagementScore ? parseFloat(p.engagementScore) : 0,
    avgPricePoint: p.avgPricePoint ? parseFloat(p.avgPricePoint) : null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    sprintStartedAt: p.sprintStartedAt?.toISOString() ?? null,
    sprintCompletedAt: p.sprintCompletedAt?.toISOString() ?? null,
    convertedAt: p.convertedAt?.toISOString() ?? null,
    dmWeekStartedAt: p.dmWeekStartedAt?.toISOString() ?? null,
  };
}

// GET /prospects/daily — the primary daily action list
router.get("/prospects/daily", async (_req, res): Promise<void> => {
  const rotationState = await getOrCreateRotationState();

  // Hard filter: only contacts explicitly activated into rotation (both guards required)
  const rows = await db
    .select({ prospect: prospectsTable, territory: territoriesTable })
    .from(prospectsTable)
    .leftJoin(territoriesTable, eq(prospectsTable.territoryId, territoriesTable.id))
    .where(and(eq(prospectsTable.isActive, true), eq(prospectsTable.status, "active")))
    .orderBy(
      desc(prospectsTable.isPriority),
      desc(prospectsTable.engagementScore),
      desc(prospectsTable.listingsPerYear),
      asc(prospectsTable.lastName)
    );

  const daily = rows
    .map(({ prospect, territory }) => {
      const todayAction = computeTodayAction(
        prospect.tier,
        prospect.sprintStep,
        territory?.phaseOffset ?? null,
        rotationState.currentWeekNumber,
        prospect.track,
        prospect.dmWeek
      );
      const cycleWeek =
        prospect.tier === 2 && prospect.track !== "decision_maker"
          ? rotationState.currentWeekNumber - prospect.cycleStartWeek + 1
          : null;
      return {
        ...formatProspect(prospect),
        territory: territory
          ? {
              id: territory.id,
              name: territory.name,
              displayName: territory.displayName,
              currentChannel: getChannelForTerritory(
                territory.phaseOffset,
                rotationState.currentWeekNumber
              ),
            }
          : null,
        todayAction,
        cycleWeek,
      };
    })
    .filter((p) => p.todayAction !== null)
    .slice(0, 25);

  res.json(daily);
});

// GET /prospects — paginated prospects with filters
router.get("/prospects", async (req, res): Promise<void> => {
  const parsed = z
    .object({
      search: z.string().optional(),
      track: z.enum(["decision_maker", "top_agent", "under_15"]).optional(),
      status: z.enum(["pool", "active", "inactive", "removed", "converted", "disqualified", "unresponsive"]).optional(),
      territoryId: z.coerce.number().optional(),
      tier: z.coerce.number().optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    })
    .safeParse(req.query);

  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const { search, track, status, territoryId, tier, page, limit } = parsed.data;
  const conditions = [];

  if (search) {
    conditions.push(
      or(
        ilike(prospectsTable.firstName, `%${search}%`),
        ilike(prospectsTable.lastName, `%${search}%`),
        ilike(prospectsTable.brokerage, `%${search}%`)
      )
    );
  }
  if (track) conditions.push(eq(prospectsTable.track, track));
  if (status) conditions.push(eq(prospectsTable.status, status));
  if (territoryId) conditions.push(eq(prospectsTable.territoryId, territoryId));
  if (tier) conditions.push(eq(prospectsTable.tier, tier));

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  try {
    const [countRow, rows, rotationState] = await Promise.all([
      // Cast to int: pg driver returns COUNT as a string (bigint), ::int ensures a JS number
      db.select({ total: sql<number>`count(*)::int` }).from(prospectsTable).where(where),
      db
        .select({ prospect: prospectsTable, territory: territoriesTable })
        .from(prospectsTable)
        .leftJoin(territoriesTable, eq(prospectsTable.territoryId, territoriesTable.id))
        .where(where)
        .orderBy(desc(prospectsTable.isPriority), desc(prospectsTable.updatedAt))
        .limit(limit)
        .offset((page - 1) * limit),
      getOrCreateRotationState(),
    ]);

    const total = countRow[0]?.total ?? 0;

    res.json({
      data: rows.map(({ prospect, territory }) => ({
        ...formatProspect(prospect),
        territory: territory
          ? {
              id: territory.id,
              name: territory.name,
              displayName: territory.displayName,
              currentChannel: getChannelForTerritory(
                territory.phaseOffset,
                rotationState.currentWeekNumber
              ),
            }
          : null,
        cycleWeek:
          prospect.tier === 2
            ? rotationState.currentWeekNumber - prospect.cycleStartWeek + 1
            : null,
      })),
      total,
      page,
      pageSize: limit,
    });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// POST /prospects — create a new prospect
router.post("/prospects", async (req, res): Promise<void> => {
  const parsed = z
    .object({
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      email: z.string().email().optional().or(z.literal("")),
      phone: z.string().optional(),
      brokerage: z.string().optional(),
      officeAddress: z.string().optional(),
      territoryId: z.number().int().optional(),
      track: z.enum(["decision_maker", "top_agent", "under_15"]),
      listingsPerYear: z.number().int().optional(),
      avgPricePoint: z.number().optional(),
      notes: z.string().optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const rotationState = await getOrCreateRotationState();
  const now = new Date();
  const isDecisionMaker = parsed.data.track === "decision_maker";

  const [prospect] = await db
    .insert(prospectsTable)
    .values({
      ...parsed.data,
      avgPricePoint: parsed.data.avgPricePoint != null ? String(parsed.data.avgPricePoint) : null,
      tier: 1,
      sprintStep: 1,
      sprintStartedAt: now,
      cycleStartWeek: rotationState.currentWeekNumber,
      // Decision Makers immediately enter their 4-week DM cadence.
      dmWeek: isDecisionMaker ? 1 : null,
      dmWeekStartedAt: isDecisionMaker ? now : null,
    })
    .returning();

  res.status(201).json(formatProspect(prospect!));
});

// GET /prospects/:id
router.get("/prospects/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [row] = await db
    .select({ prospect: prospectsTable, territory: territoriesTable })
    .from(prospectsTable)
    .leftJoin(territoriesTable, eq(prospectsTable.territoryId, territoriesTable.id))
    .where(eq(prospectsTable.id, id));

  if (!row) { res.status(404).json({ error: "Prospect not found" }); return; }

  const rotationState = await getOrCreateRotationState();
  const { prospect, territory } = row;

  const [activities, engagements] = await Promise.all([
    db
      .select()
      .from(activitiesTable)
      .where(eq(activitiesTable.prospectId, id))
      .orderBy(desc(activitiesTable.createdAt))
      .limit(30),
    db
      .select()
      .from(engagementsTable)
      .where(eq(engagementsTable.prospectId, id))
      .orderBy(desc(engagementsTable.createdAt))
      .limit(20),
  ]);

  res.json({
    ...formatProspect(prospect),
    territory: territory
      ? {
          id: territory.id,
          name: territory.name,
          displayName: territory.displayName,
          currentChannel: getChannelForTerritory(
            territory.phaseOffset,
            rotationState.currentWeekNumber
          ),
        }
      : null,
    cycleWeek:
      prospect.tier === 2
        ? rotationState.currentWeekNumber - prospect.cycleStartWeek + 1
        : null,
    activities: activities.map((a) => ({
      ...a,
      completedAt: a.completedAt?.toISOString() ?? null,
      createdAt: a.createdAt.toISOString(),
    })),
    engagements: engagements.map((e) => ({
      ...e,
      qualityScore: e.qualityScore ? parseFloat(e.qualityScore) : null,
      occurredAt: e.occurredAt.toISOString(),
      createdAt: e.createdAt.toISOString(),
    })),
  });
});

// PATCH /prospects/:id
router.patch("/prospects/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const parsed = z
    .object({
      firstName: z.string().min(1).optional(),
      lastName: z.string().min(1).optional(),
      email: z.string().email().optional().or(z.literal("")).optional(),
      phone: z.string().optional(),
      brokerage: z.string().optional(),
      officeAddress: z.string().optional(),
      territoryId: z.number().int().nullable().optional(),
      track: z.enum(["decision_maker", "top_agent", "under_15"]).optional(),
      tier: z.number().int().optional(),
      sprintStep: z.number().int().min(1).max(5).optional(),
      isPriority: z.boolean().optional(),
      hasHadConversation: z.boolean().optional(),
      hasInhousePhotographer: z.boolean().optional(),
      listingsPerYear: z.number().int().optional(),
      avgPricePoint: z.number().optional(),
      isActive: z.boolean().optional(),
      status: z.enum(["pool", "active", "inactive", "removed", "converted", "disqualified", "unresponsive"]).optional(),
      conversionType: z.enum(["shoot_booked", "meeting_booked"]).nullable().optional(),
      disqualifiedReason: z.string().optional(),
      notes: z.string().optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const updateData: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.avgPricePoint != null) {
    updateData.avgPricePoint = String(parsed.data.avgPricePoint);
  }
  if (parsed.data.conversionType !== undefined) {
    updateData.conversionType = parsed.data.conversionType;
    if (parsed.data.conversionType !== null) {
      updateData.convertedAt = new Date();
      updateData.isActive = false;
      updateData.status = "converted";
    }
  }
  if (parsed.data.hasInhousePhotographer) {
    updateData.isActive = false;
    updateData.status = "disqualified";
    updateData.disqualifiedReason = "Has in-house photographer";
  }

  const [prospect] = await db
    .update(prospectsTable)
    .set(updateData)
    .where(eq(prospectsTable.id, id))
    .returning();

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }

  // If track changed to "decision_maker" and DM cycle hasn't been initialized, start it.
  if (
    parsed.data.track === "decision_maker" &&
    prospect.track === "decision_maker" &&
    prospect.dmWeek === null
  ) {
    await startDecisionMakerCycle(prospect.id);
  }

  if (prospect.zohoId) {
    const zohoFields: Parameters<typeof updateZohoContact>[1] = {};
    if (parsed.data.firstName !== undefined) zohoFields.First_Name = parsed.data.firstName;
    if (parsed.data.lastName !== undefined) zohoFields.Last_Name = parsed.data.lastName;
    if (parsed.data.email !== undefined) zohoFields.Email = parsed.data.email || null;
    if (parsed.data.phone !== undefined) zohoFields.Phone = parsed.data.phone || null;
    if (parsed.data.listingsPerYear !== undefined) zohoFields.Listings_per_year = parsed.data.listingsPerYear ?? null;
    if (Object.keys(zohoFields).length > 0) {
      updateZohoContact(prospect.zohoId, zohoFields).catch((err: Error) => {
        console.error("[zoho] contact update failed:", err.message);
      });
    }
  }

  res.json(formatProspect(prospect));
});

// DELETE /prospects/:id
router.delete("/prospects/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [prospect] = await db
    .delete(prospectsTable)
    .where(eq(prospectsTable.id, id))
    .returning();

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }

  res.sendStatus(204);
});

// POST /prospects/:id/move-to-pool — deactivate a prospect back into the pool
router.post("/prospects/:id/move-to-pool", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }

  const [updated] = await db
    .update(prospectsTable)
    .set({
      status: "pool",
      isActive: false,
      dmWeek: null,
      dmWeekStartedAt: null,
      sprintStep: 1,
      cycleNumber: 1,
    })
    .where(eq(prospectsTable.id, id))
    .returning();

  res.json(formatProspect(updated!));
});

// POST /prospects/:id/activate — move a pool prospect into the active outreach rotation
router.post("/prospects/:id/activate", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }
  if (prospect.status !== "pool") { res.status(400).json({ error: "Prospect is not in the pool" }); return; }

  const rotationState = await getOrCreateRotationState();

  const [updated] = await db
    .update(prospectsTable)
    .set({
      status: "active",
      isActive: true,
      sprintStartedAt: new Date(),
      cycleStartWeek: rotationState.currentWeekNumber,
    })
    .where(eq(prospectsTable.id, id))
    .returning();

  res.json(formatProspect(updated!));
});

// POST /prospects/:id/engage — log an engagement (increments count + score)
router.post("/prospects/:id/engage", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const parsed = z
    .object({
      type: z.enum([
        "call_answered",
        "text_replied",
        "email_clicked",
        "email_replied",
        "substantive_conversation",
      ]),
      qualityScore: z.number().min(1).max(10).optional(),
      notes: z.string().optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }

  const [engagement] = await db
    .insert(engagementsTable)
    .values({
      prospectId: id,
      type: parsed.data.type,
      qualityScore: parsed.data.qualityScore ? String(parsed.data.qualityScore) : null,
      notes: parsed.data.notes,
    })
    .returning();

  const newScore = parseFloat(prospect.engagementScore ?? "0") + (parsed.data.qualityScore ?? 5);

  await db
    .update(prospectsTable)
    .set({
      engagementCountThisCycle: prospect.engagementCountThisCycle + 1,
      engagementScore: String(newScore),
      isPriority: true,
      hasHadConversation:
        parsed.data.type === "call_answered" ||
        parsed.data.type === "substantive_conversation" ||
        prospect.hasHadConversation,
    })
    .where(eq(prospectsTable.id, id));

  res.status(201).json({
    ...engagement!,
    qualityScore: engagement?.qualityScore ? parseFloat(engagement.qualityScore) : null,
    occurredAt: engagement!.occurredAt.toISOString(),
    createdAt: engagement!.createdAt.toISOString(),
  });
});

// POST /prospects/bulk-activate — activate a selection or all matching pool contacts
router.post("/prospects/bulk-activate", async (req, res): Promise<void> => {
  const parsed = z
    .object({
      ids: z.array(z.number().int()).optional(),
      allMatching: z.boolean().optional(),
      track: z.enum(["decision_maker", "top_agent", "under_15"]).optional(),
      territoryId: z.number().int().optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const { ids, allMatching, track, territoryId } = parsed.data;

  if (!allMatching && (!ids || ids.length === 0)) {
    res.status(400).json({ error: "Provide ids or set allMatching: true" });
    return;
  }

  try {
    const rotationState = await getOrCreateRotationState();
    const now = new Date();

    const conditions = [eq(prospectsTable.status, "pool")];
    if (!allMatching && ids && ids.length > 0) {
      conditions.push(inArray(prospectsTable.id, ids));
    }
    if (allMatching && track) conditions.push(eq(prospectsTable.track, track));
    if (allMatching && territoryId) conditions.push(eq(prospectsTable.territoryId, territoryId));

    const updated = await db
      .update(prospectsTable)
      .set({ status: "active", isActive: true, sprintStartedAt: now, cycleStartWeek: rotationState.currentWeekNumber })
      .where(and(...conditions))
      .returning({ id: prospectsTable.id });

    res.json({ activated: updated.length });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// POST /prospects/:id/advance-sprint — advance sprint step and optionally move to Tier 2
router.post("/prospects/:id/advance-sprint", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }
  if (prospect.tier !== 1) { res.status(400).json({ error: "Prospect is not in Tier 1 sprint" }); return; }

  const nextStep = prospect.sprintStep + 1;
  const rotationState = await getOrCreateRotationState();

  if (nextStep > 5) {
    // Sprint complete — move to Tier 2
    const [updated] = await db
      .update(prospectsTable)
      .set({
        tier: 2,
        sprintCompletedAt: new Date(),
        cycleStartWeek: rotationState.currentWeekNumber,
        cycleNumber: 1,
        engagementCountThisCycle: 0,
      })
      .where(eq(prospectsTable.id, id))
      .returning();
    res.json({ ...formatProspect(updated!), movedToTier2: true });
  } else {
    const [updated] = await db
      .update(prospectsTable)
      .set({ sprintStep: nextStep })
      .where(eq(prospectsTable.id, id))
      .returning();
    res.json({ ...formatProspect(updated!), movedToTier2: false });
  }
});

// POST /prospects/:id/re-engage — move inactive prospect back to active
router.post("/prospects/:id/re-engage", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }
  if (prospect.status !== "inactive") { res.status(400).json({ error: "Prospect is not inactive" }); return; }

  await reEngageProspect(id);

  const [updated] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  res.json({ ...formatProspect(updated!), reEngaged: true });
});

// POST /prospects/:id/re-engage-dm - restart a Decision Maker's 4-week cadence.
router.post("/prospects/:id/re-engage-dm", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }
  if (prospect.track !== "decision_maker") {
    res.status(400).json({ error: "Prospect is not a decision maker" });
    return;
  }

  await reEngageDecisionMaker(id);

  const [updated] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  res.json({ ...formatProspect(updated!), reEngagedDm: true });
});

// POST /prospects/:id/meeting-scheduled — mark a decision maker as converted (meeting booked)
router.post("/prospects/:id/meeting-scheduled", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }
  if (prospect.track !== "decision_maker") { res.status(400).json({ error: "Prospect is not a decision maker" }); return; }

  const [updated] = await db
    .update(prospectsTable)
    .set({ status: "converted", conversionType: "meeting_scheduled", convertedAt: new Date() })
    .where(eq(prospectsTable.id, id))
    .returning();

  res.json(formatProspect(updated!));
});

// POST /prospects/:id/set-track — change the prospect's track
router.post("/prospects/:id/set-track", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const parsed = z
    .object({ track: z.enum(["decision_maker", "top_agent", "under_15"]) })
    .safeParse(req.body);

  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, id));

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }

  const dmFields =
    parsed.data.track === "decision_maker" && prospect.status === "active"
      ? { dmWeek: 1, dmWeekStartedAt: new Date() }
      : {};

  const [updated] = await db
    .update(prospectsTable)
    .set({ track: parsed.data.track, ...dmFields })
    .where(eq(prospectsTable.id, id))
    .returning();

  res.json(formatProspect(updated!));
});

export default router;
