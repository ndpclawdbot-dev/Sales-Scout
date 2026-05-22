const BASE = import.meta.env.VITE_API_URL || "/api";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...init?.headers },
    ...init,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ─── Types ────────────────────────────────────────────────────────────────────

export type Channel = "calls" | "texts" | "emails" | "off";
export type Track = "decision_maker" | "top_agent" | "under_15";
export type ProspectStatus = "pool" | "active" | "inactive" | "removed" | "converted" | "disqualified" | "unresponsive";
export type ActivityKind = "call" | "text" | "email" | "note";
export type ActivityOutcome =
  | "connected" | "voicemail" | "no_answer"
  | "replied" | "no_reply" | "clicked" | "bounced" | "completed";
export type EngagementType =
  | "call_answered" | "text_replied" | "email_clicked"
  | "email_replied" | "substantive_conversation";

export interface TerritoryInfo {
  id: number;
  name: string;
  displayName: string;
  currentChannel: Channel;
}

export interface Prospect {
  id: number;
  zohoId: string | null;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  brokerage: string | null;
  officeAddress: string | null;
  territoryId: number | null;
  track: Track;
  tier: number;
  sprintStep: number;
  sprintStartedAt: string | null;
  sprintCompletedAt: string | null;
  cycleNumber: number;
  cycleStartWeek: number;
  // Decision Maker cadence (track === "decision_maker"): 1..4, null otherwise
  dmWeek: number | null;
  dmWeekStartedAt: string | null;
  engagementCountThisCycle: number;
  engagementScore: number;
  isPriority: boolean;
  hasHadConversation: boolean;
  listingsPerYear: number | null;
  avgPricePoint: number | null;
  hasInhousePhotographer: boolean;
  isActive: boolean;
  status: ProspectStatus;
  conversionType: "shoot_booked" | "meeting_booked" | null;
  convertedAt: string | null;
  disqualifiedReason: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  // enriched fields
  territory: TerritoryInfo | null;
  cycleWeek: number | null;
}

export interface DailyProspect extends Prospect {
  todayAction: "call" | "text" | "email" | "social";
}

export interface Activity {
  id: number;
  prospectId: number;
  kind: ActivityKind;
  outcome: ActivityOutcome | null;
  subject: string | null;
  body: string | null;
  notes: string | null;
  aiSummary: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface Engagement {
  id: number;
  prospectId: number;
  type: EngagementType;
  qualityScore: number | null;
  aiSummary: string | null;
  notes: string | null;
  occurredAt: string;
  createdAt: string;
}

export interface ProspectDetail extends Prospect {
  activities: Activity[];
  engagements: Engagement[];
}

export interface RotationState {
  id: number;
  rotationStartDate: string;
  currentWeekNumber: number;
  territories: (TerritoryInfo & { phaseOffset: number })[];
}

export interface TerritoryStats {
  territory: TerritoryInfo;
  totalActive: number;
  byTrack: { decision_maker: number; top_agent: number; under_15: number };
  byCycle: { 1: number; 2: number; 3: number };
  engagementRate: number;
  conversions: number;
  shootsBooked: number;
  meetingsBooked: number;
}

export interface DashboardStats {
  rotationState: { currentWeekNumber: number; rotationStartDate: string };
  territories: TerritoryStats[];
  totals: { active: number; removed: number; converted: number; disqualified: number };
  recentActivities: {
    id: number;
    kind: ActivityKind;
    outcome: ActivityOutcome | null;
    subject: string | null;
    notes: string | null;
    prospectId: number;
    prospectName: string;
    createdAt: string;
  }[];
}

export interface SyncStatus {
  connected: boolean;
  lastSyncAt: string | null;
  lastSyncStatus: "success" | "error" | "running" | null;
  lastSyncMessage: string | null;
  lastSyncCount: number | null;
  territoryMapping: Record<string, string>; // { ourTerritoryId: zohoTerritoryId }
  dataCenter: string;
}

export interface ZohoTerritory {
  id: string;
  name: string;
  api_name: string;
  reporting_to: { id: string; name: string } | null;
}

export interface MessageTemplate {
  id: number;
  track: string;
  cycleNumber: number | null;
  channel: "text" | "email";
  version: number;
  subject: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface MessageRecipient {
  id: number;
  zohoId: string | null;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  brokerage: string | null;
  track: Track;
  tier: number;
  cycleNumber: number;
  isPriority: boolean;
  listingsPerYear: number | null;
  territory: { id: number; displayName: string } | null;
}

export interface MessageRecipientsResponse {
  weekNumber: number;
  channelTerritories: string[];
  prospects: MessageRecipient[];
  templates: Record<string, { id: number; body: string; subject: string | null; version: number }[]>;
}

// ─── API calls ────────────────────────────────────────────────────────────────

export const api = {
  // Rotation
  getRotation: () => req<RotationState>("/rotation"),
  advanceWeek: () => req<RotationState>("/rotation/advance", { method: "POST" }),

  // Territories
  getTerritories: () => req<(TerritoryInfo & { phaseOffset: number })[]>("/territories"),
  updateTerritory: (id: number, displayName: string) =>
    req<TerritoryInfo>(`/territories/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ displayName }),
    }),
  createTerritory: (displayName: string, phaseOffset: number) =>
    req<TerritoryInfo & { phaseOffset: number }>("/territories", {
      method: "POST",
      body: JSON.stringify({ displayName, phaseOffset }),
    }),
  deleteTerritory: (id: number) => req<void>(`/territories/${id}`, { method: "DELETE" }),

  // Daily action list
  getDaily: () => req<DailyProspect[]>("/prospects/daily"),

  // Prospects
  getProspects: (params?: {
    search?: string;
    track?: Track;
    status?: ProspectStatus;
    territoryId?: number;
    tier?: number;
    page?: number;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.search) q.set("search", params.search);
    if (params?.track) q.set("track", params.track);
    if (params?.status) q.set("status", params.status);
    if (params?.territoryId) q.set("territoryId", String(params.territoryId));
    if (params?.tier) q.set("tier", String(params.tier));
    if (params?.page) q.set("page", String(params.page));
    if (params?.limit) q.set("limit", String(params.limit));
    return req<{ data: Prospect[]; total: number; page: number; pageSize: number }>(
      `/prospects${q.size ? `?${q}` : ""}`
    );
  },
  getProspect: (id: number) => req<ProspectDetail>(`/prospects/${id}`),
  createProspect: (data: {
    firstName: string;
    lastName: string;
    email?: string;
    phone?: string;
    brokerage?: string;
    territoryId?: number;
    track: Track;
    listingsPerYear?: number;
    avgPricePoint?: number;
    notes?: string;
  }) => req<Prospect>("/prospects", { method: "POST", body: JSON.stringify(data) }),
  updateProspect: (id: number, data: Partial<Prospect>) =>
    req<Prospect>(`/prospects/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteProspect: (id: number) => req<void>(`/prospects/${id}`, { method: "DELETE" }),
  moveToPool: (id: number) => req<Prospect>(`/prospects/${id}/move-to-pool`, { method: "POST" }),
  logEngagement: (id: number, data: { type: EngagementType; qualityScore?: number; notes?: string }) =>
    req<Engagement>(`/prospects/${id}/engage`, { method: "POST", body: JSON.stringify(data) }),
  advanceSprint: (id: number) =>
    req<Prospect & { movedToTier2: boolean }>(`/prospects/${id}/advance-sprint`, { method: "POST" }),
  activateProspect: (id: number) =>
    req<Prospect>(`/prospects/${id}/activate`, { method: "POST" }),
  bulkActivate: (data: { ids?: number[]; allMatching?: boolean; track?: Track; territoryId?: number }) =>
    req<{ activated: number }>("/prospects/bulk-activate", { method: "POST", body: JSON.stringify(data) }),

  // Activities
  getActivities: (prospectId?: number) =>
    req<Activity[]>(`/activities${prospectId ? `?prospectId=${prospectId}` : ""}`),
  logActivity: (data: {
    prospectId: number;
    kind: ActivityKind;
    outcome?: ActivityOutcome;
    subject?: string;
    body?: string;
    notes?: string;
  }) => req<Activity>("/activities", { method: "POST", body: JSON.stringify(data) }),
  updateActivity: (id: number, data: { outcome?: ActivityOutcome; notes?: string }) =>
    req<Activity>(`/activities/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteActivity: (id: number) => req<void>(`/activities/${id}`, { method: "DELETE" }),

  // Dashboard
  getDashboard: () => req<DashboardStats>("/dashboard/stats"),

  // Message templates
  getTemplates: (params?: { track?: string; cycleNumber?: number; channel?: "text" | "email" }) => {
    const q = new URLSearchParams();
    if (params?.track) q.set("track", params.track);
    if (params?.cycleNumber !== undefined) q.set("cycleNumber", String(params.cycleNumber));
    if (params?.channel) q.set("channel", params.channel);
    return req<MessageTemplate[]>(`/message-templates${q.size ? `?${q}` : ""}`);
  },
  updateTemplate: (id: number, data: { subject?: string; body: string }) =>
    req<MessageTemplate>(`/message-templates/${id}`, { method: "PATCH", body: JSON.stringify(data) }),

  // Bulk messaging
  getMessageRecipients: (channel: "text" | "email") =>
    req<MessageRecipientsResponse>(`/messages/recipients?channel=${channel}`),
  sendBulk: (data: {
    channel: "text" | "email";
    sends: { prospectId: number; body: string; subject?: string }[];
  }) =>
    req<{ sent: number; failed: { prospectId: number; firstName: string; lastName: string; error: string }[] }>(
      "/messages/send-bulk",
      { method: "POST", body: JSON.stringify(data) }
    ),

  // Zoho sync
  getSyncStatus: () => req<SyncStatus>("/sync/status"),
  getZohoAuthUrl: () => req<{ url: string }>("/sync/zoho/auth-url"),
  getZohoTerritories: () => req<ZohoTerritory[]>("/sync/zoho/territories"),
  saveZohoTerritoryMapping: (mapping: Record<string, string>) =>
    req<{ ok: boolean }>("/sync/zoho/territory-mapping", {
      method: "PATCH",
      body: JSON.stringify({ mapping }),
    }),
  pullFromZoho: () => req<{ synced: number }>("/sync/zoho/pull", { method: "POST" }),
  disconnectZoho: () => req<{ ok: boolean }>("/sync/zoho/disconnect", { method: "DELETE" }),
  resetZohoToPool: () => req<{ ok: boolean; reset: number }>("/sync/zoho/reset-pool", { method: "POST" }),
  syncTerritoryNames: () => req<{ ok: boolean; updated: number }>("/sync/zoho/sync-territory-names", { method: "POST" }),
  reEngageProspect: (id: number) =>
    req<{ reEngaged: boolean }>(`/prospects/${id}/re-engage`, { method: "POST" }),
  reEngageDecisionMaker: (id: number) =>
    req<{ reEngagedDm: boolean }>(`/prospects/${id}/re-engage-dm`, { method: "POST" }),
};
