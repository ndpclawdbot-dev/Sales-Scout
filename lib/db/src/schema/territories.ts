import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const territoriesTable = pgTable("territories", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(), // "A", "B", "C", "D"
  displayName: text("display_name").notNull(), // configurable label
  phaseOffset: integer("phase_offset").notNull().default(0), // 0-3; determines channel per week
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertTerritorySchema = createInsertSchema(territoriesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertTerritory = z.infer<typeof insertTerritorySchema>;
export type Territory = typeof territoriesTable.$inferSelect;
