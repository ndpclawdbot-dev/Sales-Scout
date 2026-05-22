import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, activitiesTable, prospectsTable } from "@workspace/db";
import { logger } from "../lib/logger";

const router: IRouter = Router();

// GET /track/click?zohoId=<id>&redirect=<url>
// Activates a pool prospect on email click and redirects the browser.
router.get("/track/click", async (req, res): Promise<void> => {
  const parsed = z
    .object({
      zohoId: z.string().min(1),
      redirect: z.string().url(),
    })
    .safeParse(req.query);

  if (!parsed.success) {
    const fallback = typeof req.query["redirect"] === "string" ? req.query["redirect"] : null;
    if (fallback) {
      res.redirect(302, fallback);
    } else {
      res.status(400).json({ error: parsed.error.message });
    }
    return;
  }

  const { zohoId, redirect } = parsed.data;

  try {
    const [prospect] = await db
      .select()
      .from(prospectsTable)
      .where(eq(prospectsTable.zohoId, zohoId));

    if (prospect && prospect.status === "pool") {
      await db
        .update(prospectsTable)
        .set({ status: "active", isActive: true, tier: 1, sprintStep: 1, cycleNumber: 1 })
        .where(eq(prospectsTable.id, prospect.id));

      await db.insert(activitiesTable).values({
        prospectId: prospect.id,
        kind: "email",
        outcome: "completed",
        notes: "Activated via office stop email click",
        completedAt: new Date(),
      });

      logger.info({ prospectId: prospect.id, zohoId }, "Prospect activated via email click");
    }
  } catch (err) {
    logger.error({ err, zohoId }, "track/click DB error — still redirecting");
  }

  res.redirect(302, redirect);
});

// POST /track/click  { zohoId, email? }
// Activates a pool prospect programmatically and returns JSON.
router.post("/track/click", async (req, res): Promise<void> => {
  const parsed = z
    .object({
      zohoId: z.string().min(1),
      email: z.string().email().optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { zohoId } = parsed.data;

  try {
    const [prospect] = await db
      .select()
      .from(prospectsTable)
      .where(eq(prospectsTable.zohoId, zohoId));

    if (prospect && prospect.status === "pool") {
      await db
        .update(prospectsTable)
        .set({ status: "active", isActive: true, tier: 1, sprintStep: 1, cycleNumber: 1 })
        .where(eq(prospectsTable.id, prospect.id));

      await db.insert(activitiesTable).values({
        prospectId: prospect.id,
        kind: "email",
        outcome: "completed",
        notes: "Activated via office stop email click",
        completedAt: new Date(),
      });

      logger.info({ prospectId: prospect.id, zohoId }, "Prospect activated via email click (POST)");
    }
  } catch (err) {
    logger.error({ err, zohoId }, "track/click POST DB error");
    res.status(500).json({ error: "Internal server error" });
    return;
  }

  res.json({ success: true });
});

export default router;
