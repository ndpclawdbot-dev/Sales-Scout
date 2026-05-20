import { pgTable, serial, integer, text, timestamp, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { prospectsTable } from "./prospects";

export const activityKindEnum = pgEnum("activity_kind", ["call", "text", "email", "note"]);

export const activityOutcomeEnum = pgEnum("activity_outcome", [
  "connected",
  "voicemail",
  "no_answer",
  "replied",
  "no_reply",
  "clicked",
  "bounced",
  "completed",
]);

export const activitiesTable = pgTable("activities", {
  id: serial("id").primaryKey(),
  prospectId: integer("prospect_id")
    .notNull()
    .references(() => prospectsTable.id, { onDelete: "cascade" }),
  kind: activityKindEnum("kind").notNull(),
  outcome: activityOutcomeEnum("outcome"),
  subject: text("subject"),
  body: text("body"), // message content sent
  notes: text("notes"),
  aiSummary: text("ai_summary"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertActivitySchema = createInsertSchema(activitiesTable).omit({
  id: true,
  createdAt: true,
});

export type InsertActivity = z.infer<typeof insertActivitySchema>;
export type Activity = typeof activitiesTable.$inferSelect;
