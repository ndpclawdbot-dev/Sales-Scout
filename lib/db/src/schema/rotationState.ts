import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";

// Single-row table (id=1 always) tracking the global rotation week
export const rotationStateTable = pgTable("rotation_state", {
  id: serial("id").primaryKey(),
  rotationStartDate: text("rotation_start_date").notNull(), // ISO date string, e.g. "2025-01-06"
  currentWeekNumber: integer("current_week_number").notNull().default(0), // 0-indexed week since rotation start
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type RotationState = typeof rotationStateTable.$inferSelect;
