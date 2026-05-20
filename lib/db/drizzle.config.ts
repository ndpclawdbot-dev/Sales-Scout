import { defineConfig } from "drizzle-kit";
import { config } from "dotenv";

// Load .env from lib/db/ then project root — no-op if files don't exist
config();
config({ path: "../../.env" });

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is not set. Create lib/db/.env with DATABASE_URL=postgresql://..."
  );
}

export default defineConfig({
  schema: "./src/schema/index.ts",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL,
  },
});
