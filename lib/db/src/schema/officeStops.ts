import { pgTable, serial, text, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { territoriesTable } from "./territories";

export const officeStopsTable = pgTable("office_stops", {
  id: serial("id").primaryKey(),
  officeName: text("office_name").notNull(),
  territoryId: integer("territory_id").references(() => territoriesTable.id, {
    onDelete: "set null",
  }),
  visitedAt: text("visited_at").notNull(), // ISO date string
  notes: text("notes"),
  agentsIdentified: integer("agents_identified").default(0),
  followUpEmailSentAt: timestamp("follow_up_email_sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertOfficeStopSchema = createInsertSchema(officeStopsTable).omit({
  id: true,
  createdAt: true,
});

export type InsertOfficeStop = z.infer<typeof insertOfficeStopSchema>;
export type OfficeStop = typeof officeStopsTable.$inferSelect;
