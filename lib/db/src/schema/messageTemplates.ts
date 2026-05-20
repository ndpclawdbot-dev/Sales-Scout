import { pgTable, serial, text, integer, timestamp, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const templateChannelEnum = pgEnum("template_channel", ["text", "email"]);

export const messageTemplatesTable = pgTable("message_templates", {
  id: serial("id").primaryKey(),
  // decision_maker | top_agent | under_15
  track: text("track").notNull(),
  // 1, 2, or 3; null for decision maker (DM uses its own cadence)
  cycleNumber: integer("cycle_number"),
  channel: templateChannelEnum("channel").notNull(),
  version: integer("version").notNull().default(1), // 1–3 variants per category
  subject: text("subject"), // email subject
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertMessageTemplateSchema = createInsertSchema(messageTemplatesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertMessageTemplate = z.infer<typeof insertMessageTemplateSchema>;
export type MessageTemplate = typeof messageTemplatesTable.$inferSelect;
