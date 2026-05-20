import { pgTable, serial, integer, text, numeric, timestamp, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { prospectsTable } from "./prospects";

export const engagementTypeEnum = pgEnum("engagement_type", [
  "call_answered",
  "text_replied",
  "email_clicked",
  "email_replied",
  "substantive_conversation",
]);

export const engagementsTable = pgTable("engagements", {
  id: serial("id").primaryKey(),
  prospectId: integer("prospect_id")
    .notNull()
    .references(() => prospectsTable.id, { onDelete: "cascade" }),
  type: engagementTypeEnum("type").notNull(),
  qualityScore: numeric("quality_score", { precision: 4, scale: 2 }), // 1–10, AI-scored
  aiSummary: text("ai_summary"),
  notes: text("notes"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertEngagementSchema = createInsertSchema(engagementsTable).omit({
  id: true,
  createdAt: true,
});

export type InsertEngagement = z.infer<typeof insertEngagementSchema>;
export type Engagement = typeof engagementsTable.$inferSelect;
