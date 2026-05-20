import { pgTable, text, timestamp, jsonb, integer } from "drizzle-orm/pg-core";

export type TerritoryMapping = Record<string, string>; // { ourTerritoryId: zohoTerritoryId }

export const zohoIntegrationTable = pgTable("zoho_integration", {
  id: text("id").primaryKey().default("singleton"),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  dataCenter: text("data_center").notNull().default("com"),
  // { ourTerritoryId: zohoTerritoryId }
  territoryMapping: jsonb("territory_mapping").$type<TerritoryMapping>().default({}),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  lastSyncStatus: text("last_sync_status"), // "success" | "error" | "running"
  lastSyncMessage: text("last_sync_message"),
  lastSyncCount: integer("last_sync_count"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type ZohoIntegration = typeof zohoIntegrationTable.$inferSelect;
