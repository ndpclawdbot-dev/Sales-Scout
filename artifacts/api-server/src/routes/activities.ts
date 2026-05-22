import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { z } from "zod";
import { db, activitiesTable, prospectsTable } from "@workspace/db";
import { startCycle } from "../lib/cycleEvaluation";
import { createZohoNote } from "../lib/zoho";

const router: IRouter = Router();

// GET /activities?prospectId=
router.get("/activities", async (req, res): Promise<void> => {
  const parsed = z
    .object({ prospectId: z.coerce.number().int().optional() })
    .safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const activities = await db
    .select()
    .from(activitiesTable)
    .where(
      parsed.data.prospectId
        ? eq(activitiesTable.prospectId, parsed.data.prospectId)
        : undefined
    )
    .orderBy(desc(activitiesTable.createdAt))
    .limit(100);

  res.json(
    activities.map((a) => ({
      ...a,
      completedAt: a.completedAt?.toISOString() ?? null,
      createdAt: a.createdAt.toISOString(),
    }))
  );
});

// POST /activities
router.post("/activities", async (req, res): Promise<void> => {
  const parsed = z
    .object({
      prospectId: z.number().int(),
      kind: z.enum(["call", "text", "email", "note"]),
      outcome: z
        .enum(["connected", "voicemail", "no_answer", "replied", "no_reply", "clicked", "bounced", "completed"])
        .optional(),
      subject: z.string().optional(),
      body: z.string().optional(),
      notes: z.string().optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, parsed.data.prospectId));

  if (!prospect) { res.status(404).json({ error: "Prospect not found" }); return; }

  const [activity] = await db
    .insert(activitiesTable)
    .values({ ...parsed.data, completedAt: new Date() })
    .returning();

  // Start cycle on first connected call (fire and forget)
  if (parsed.data.kind === "call" && parsed.data.outcome === "connected") {
    startCycle(prospect.id).catch((err: Error) =>
      console.error("[cycle] startCycle failed:", err.message)
    );
    
  }// Fire-and-forget Zoho note sync for outreach activities on linked contacts
  if (prospect.zohoId && parsed.data.kind !== "note") {
    const { kind, outcome, notes } = parsed.data;
    const outcomeLabel = outcome ? outcome.replace(/_/g, " ") : "logged";
    const title = `${kind.charAt(0).toUpperCase() + kind.slice(1)} — ${outcomeLabel}`;
    const lines = [`Outcome: ${outcomeLabel}`];
    if (notes) lines.push("", notes);
    createZohoNote(prospect.zohoId, title, lines.join("\n")).catch((err: Error) => {
      console.error("[zoho] note sync failed:", err.message);
    });
  }

  res.status(201).json({
    ...activity!,
    completedAt: activity!.completedAt?.toISOString() ?? null,
    createdAt: activity!.createdAt.toISOString(),
  });
});

// PATCH /activities/:id
router.patch("/activities/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const parsed = z
    .object({
      outcome: z
        .enum(["connected", "voicemail", "no_answer", "replied", "no_reply", "clicked", "bounced", "completed"])
        .optional(),
      notes: z.string().optional(),
      aiSummary: z.string().optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [activity] = await db
    .update(activitiesTable)
    .set(parsed.data)
    .where(eq(activitiesTable.id, id))
    .returning();

  if (!activity) { res.status(404).json({ error: "Activity not found" }); return; }

  res.json({
    ...activity,
    completedAt: activity.completedAt?.toISOString() ?? null,
    createdAt: activity.createdAt.toISOString(),
  });
});

// DELETE /activities/:id
router.delete("/activities/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [activity] = await db
    .delete(activitiesTable)
    .where(eq(activitiesTable.id, id))
    .returning();

  if (!activity) { res.status(404).json({ error: "Activity not found" }); return; }

  res.sendStatus(204);
});

export default router;
