import { Router, type IRouter } from "express";
import { eq, and, asc, desc, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  prospectsTable,
  territoriesTable,
  activitiesTable,
  messageTemplatesTable,
} from "@workspace/db";
import { getOrCreateRotationState, getChannelForTerritory } from "./territories";
import { createZohoNote } from "../lib/zoho";
import { sendRCSms, rcConfigured } from "../lib/ringcentral";
import { sendEmail, gmailConfigured } from "../lib/gmail";

const router: IRouter = Router();

// GET /messages/recipients?channel=text|email
// Returns active prospects whose today-action matches the channel, with templates.
router.get("/messages/recipients", async (req, res): Promise<void> => {
  const parsed = z
    .object({ channel: z.enum(["text", "email"]) })
    .safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { channel } = parsed.data;

  try {
    const [rotationState, allTemplates] = await Promise.all([
      getOrCreateRotationState(),
      db.select().from(messageTemplatesTable),
    ]);

    const rows = await db
      .select({ p: prospectsTable, t: territoriesTable })
      .from(prospectsTable)
      .leftJoin(territoriesTable, eq(prospectsTable.territoryId, territoriesTable.id))
      .where(and(eq(prospectsTable.isActive, true), eq(prospectsTable.status, "active")))
      .orderBy(
        desc(prospectsTable.isPriority),
        desc(prospectsTable.listingsPerYear),
        asc(prospectsTable.lastName)
      );

    // Filter by territory channel assignment this week.
    // getChannelForTerritory returns "calls"|"texts"|"emails"|"off" (plural).
    // The channel param is "text"|"email" (singular), so append "s" for the match.
    const channelTarget = channel + "s"; // "text" → "texts", "email" → "emails"
    const filtered = rows.filter(({ p, t }) => {
      if (!t || p.territoryId === null) return false;
      return getChannelForTerritory(t.phaseOffset, rotationState.currentWeekNumber) === channelTarget;
    });

    // Build template map: "track:cycleNumber" → sorted versions[]
    const templateMap: Record<
      string,
      { id: number; body: string; subject: string | null; version: number }[]
    > = {};
    for (const tmpl of allTemplates) {
      if (tmpl.channel !== channel) continue;
      const key = `${tmpl.track}:${tmpl.cycleNumber ?? "null"}`;
      if (!templateMap[key]) templateMap[key] = [];
      templateMap[key].push({
        id: tmpl.id,
        body: tmpl.body,
        subject: tmpl.subject,
        version: tmpl.version,
      });
    }
    for (const key of Object.keys(templateMap)) {
      templateMap[key].sort((a, b) => a.version - b.version);
    }

    const channelTerritories = [
      ...new Set(filtered.filter(({ t }) => t).map(({ t }) => t!.displayName)),
    ];

    res.json({
      weekNumber: rotationState.currentWeekNumber,
      channelTerritories,
      prospects: filtered.map(({ p, t }) => ({
        id: p.id,
        zohoId: p.zohoId,
        firstName: p.firstName,
        lastName: p.lastName,
        email: p.email,
        phone: p.phone,
        brokerage: p.brokerage,
        track: p.track,
        tier: p.tier,
        cycleNumber: p.cycleNumber,
        isPriority: p.isPriority,
        listingsPerYear: p.listingsPerYear,
        territory: t ? { id: t.id, displayName: t.displayName } : null,
      })),
      templates: templateMap,
    });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// POST /messages/send-bulk
// For texts: sends via RingCentral SMS (if configured), then logs activity + Zoho note.
// For emails: sends via Gmail (if configured), then logs activity + Zoho note.
// Returns { sent, failed } — failures don't stop the rest of the batch.
router.post("/messages/send-bulk", async (req, res): Promise<void> => {
  const parsed = z
    .object({
      channel: z.enum(["text", "email"]),
      sends: z.array(
        z.object({
          prospectId: z.number().int(),
          body: z.string(),
          subject: z.string().optional(),
          templateId: z.number().int().optional(),
        })
      ),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { channel, sends } = parsed.data;

  if (channel === "text" && !rcConfigured()) {
    res.status(503).json({ error: "RingCentral SMS not configured" });
    return;
  }

  if (channel === "email" && !gmailConfigured()) {
    res.status(503).json({ error: "Gmail not configured" });
    return;
  }

  const sent: number[] = [];
  const failed: Array<{ prospectId: number; error: string }> = [];

  try {
    for (const send of sends) {
      try {
        const prospect = await db
          .select()
          .from(prospectsTable)
          .where(eq(prospectsTable.id, send.prospectId))
          .limit(1);

        if (!prospect.length) {
          failed.push({
            prospectId: send.prospectId,
            error: "Prospect not found",
          });
          continue;
        }

        const p = prospect[0];

        if (channel === "text") {
          if (!p.phone) {
            failed.push({
              prospectId: send.prospectId,
              error: "No phone number",
            });
            continue;
          }

          await sendRCSms(p.phone, send.body);
        } else {
          if (!p.email) {
            failed.push({
              prospectId: send.prospectId,
              error: "No email address",
            });
            continue;
          }

          await sendEmail(p.email, send.subject || "", send.body);
        }

        // Log activity
        await db.insert(activitiesTable).values({
          prospectId: send.prospectId,
          kind: channel,
          outcome: "completed",
          subject: send.subject ?? null,
          body: send.body.substring(0, 500),
          notes: null,
          aiSummary: null,
          completedAt: new Date(),
          createdAt: new Date(),
        });

        // Log Zoho note (fire and forget — Zoho failure must not fail the send)
        if (p.zohoId) {
          try {
            await createZohoNote(
              p.zohoId,
              `${channel === "text" ? "SMS" : "Email"} sent`,
              send.body.substring(0, 200)
            );
          } catch (zohoErr: unknown) {
            console.error("[zoho] note failed for prospect", p.id, (zohoErr as Error).message);
          }
        }

        sent.push(send.prospectId);
      } catch (err: unknown) {
        failed.push({
          prospectId: send.prospectId,
          error: (err as Error).message,
        });
      }
    }

    console.log("send-bulk result:", JSON.stringify({ sent, failed }));
    res.json({ sent, failed });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
