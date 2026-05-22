import {
  pgTable,
  text,
  serial,
  timestamp,
  integer,
  boolean,
  numeric,
  pgEnum,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { territoriesTable } from "./territories";

export const prospectTrackEnum = pgEnum("prospect_track", [
  "decision_maker",
  "top_agent",
  "under_15",
]);

export const prospectOutcomeEnum = pgEnum("prospect_outcome", [
  "pool",          // imported but not yet activated into outreach rotation
  "active",
  "inactive",
  "removed",
  "converted",
  "disqualified",
  "unresponsive",  // Decision Maker who did not book a meeting within their 4-week DM cycle
]);

export const conversionTypeEnum = pgEnum("conversion_type", [
  "shoot_booked",
  "meeting_booked",
  "meeting_scheduled",
]);

export const prospectsTable = pgTable("prospects", {
  id: serial("id").primaryKey(),
  zohoId: text("zoho_id").unique(), // Zoho CRM record ID — unique for upsert
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email"),
  phone: text("phone"),
  brokerage: text("brokerage"), // office/company name
  officeAddress: text("office_address"),
  territoryId: integer("territory_id").references(() => territoriesTable.id, {
    onDelete: "set null",
  }),

  // Classification
  track: prospectTrackEnum("track").notNull(),

  // Tier 1 — Initial Outreach Sprint
  tier: integer("tier").notNull().default(1), // 1 or 2
  sprintStep: integer("sprint_step").notNull().default(1), // 1–5
  sprintStartedAt: timestamp("sprint_started_at", { withTimezone: true }),
  sprintCompletedAt: timestamp("sprint_completed_at", { withTimezone: true }),

  // Tier 2 — 8-Week Rotation Cycle
  cycleNumber: integer("cycle_number").notNull().default(1), // 1, 2, or 3
  cycleStartWeek: integer("cycle_start_week").notNull().default(0), // rotation week# when cycle began
  cycleStartDate: timestamp("cycle_start_date", { withTimezone: true }),
  cycleEvaluatedAt: timestamp("cycle_evaluated_at", { withTimezone: true }),

  // Decision Maker - separate 4-week cadence (only when track = "decision_maker")
  // Week 1 & 3: call/text; Week 2 & 4: email. If week > 4 with no meeting booked,
  // the prospect is marked "unresponsive" and removed from the cycle.
  dmWeek: integer("dm_week"),
  dmWeekStartedAt: timestamp("dm_week_started_at", { withTimezone: true }),

  // Engagement tracking
  engagementCountThisCycle: integer("engagement_count_this_cycle").notNull().default(0),
  engagementScore: numeric("engagement_score", { precision: 6, scale: 2 }).default("0"),
  isPriority: boolean("is_priority").notNull().default(false),
  hasHadConversation: boolean("has_had_conversation").notNull().default(false),

  // Agent data (real estate)
  listingsPerYear: integer("listings_per_year"),
  avgPricePoint: numeric("avg_price_point", { precision: 12, scale: 2 }),
  hasInhousePhotographer: boolean("has_inhouse_photographer").notNull().default(false),

  // Status
  isActive: boolean("is_active").notNull().default(true),
  status: prospectOutcomeEnum("status").notNull().default("active"),
  conversionType: conversionTypeEnum("conversion_type"),
  convertedAt: timestamp("converted_at", { withTimezone: true }),
  disqualifiedReason: text("disqualified_reason"),
  notes: text("notes"),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertProspectSchema = createInsertSchema(prospectsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertProspect = z.infer<typeof insertProspectSchema>;
export type Prospect = typeof prospectsTable.$inferSelect;
