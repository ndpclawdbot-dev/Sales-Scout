import { Router, type IRouter } from "express";
import { getAuthUrl, saveToken } from "../lib/gmail";

const router: IRouter = Router();

// GET /api/auth/google — redirects to Google OAuth consent screen
router.get("/auth/google", (_req, res) => {
  const url = getAuthUrl();
  res.redirect(url);
});

// GET /api/auth/google/callback — handles OAuth callback
router.get("/auth/google/callback", async (req, res): Promise<void> => {
  const code = req.query.code as string;
  if (!code) {
    res.status(400).json({ error: "Missing authorization code" });
    return;
  }
  try {
    await saveToken(code);
    // Redirect back to frontend with success
    res.redirect("http://localhost:5173/settings?gmail=connected");
  } catch (err: unknown) {
    res.redirect(
      `http://localhost:5173/settings?gmail=error&message=${encodeURIComponent(
        (err as Error).message
      )}`
    );
  }
});

// GET /api/auth/gmail/status — check if Gmail is connected
router.get("/auth/gmail/status", (_req, res) => {
  try {
    const fs = require("fs");
    const path = require("path");
    const tokenPath = path.join(process.cwd(), "gmail-token.json");
    const connected = fs.existsSync(tokenPath);
    res.json({ connected });
  } catch {
    res.json({ connected: false });
  }
});

export default router;