import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db, messageTemplatesTable } from "@workspace/db";

const router: IRouter = Router();

const SEED_TEMPLATES = [
  // Decision Maker — text (3 variants)
  { track: "decision_maker", cycleNumber: null, channel: "text", version: 1, subject: null, body: "Hi {{firstName}}, I'm Dave with Nextdoor Photos — we specialize in real estate photography for top-performing offices. I'd love 10 minutes to introduce our work to you and your team. Are you available this week?" },
  { track: "decision_maker", cycleNumber: null, channel: "text", version: 2, subject: null, body: "Hi {{firstName}} — Dave from Nextdoor Photos. We've been working with several brokerages in your area and I'd like to stop by and introduce ourselves. Would a quick meeting this week work for you?" },
  { track: "decision_maker", cycleNumber: null, channel: "text", version: 3, subject: null, body: "{{firstName}}, this is Dave with Nextdoor Photos. We help real estate offices attract more listings with standout photography. I'd love a 10-minute chat — any availability this week or next?" },

  // Decision Maker — email (3 variants)
  { track: "decision_maker", cycleNumber: null, channel: "email", version: 1, subject: "Introducing Nextdoor Photos to {{brokerage}}", body: "Hi {{firstName}},\n\nI'm Dave with Nextdoor Photos, a professional real estate photography company serving agents across your area.\n\nI'd love the opportunity to introduce our work to you and your team. Would you be open to a brief 10-minute meeting this week?\n\nBest,\nDave" },
  { track: "decision_maker", cycleNumber: null, channel: "email", version: 2, subject: "Real estate photography for {{brokerage}}", body: "Hi {{firstName}},\n\nWe've helped several brokerages in your area significantly improve their listing presentations with professional photography, and I'd love to show you what we can do for {{brokerage}}.\n\nCould we schedule a quick 10-minute intro this week?\n\nBest,\nDave | Nextdoor Photos" },
  { track: "decision_maker", cycleNumber: null, channel: "email", version: 3, subject: "Quick intro — Nextdoor Photos", body: "Hi {{firstName}},\n\nI'll keep this short — we're Nextdoor Photos, and we specialize in making real estate listings look exceptional.\n\nI'd love 10 minutes to introduce ourselves to you and your agents. Are you available for a brief meeting this week or next?\n\nThank you,\nDave" },

  // Top Agent Cycle 1 — text (3 variants)
  { track: "top_agent", cycleNumber: 1, channel: "text", version: 1, subject: null, body: "Hi {{firstName}}, I'm Dave with Nextdoor Photos — professional real estate photography for agents in {{territory}}. I work with agents who want their listings to stand out. Would love to connect — are you open to a quick call?" },
  { track: "top_agent", cycleNumber: 1, channel: "text", version: 2, subject: null, body: "Hi {{firstName}} — Dave from Nextdoor Photos. I noticed your listings and wanted to reach out. We do professional real estate photography and would love the chance to work together. Interested in connecting?" },
  { track: "top_agent", cycleNumber: 1, channel: "text", version: 3, subject: null, body: "{{firstName}}, I'm Dave with Nextdoor Photos. We help top agents get more showings with great photography. I'd love to meet and show you our work — any chance for a quick chat this week?" },

  // Top Agent Cycle 1 — email (3 variants)
  { track: "top_agent", cycleNumber: 1, channel: "email", version: 1, subject: "Professional photography for your listings", body: "Hi {{firstName}},\n\nI'm Dave with Nextdoor Photos. I came across your listings and wanted to introduce myself — we provide professional real estate photography for agents who want their properties to make a strong first impression online.\n\nI'd love to connect and show you our work. Would you be open to a quick meeting?\n\nBest,\nDave" },
  { track: "top_agent", cycleNumber: 1, channel: "email", version: 2, subject: "Helping top agents get more showings", body: "Hi {{firstName}},\n\nGreat listings deserve great photography — that's what we do at Nextdoor Photos.\n\nI work with top agents in your area and would love to show you how our photography can elevate your listings. Can we find 15 minutes to connect?\n\nBest,\nDave | Nextdoor Photos" },
  { track: "top_agent", cycleNumber: 1, channel: "email", version: 3, subject: "Your listings + Nextdoor Photos", body: "Hi {{firstName}},\n\nI'm Dave with Nextdoor Photos and I'd love the chance to support your business with professional real estate photography.\n\nOur agents see better online engagement and more showing requests when listings are photographed well. I'd love to show you our portfolio — when works for a quick chat?\n\nThank you,\nDave" },

  // Top Agent Cycle 2 — text (3 variants)
  { track: "top_agent", cycleNumber: 2, channel: "text", version: 1, subject: null, body: "Hi {{firstName}} — Dave from Nextdoor Photos again. Still interested in connecting! We've had a busy season helping agents in the area — I'd love to show you what we've been working on. Have 15 minutes this week?" },
  { track: "top_agent", cycleNumber: 2, channel: "text", version: 2, subject: null, body: "{{firstName}}, Dave with Nextdoor Photos. I know you're busy — just wanted to check in one more time. We'd love the opportunity to work with you on your next listing. Interested?" },
  { track: "top_agent", cycleNumber: 2, channel: "text", version: 3, subject: null, body: "Hi {{firstName}} — following up from Nextdoor Photos. We specialize in photography that drives showings. If your next listing is coming up, I'd love to connect before it goes live. Free for a quick call?" },

  // Top Agent Cycle 2 — email (3 variants)
  { track: "top_agent", cycleNumber: 2, channel: "email", version: 1, subject: "Following up — Nextdoor Photos", body: "Hi {{firstName}},\n\nI wanted to follow up from my last message. I know your schedule is full, but I'd love just 15 minutes to show you our work and talk about how we could support your listings.\n\nWould this week work for a quick call or coffee?\n\nBest,\nDave | Nextdoor Photos" },
  { track: "top_agent", cycleNumber: 2, channel: "email", version: 2, subject: "Quick update from Nextdoor Photos", body: "Hi {{firstName}},\n\nWe recently completed some great shoots in your area and I thought you might enjoy seeing the results. Photography that shows well online really does move listings faster.\n\nI'd love to share our portfolio with you — are you available for 15 minutes this week?\n\nBest,\nDave" },
  { track: "top_agent", cycleNumber: 2, channel: "email", version: 3, subject: "Still interested in connecting", body: "Hi {{firstName}},\n\nI realize I've reached out a couple of times and I promise to keep this brief: we do exceptional real estate photography and I believe we could be a great fit for your business.\n\nIf timing is ever right, I'd love to connect. Would a quick 15-minute meeting work this week or next?\n\nThank you,\nDave | Nextdoor Photos" },

  // Top Agent Cycle 3 — text (3 variants)
  { track: "top_agent", cycleNumber: 3, channel: "text", version: 1, subject: null, body: "Hi {{firstName}} — Dave from Nextdoor Photos. Last check-in! If you ever need professional photography for a listing, we'd love to be your photographer. Feel free to reach out anytime." },
  { track: "top_agent", cycleNumber: 3, channel: "text", version: 2, subject: null, body: "{{firstName}}, Dave with Nextdoor Photos one last time. We'd love to earn your business — if a listing is coming up and you want to discuss photography, just text me back and I'll get you set up." },
  { track: "top_agent", cycleNumber: 3, channel: "text", version: 3, subject: null, body: "Hi {{firstName}} — final note from Dave at Nextdoor Photos. Our door is always open if you ever want to discuss photography for your listings. Best of luck with your upcoming listings!" },

  // Top Agent Cycle 3 — email (3 variants)
  { track: "top_agent", cycleNumber: 3, channel: "email", version: 1, subject: "Keeping the door open — Nextdoor Photos", body: "Hi {{firstName}},\n\nThis will be my last check-in for now. I've truly enjoyed learning about your work and I'd love to support your listings with professional photography when the time is right.\n\nFeel free to reach out whenever a listing is coming up — we'll take care of you.\n\nBest,\nDave | Nextdoor Photos" },
  { track: "top_agent", cycleNumber: 3, channel: "email", version: 2, subject: "Final note from Nextdoor Photos", body: "Hi {{firstName}},\n\nI'll wrap up my outreach here, but I want to leave you with this: we do great work, and we'd love to be your photography partner whenever you're ready.\n\nNo pressure — just keep us in mind for your next listing.\n\nBest,\nDave" },
  { track: "top_agent", cycleNumber: 3, channel: "email", version: 3, subject: "Thank you, {{firstName}}", body: "Hi {{firstName}},\n\nThank you for your patience with my outreach. I hope we get the chance to work together someday — our goal is always to make listings look their absolute best.\n\nPlease don't hesitate to reach out when the time is right.\n\nWarm regards,\nDave | Nextdoor Photos" },

  // Under-15 Cycle 1 — text (3 variants)
  { track: "under_15", cycleNumber: 1, channel: "text", version: 1, subject: null, body: "Hi {{firstName}} — I'm Dave with Nextdoor Photos. We do professional real estate photography and make it easy to book. Interested in setting up a shoot for your next listing?" },
  { track: "under_15", cycleNumber: 1, channel: "text", version: 2, subject: null, body: "Hi {{firstName}}, Dave from Nextdoor Photos here. Great photography makes listings sell faster — we'd love to help with your next property. Easy to book, fast turnaround. Interested?" },
  { track: "under_15", cycleNumber: 1, channel: "text", version: 3, subject: null, body: "{{firstName}} — Dave with Nextdoor Photos. We make professional listing photos affordable and easy. Looking for a photographer for your next shoot? Let's talk!" },

  // Under-15 Cycle 1 — email (3 variants)
  { track: "under_15", cycleNumber: 1, channel: "email", version: 1, subject: "Professional photography for your next listing", body: "Hi {{firstName}},\n\nI'm Dave with Nextdoor Photos, and I'd love to be your photographer for your next listing.\n\nWe're known for fast turnaround, great pricing, and photos that actually get showings. Let me know if you'd like to book a shoot or have questions about our services.\n\nBest,\nDave" },
  { track: "under_15", cycleNumber: 1, channel: "email", version: 2, subject: "Make your next listing stand out", body: "Hi {{firstName}},\n\nGreat listing photos lead to more showings — it's as simple as that. At Nextdoor Photos, we make professional photography easy and affordable for agents like you.\n\nInterested in booking a shoot for your next property? I'd love to help.\n\nBest,\nDave | Nextdoor Photos" },
  { track: "under_15", cycleNumber: 1, channel: "email", version: 3, subject: "Quick intro — Nextdoor Photos", body: "Hi {{firstName}},\n\nI wanted to introduce myself — I'm Dave with Nextdoor Photos, and we do professional real estate photography in your area.\n\nOur photos are delivered fast, look great online, and help listings get noticed. Would you be open to booking us for your next property?\n\nThank you,\nDave" },

  // Under-15 Cycle 2 — text (3 variants)
  { track: "under_15", cycleNumber: 2, channel: "text", version: 1, subject: null, body: "Hi {{firstName}} — Dave from Nextdoor Photos following up. Have a listing coming up soon? We'd love to help you get great photos. Fast, easy, and affordable. Still interested?" },
  { track: "under_15", cycleNumber: 2, channel: "text", version: 2, subject: null, body: "{{firstName}}, Dave with Nextdoor Photos. Checking in — do you have any upcoming listings where you'd like professional photos? We make it super easy to get started." },
  { track: "under_15", cycleNumber: 2, channel: "text", version: 3, subject: null, body: "Hi {{firstName}} — just following up from Nextdoor Photos. If you have a listing coming up, we'd love to be your photographer. Quick booking, fast turnaround. Interested?" },

  // Under-15 Cycle 2 — email (3 variants)
  { track: "under_15", cycleNumber: 2, channel: "email", version: 1, subject: "Following up — photography for your listings", body: "Hi {{firstName}},\n\nJust wanted to follow up and see if you have any upcoming listings where we could help with photography.\n\nWe make the process incredibly simple — just book online, we show up and shoot, and you get your photos the next day. Would love to work together.\n\nBest,\nDave | Nextdoor Photos" },
  { track: "under_15", cycleNumber: 2, channel: "email", version: 2, subject: "Any listings coming up?", body: "Hi {{firstName}},\n\nI wanted to check in to see if you have any properties coming to market soon. Professional photography can make a huge difference in how quickly listings sell.\n\nWe'd love to be your photographer for your next shoot. Easy to book, great results.\n\nBest,\nDave" },
  { track: "under_15", cycleNumber: 2, channel: "email", version: 3, subject: "Still here — Nextdoor Photos", body: "Hi {{firstName}},\n\nJust a quick follow-up from Nextdoor Photos. We're still here and would love to support your listings with professional photography.\n\nIf you'd like to see our portfolio or discuss pricing, just reply and I'll send it right over.\n\nBest,\nDave | Nextdoor Photos" },

  // Under-15 Cycle 3 — text (3 variants)
  { track: "under_15", cycleNumber: 3, channel: "text", version: 1, subject: null, body: "Hi {{firstName}} — Dave from Nextdoor Photos one last time. If you ever need a photographer for a listing, we'd love to help. Feel free to reach out anytime!" },
  { track: "under_15", cycleNumber: 3, channel: "text", version: 2, subject: null, body: "{{firstName}}, final note from Dave at Nextdoor Photos. We'd love to work with you whenever you have a listing that needs photos. Just text back and we'll get it booked!" },
  { track: "under_15", cycleNumber: 3, channel: "text", version: 3, subject: null, body: "Hi {{firstName}} — last check-in from Nextdoor Photos. We're always here when you need a photographer for your listings. Best of luck out there!" },

  // Under-15 Cycle 3 — email (3 variants)
  { track: "under_15", cycleNumber: 3, channel: "email", version: 1, subject: "Keeping the door open", body: "Hi {{firstName}},\n\nThis is my last note for now — I don't want to take up too much of your inbox.\n\nIf you ever need professional photography for a listing, we'd love to help. Just reach out whenever you're ready.\n\nBest of luck with your business!\nDave | Nextdoor Photos" },
  { track: "under_15", cycleNumber: 3, channel: "email", version: 2, subject: "Final note from Nextdoor Photos", body: "Hi {{firstName}},\n\nI'll wrap up my outreach here. I hope we get the chance to work together someday — when your next listing is ready for professional photos, we're just a text or email away.\n\nBest,\nDave" },
  { track: "under_15", cycleNumber: 3, channel: "email", version: 3, subject: "Thank you for your time, {{firstName}}", body: "Hi {{firstName}},\n\nThank you for bearing with my outreach. Our goal is simply to help agents like you get their listings noticed — and we'd love to do that for you someday.\n\nFeel free to reach out anytime.\n\nWarm regards,\nDave | Nextdoor Photos" },
] as const;

// GET /message-templates
router.get("/message-templates", async (req, res): Promise<void> => {
  const parsed = z
    .object({
      track: z.string().optional(),
      cycleNumber: z.coerce.number().int().optional(),
      channel: z.enum(["text", "email"]).optional(),
    })
    .safeParse(req.query);

  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const existing = await db.select().from(messageTemplatesTable);

  // Auto-seed if empty
  if (existing.length === 0) {
    const seeded = await db
      .insert(messageTemplatesTable)
      .values(SEED_TEMPLATES.map((t) => ({ ...t, cycleNumber: t.cycleNumber ?? null })))
      .returning();
    res.json(seeded.map((t) => ({ ...t, createdAt: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString() })));
    return;
  }

  const { track, cycleNumber, channel } = parsed.data;
  const filtered = existing.filter((t) => {
    if (track && t.track !== track) return false;
    if (cycleNumber !== undefined && t.cycleNumber !== cycleNumber) return false;
    if (channel && t.channel !== channel) return false;
    return true;
  });

  res.json(filtered.map((t) => ({ ...t, createdAt: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString() })));
});

// PATCH /message-templates/:id
router.patch("/message-templates/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id ?? "");
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const parsed = z
    .object({ subject: z.string().optional(), body: z.string().min(1) })
    .safeParse(req.body);

  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [template] = await db
    .update(messageTemplatesTable)
    .set(parsed.data)
    .where(eq(messageTemplatesTable.id, id))
    .returning();

  if (!template) { res.status(404).json({ error: "Template not found" }); return; }

  res.json({ ...template, createdAt: template.createdAt.toISOString(), updatedAt: template.updatedAt.toISOString() });
});

export default router;
