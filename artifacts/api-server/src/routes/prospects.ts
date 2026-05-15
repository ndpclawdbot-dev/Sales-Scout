import { Router, type IRouter } from "express";
import { eq, ilike, and, desc } from "drizzle-orm";
import { db, prospectsTable, contactsTable, activitiesTable } from "@workspace/db";
import {
  ListProspectsQueryParams,
  CreateProspectBody,
  GetProspectParams,
  GetProspectResponse,
  UpdateProspectParams,
  UpdateProspectBody,
  DeleteProspectParams,
  GetProspectSummaryParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/prospects", async (req, res): Promise<void> => {
  const parsed = ListProspectsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { status, search } = parsed.data;

  const conditions = [];
  if (status) {
    conditions.push(eq(prospectsTable.status, status as "new" | "contacted" | "qualified" | "proposal" | "won" | "lost"));
  }
  if (search) {
    conditions.push(
      ilike(prospectsTable.name, `%${search}%`)
    );
  }

  const prospects = await db
    .select()
    .from(prospectsTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(prospectsTable.updatedAt));

  res.json(prospects.map((p) => ({
    ...p,
    dealValue: p.dealValue ? parseFloat(p.dealValue) : null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  })));
});

router.post("/prospects", async (req, res): Promise<void> => {
  const parsed = CreateProspectBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [prospect] = await db
    .insert(prospectsTable)
    .values({
      ...parsed.data,
      dealValue: parsed.data.dealValue != null ? String(parsed.data.dealValue) : null,
    })
    .returning();

  res.status(201).json({
    ...prospect,
    dealValue: prospect.dealValue ? parseFloat(prospect.dealValue) : null,
    createdAt: prospect.createdAt.toISOString(),
    updatedAt: prospect.updatedAt.toISOString(),
  });
});

router.get("/prospects/:id", async (req, res): Promise<void> => {
  const params = GetProspectParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, params.data.id));

  if (!prospect) {
    res.status(404).json({ error: "Prospect not found" });
    return;
  }

  res.json({
    ...prospect,
    dealValue: prospect.dealValue ? parseFloat(prospect.dealValue) : null,
    createdAt: prospect.createdAt.toISOString(),
    updatedAt: prospect.updatedAt.toISOString(),
  });
});

router.patch("/prospects/:id", async (req, res): Promise<void> => {
  const params = UpdateProspectParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateProspectBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const updateData: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.dealValue != null) {
    updateData.dealValue = String(parsed.data.dealValue);
  }

  const [prospect] = await db
    .update(prospectsTable)
    .set(updateData)
    .where(eq(prospectsTable.id, params.data.id))
    .returning();

  if (!prospect) {
    res.status(404).json({ error: "Prospect not found" });
    return;
  }

  res.json({
    ...prospect,
    dealValue: prospect.dealValue ? parseFloat(prospect.dealValue) : null,
    createdAt: prospect.createdAt.toISOString(),
    updatedAt: prospect.updatedAt.toISOString(),
  });
});

router.delete("/prospects/:id", async (req, res): Promise<void> => {
  const params = DeleteProspectParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [prospect] = await db
    .delete(prospectsTable)
    .where(eq(prospectsTable.id, params.data.id))
    .returning();

  if (!prospect) {
    res.status(404).json({ error: "Prospect not found" });
    return;
  }

  res.sendStatus(204);
});

router.get("/prospects/:id/summary", async (req, res): Promise<void> => {
  const params = GetProspectSummaryParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [prospect] = await db
    .select()
    .from(prospectsTable)
    .where(eq(prospectsTable.id, params.data.id));

  if (!prospect) {
    res.status(404).json({ error: "Prospect not found" });
    return;
  }

  const contacts = await db
    .select()
    .from(contactsTable)
    .where(eq(contactsTable.prospectId, params.data.id))
    .orderBy(desc(contactsTable.createdAt));

  const recentActivities = await db
    .select()
    .from(activitiesTable)
    .where(eq(activitiesTable.prospectId, params.data.id))
    .orderBy(desc(activitiesTable.createdAt))
    .limit(20);

  res.json({
    prospect: {
      ...prospect,
      dealValue: prospect.dealValue ? parseFloat(prospect.dealValue) : null,
      createdAt: prospect.createdAt.toISOString(),
      updatedAt: prospect.updatedAt.toISOString(),
    },
    contacts: contacts.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
    })),
    recentActivities: recentActivities.map((a) => ({
      ...a,
      dueAt: a.dueAt ? a.dueAt.toISOString() : null,
      completedAt: a.completedAt ? a.completedAt.toISOString() : null,
      createdAt: a.createdAt.toISOString(),
    })),
  });
});

export default router;
