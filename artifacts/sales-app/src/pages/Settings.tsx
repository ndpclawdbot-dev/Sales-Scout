import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import { api, type ZohoTerritory, type SyncStatus } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Link2Off,
  Loader2,
  RefreshCw,
  Save,
  Unlink,
  Plus,
  Pencil,
  Trash2,
  X,
} from "lucide-react";

// ─── Zoho connection section ──────────────────────────────────────────────────

function ZohoSection() {
  const qc = useQueryClient();
  const [location] = useLocation();
  const [flashMsg, setFlashMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [draftMapping, setDraftMapping] = useState<Record<string, string>>({});
  const [mappingDirty, setMappingDirty] = useState(false);

  const { data: status, isLoading: statusLoading } = useQuery<SyncStatus>({
    queryKey: ["syncStatus"],
    queryFn: api.getSyncStatus,
    refetchInterval: (q) => (q.state.data?.lastSyncStatus === "running" ? 2000 : false),
  });

  const { data: zohoTerritories } = useQuery<ZohoTerritory[]>({
    queryKey: ["zohoTerritories"],
    queryFn: api.getZohoTerritories,
    enabled: status?.connected === true,
    retry: false,
  });

  const { data: ourTerritories } = useQuery({
    queryKey: ["territories"],
    queryFn: api.getTerritories,
  });

  // Detect OAuth callback result in URL (?zoho=connected or ?zoho=error)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const zoho = params.get("zoho");
    const msg = params.get("msg");
    if (zoho === "connected") {
      setFlashMsg({ type: "success", text: "Zoho CRM connected successfully!" });
      qc.invalidateQueries({ queryKey: ["syncStatus"] });
      window.history.replaceState({}, "", "/settings");
    } else if (zoho === "error") {
      setFlashMsg({ type: "error", text: msg ?? "Zoho authorization failed" });
      window.history.replaceState({}, "", "/settings");
    }
  }, [location, qc]);

  // Seed draft mapping from saved mapping
  useEffect(() => {
    if (status?.territoryMapping && !mappingDirty) {
      setDraftMapping(status.territoryMapping);
    }
  }, [status?.territoryMapping, mappingDirty]);

  const connectMutation = useMutation({
    mutationFn: async () => {
      const { url } = await api.getZohoAuthUrl();
      window.location.href = url;
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: api.disconnectZoho,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["syncStatus"] });
      setFlashMsg({ type: "success", text: "Zoho CRM disconnected." });
    },
  });

  const saveMappingMutation = useMutation({
    mutationFn: () => api.saveZohoTerritoryMapping(draftMapping),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["syncStatus"] });
      setMappingDirty(false);
      setFlashMsg({ type: "success", text: "Territory mapping saved." });
    },
  });

  const pullMutation = useMutation({
    mutationFn: api.pullFromZoho,
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["syncStatus"] });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      setFlashMsg({ type: "success", text: `Sync complete — ${data.synced} contacts imported.` });
    },
    onError: (err: Error) => {
      qc.invalidateQueries({ queryKey: ["syncStatus"] });
      setFlashMsg({ type: "error", text: err.message });
    },
  });

  const resetPoolMutation = useMutation({
    mutationFn: api.resetZohoToPool,
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["prospects"] });
      setFlashMsg({ type: "success", text: `Reset ${data.reset} Zoho contacts back to pool.` });
    },
    onError: (err: Error) => setFlashMsg({ type: "error", text: err.message }),
  });

  const syncNamesMutation = useMutation({
    mutationFn: api.syncTerritoryNames,
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["territories"] });
      setFlashMsg({ type: "success", text: `Updated ${data.updated} territory name${data.updated !== 1 ? "s" : ""} from Zoho.` });
    },
    onError: (err: Error) => setFlashMsg({ type: "error", text: err.message }),
  });

  const isRunning = status?.lastSyncStatus === "running" || pullMutation.isPending;
  const connected = status?.connected;

  const workingZohoTerritories = zohoTerritories?.filter(
    (t) => t.reporting_to !== null
  ) ?? [];

  function setTerritoryMap(ourId: string, zohoId: string) {
    setDraftMapping((prev) => ({ ...prev, [ourId]: zohoId }));
    setMappingDirty(true);
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Link2 className="h-5 w-5" />
            Zoho CRM
          </CardTitle>
          {statusLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : connected ? (
            <Badge className="bg-teal-100 text-teal-700 border-teal-200">Connected</Badge>
          ) : (
            <Badge variant="secondary">Not connected</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-5">

        {/* Flash messages */}
        {flashMsg && (
          <div
            className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${
              flashMsg.type === "success"
                ? "bg-teal-50 text-teal-700"
                : "bg-red-50 text-red-700"
            }`}
          >
            {flashMsg.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            {flashMsg.text}
          </div>
        )}

        {!connected ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Connect to Zoho CRM to pull your agents and offices into Sales Scout.
              Make sure <code className="rounded bg-muted px-1 text-xs">ZOHO_CLIENT_ID</code> and{" "}
              <code className="rounded bg-muted px-1 text-xs">ZOHO_CLIENT_SECRET</code> are set in{" "}
              <code className="rounded bg-muted px-1 text-xs">artifacts/api-server/.env</code>.
            </p>
            <Button
              onClick={() => connectMutation.mutate()}
              disabled={connectMutation.isPending}
            >
              {connectMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Link2 className="mr-2 h-4 w-4" />
              )}
              Connect to Zoho CRM
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Last sync status */}
            <div className="rounded-md border bg-muted/30 p-3 text-sm space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Last sync</span>
                <span>
                  {status?.lastSyncAt
                    ? new Date(status.lastSyncAt).toLocaleString()
                    : "Never"}
                </span>
              </div>
              {status?.lastSyncMessage && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Result</span>
                  <span
                    className={
                      status.lastSyncStatus === "error" ? "text-red-600" : "text-teal-600"
                    }
                  >
                    {status.lastSyncMessage}
                  </span>
                </div>
              )}
            </div>

            {/* Territory mapping */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-medium text-sm">Territory Mapping</h3>
                {mappingDirty && (
                  <Button
                    size="sm"
                    onClick={() => saveMappingMutation.mutate()}
                    disabled={saveMappingMutation.isPending}
                  >
                    {saveMappingMutation.isPending ? (
                      <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                    ) : (
                      <Save className="mr-1.5 h-3 w-3" />
                    )}
                    Save Mapping
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Map each of your local territories to the corresponding Zoho territory.
                Only contacts in mapped territories will be imported.
              </p>

              {workingZohoTerritories.length === 0 && (
                <p className="text-xs text-muted-foreground italic">
                  Loading Zoho territories…
                </p>
              )}

              <div className="grid gap-2">
                {(ourTerritories ?? []).map((our) => (
                  <div key={our.id} className="flex items-center gap-3">
                    <span className="w-32 shrink-0 text-sm font-medium">
                      {our.displayName}
                    </span>
                    <Select
                      value={draftMapping[String(our.id)] ?? "__none__"}
                      onValueChange={(val) =>
                        setTerritoryMap(String(our.id), val === "__none__" ? "" : val)
                      }
                    >
                      <SelectTrigger className="flex-1">
                        <SelectValue placeholder="Select Zoho territory…" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">— Not mapped —</SelectItem>
                        {workingZohoTerritories.map((zt) => (
                          <SelectItem key={zt.id} value={zt.id}>
                            {zt.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </div>

            {/* Sync + disconnect actions */}
            <div className="flex items-center gap-3">
              <Button
                onClick={() => pullMutation.mutate()}
                disabled={isRunning}
                className="flex-1"
              >
                {isRunning ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="mr-2 h-4 w-4" />
                )}
                {isRunning ? "Syncing…" : "Pull from Zoho"}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  if (confirm("Disconnect Zoho CRM? Your existing prospect data will be kept.")) {
                    disconnectMutation.mutate();
                  }
                }}
                disabled={disconnectMutation.isPending || isRunning}
              >
                <Unlink className="mr-2 h-4 w-4" />
                Disconnect
              </Button>
            </div>

            {/* Data management actions */}
            <div className="rounded-md border border-dashed border-muted-foreground/30 p-3 space-y-2">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Data Management</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => syncNamesMutation.mutate()}
                  disabled={syncNamesMutation.isPending}
                >
                  {syncNamesMutation.isPending ? (
                    <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-1.5 h-3 w-3" />
                  )}
                  Sync Territory Names from Zoho
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-red-200 text-red-700 hover:bg-red-50"
                  onClick={() => {
                    if (confirm("Reset all Zoho-imported contacts back to Pool status? This will remove them from active rotation. Manually-added contacts are unaffected.")) {
                      resetPoolMutation.mutate();
                    }
                  }}
                  disabled={resetPoolMutation.isPending}
                >
                  {resetPoolMutation.isPending ? (
                    <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                  ) : null}
                  Reset Zoho Contacts to Pool
                </Button>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              <strong>Track assignment:</strong> Broker segment → Decision Maker · 15+ listings/yr → Top Agent · All others → Under-15.
              Existing outreach history is preserved on re-sync.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Territory management section ────────────────────────────────────────────

const PHASE_LABELS = ["Calls → Texts → Emails → Off", "Texts → Emails → Off → Calls", "Emails → Off → Calls → Texts", "Off → Calls → Texts → Emails"];

function TerritoriesSection() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhase, setNewPhase] = useState("0");

  const { data: territories, isLoading } = useQuery({
    queryKey: ["territories"],
    queryFn: api.getTerritories,
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) => api.updateTerritory(id, name),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["territories"] });
      qc.invalidateQueries({ queryKey: ["rotation"] });
      setEditingId(null);
      toast({ title: "Territory renamed" });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const createMutation = useMutation({
    mutationFn: () => api.createTerritory(newName.trim(), parseInt(newPhase)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["territories"] });
      setShowAdd(false);
      setNewName("");
      setNewPhase("0");
      toast({ title: "Territory added" });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: api.deleteTerritory,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["territories"] });
      toast({ title: "Territory deleted" });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Territory Management</CardTitle>
          <Button size="sm" variant="outline" onClick={() => setShowAdd(true)} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            Add Territory
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Territories determine which prospects belong to which rotation group. Each territory follows a 4-week channel cycle (Calls → Texts → Emails → Off), offset by phase.
        </p>

        {isLoading ? (
          <div className="space-y-2">
            {[...Array(4)].map((_, i) => <div key={i} className="h-12 rounded-md bg-muted animate-pulse" />)}
          </div>
        ) : (
          <div className="divide-y divide-border rounded-md border">
            {(territories ?? []).map((t) => (
              <div key={t.id} className="flex items-center gap-3 px-4 py-3">
                {editingId === t.id ? (
                  <div className="flex items-center gap-2 flex-1">
                    <Input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="h-8 text-sm flex-1"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && editName.trim()) renameMutation.mutate({ id: t.id, name: editName.trim() });
                        if (e.key === "Escape") setEditingId(null);
                      }}
                    />
                    <Button
                      size="sm"
                      className="h-8 px-3"
                      disabled={!editName.trim() || renameMutation.isPending}
                      onClick={() => renameMutation.mutate({ id: t.id, name: editName.trim() })}
                    >
                      {renameMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setEditingId(null)}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm">{t.displayName}</p>
                      <p className="text-xs text-muted-foreground">Phase {t.phaseOffset} · {PHASE_LABELS[t.phaseOffset]}</p>
                    </div>
                    <button
                      className="text-muted-foreground hover:text-foreground transition-colors p-1.5 rounded hover:bg-muted"
                      onClick={() => { setEditingId(t.id); setEditName(t.displayName); }}
                      title="Rename"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      className="text-muted-foreground hover:text-red-600 transition-colors p-1.5 rounded hover:bg-red-50"
                      title="Delete"
                      onClick={() => {
                        if (confirm(`Delete "${t.displayName}"? This cannot be undone. Any prospects assigned to this territory must be reassigned first.`)) {
                          deleteMutation.mutate(t.id);
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            ))}

            {showAdd && (
              <div className="flex items-end gap-2 px-4 py-3 bg-muted/30">
                <div className="flex-1 space-y-1">
                  <Label className="text-xs">Territory Name</Label>
                  <Input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Tampa Bay"
                    className="h-8 text-sm"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newName.trim()) createMutation.mutate();
                      if (e.key === "Escape") { setShowAdd(false); setNewName(""); }
                    }}
                  />
                </div>
                <div className="w-32 space-y-1">
                  <Label className="text-xs">Phase Offset</Label>
                  <Select value={newPhase} onValueChange={setNewPhase}>
                    <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">0 — Calls first</SelectItem>
                      <SelectItem value="1">1 — Texts first</SelectItem>
                      <SelectItem value="2">2 — Emails first</SelectItem>
                      <SelectItem value="3">3 — Off first</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  size="sm"
                  className="h-8"
                  disabled={!newName.trim() || createMutation.isPending}
                  onClick={() => createMutation.mutate()}
                >
                  {createMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : "Add"}
                </Button>
                <Button size="sm" variant="ghost" className="h-8" onClick={() => { setShowAdd(false); setNewName(""); }}>
                  Cancel
                </Button>
              </div>
            )}
          </div>
        )}

        <p className="text-xs text-muted-foreground">
          Tip: If your territories are connected to Zoho, use <strong>Settings → Zoho CRM → Sync Territory Names from Zoho</strong> to automatically fill in names from your Zoho territory mapping.
        </p>
      </CardContent>
    </Card>
  );
}

// ─── Message template editor ──────────────────────────────────────────────────

function TemplatesSection() {
  const qc = useQueryClient();
  const [track, setTrack] = useState("under_15");
  const [channel, setChannel] = useState<"text" | "email">("text");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState("");

  const { data: templates } = useQuery({
    queryKey: ["templates", track, channel],
    queryFn: () => api.getTemplates({ track, channel }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: number; body: string }) =>
      api.updateTemplate(id, { body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["templates"] });
      setEditingId(null);
    },
  });

  function startEdit(t: { id: number; body: string }) {
    setEditingId(t.id);
    setDraft(t.body);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Message Templates</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2 flex-wrap">
          {(["under_15", "top_agent", "decision_maker"] as const).map((t) => (
            <Button
              key={t}
              size="sm"
              variant={track === t ? "default" : "outline"}
              onClick={() => setTrack(t)}
            >
              {t === "decision_maker" ? "Decision Maker" : t === "top_agent" ? "Top Agent" : "Under-15"}
            </Button>
          ))}
          <div className="flex gap-2 ml-auto">
            {(["text", "email"] as const).map((c) => (
              <Button
                key={c}
                size="sm"
                variant={channel === c ? "default" : "outline"}
                onClick={() => setChannel(c)}
              >
                {c === "text" ? "Text" : "Email"}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {(templates ?? []).map((t) => (
            <div key={t.id} className="rounded-md border p-3 space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Version {t.version}
                  {t.cycleNumber ? ` · Cycle ${t.cycleNumber}` : ""}
                  {t.subject ? ` · ${t.subject}` : ""}
                </span>
                {editingId !== t.id && (
                  <Button size="sm" variant="ghost" onClick={() => startEdit(t)}>
                    Edit
                  </Button>
                )}
              </div>
              {editingId === t.id ? (
                <div className="space-y-2">
                  <Textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={6}
                    className="font-mono text-sm"
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => updateMutation.mutate({ id: t.id, body: draft })}
                      disabled={updateMutation.isPending}
                    >
                      {updateMutation.isPending ? (
                        <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                      ) : (
                        <Save className="mr-1.5 h-3 w-3" />
                      )}
                      Save
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-sm whitespace-pre-wrap text-muted-foreground">{t.body}</p>
              )}
            </div>
          ))}
          {templates?.length === 0 && (
            <p className="text-sm text-muted-foreground italic">No templates for this combination.</p>
          )}
        </div>

        <div className="rounded-md border bg-muted/30 p-3 text-xs space-y-1">
          <p className="font-medium">Merge fields</p>
          <p className="text-muted-foreground">
            {"{{first_name}}"} · {"{{last_name}}"} · {"{{brokerage}}"} · {"{{listings_per_year}}"}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Main Settings page ───────────────────────────────────────────────────────

export default function Settings() {
  return (
    <div className="p-6 space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Manage integrations, message templates, and system configuration.
        </p>
      </div>

      <ZohoSection />
      <TerritoriesSection />
      <TemplatesSection />

      <Card>
        <CardHeader>
          <CardTitle>Phase Roadmap</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2 text-sm">
            {[
              { phase: "Phase 1", label: "Core engine — territory rotation, daily action list, sprint/cycle tracking", done: true },
              { phase: "Phase 2", label: "Zoho CRM sync — pull agent & office data", done: true },
              { phase: "Phase 3", label: "AI features — call summarization, engagement scoring, message generation", done: false },
              { phase: "Phase 4", label: "Messaging — RingCentral click-to-call, Twilio SMS, bulk email", done: false },
            ].map(({ phase, label, done }) => (
              <div key={phase} className="flex items-start gap-3">
                <Badge
                  className={done ? "bg-teal-100 text-teal-700 border-teal-200 shrink-0" : "shrink-0"}
                  variant={done ? undefined : "outline"}
                >
                  {done ? "✓" : "·"} {phase}
                </Badge>
                <span className={done ? "" : "text-muted-foreground"}>{label}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
