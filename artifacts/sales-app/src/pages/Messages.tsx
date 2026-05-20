import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type MessageRecipient } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { MessageSquare, Mail, Send, Star, Pencil, CheckCircle2, RotateCcw } from "lucide-react";

// ─── Constants ────────────────────────────────────────────────────────────────

const TRACK_LABELS: Record<string, string> = {
  decision_maker: "Decision Maker",
  top_agent: "Top Agent",
  under_15: "Under-15",
};

const TRACK_BADGE: Record<string, string> = {
  decision_maker: "bg-orange-50 border-orange-200 text-orange-700",
  top_agent: "bg-blue-50 border-blue-200 text-blue-700",
  under_15: "bg-teal-50 border-teal-200 text-teal-700",
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function groupKey(p: MessageRecipient): string {
  return `${p.track}:${p.track === "decision_maker" ? "null" : p.cycleNumber}`;
}

function groupLabel(key: string): string {
  const [track, cycle] = key.split(":");
  const base = TRACK_LABELS[track] ?? track;
  return cycle === "null" ? base : `${base} — Cycle ${cycle}`;
}

function mergeBody(body: string, p: MessageRecipient): string {
  return body
    .replace(/\{\{firstName\}\}/g, p.firstName)
    .replace(/\{\{lastName\}\}/g, p.lastName)
    .replace(/\{\{brokerage\}\}/g, p.brokerage ?? "your office")
    .replace(/\{\{territory\}\}/g, p.territory?.displayName ?? "your area");
}

const SKIPS_KEY = "sales-scout-msg-skips";

function loadSkips(channel: "text" | "email"): Set<number> {
  try {
    const stored = JSON.parse(localStorage.getItem(SKIPS_KEY) ?? "{}") as Record<string, number[]>;
    return new Set(stored[channel] ?? []);
  } catch {
    return new Set();
  }
}

function saveSkips(channel: "text" | "email", skips: Set<number>): void {
  try {
    const stored = JSON.parse(localStorage.getItem(SKIPS_KEY) ?? "{}") as Record<string, number[]>;
    stored[channel] = [...skips];
    localStorage.setItem(SKIPS_KEY, JSON.stringify(stored));
  } catch { /* ignore */ }
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function Messages() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [channel, setChannel] = useState<"text" | "email">("text");

  // Deselected contacts — persisted per-channel in localStorage
  const [skips, setSkips] = useState<Set<number>>(() => loadSkips("text"));

  // Per-prospect custom message overrides
  const [customBodies, setCustomBodies] = useState<Map<number, string>>(new Map());

  // Custom message modal
  const [customModalId, setCustomModalId] = useState<number | null>(null);
  const [customDraft, setCustomDraft] = useState("");

  // Per track:cycle template editing state
  const [templateVersions, setTemplateVersions] = useState<Record<string, number>>({});
  const [editedBodies, setEditedBodies] = useState<Record<string, string>>({});
  const [editedSubjects, setEditedSubjects] = useState<Record<string, string>>({});

  // IDs sent this session (for visual confirmation)
  const [sentIds, setSentIds] = useState<Set<number>>(new Set());
  // IDs that failed to send (id → error message)
  const [failedIds, setFailedIds] = useState<Map<number, string>>(new Map());

  const { data, isLoading } = useQuery({
    queryKey: ["messages-recipients", channel],
    queryFn: () => api.getMessageRecipients(channel),
    staleTime: 60_000,
  });

  // Reload skips when channel tab changes
  useEffect(() => {
    setSkips(loadSkips(channel));
    setSentIds(new Set());
    setFailedIds(new Map());
  }, [channel]);

  const prospects = data?.prospects ?? [];
  const templates = data?.templates ?? {};

  // Selected = all prospects not in skips
  const selectedIds = useMemo(
    () => new Set(prospects.filter((p) => !skips.has(p.id)).map((p) => p.id)),
    [prospects, skips]
  );

  // Group prospects by track:cycle
  const groups = useMemo(() => {
    const map = new Map<string, MessageRecipient[]>();
    for (const p of prospects) {
      const key = groupKey(p);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    }
    return map;
  }, [prospects]);

  // ── Selection helpers ──────────────────────────────────────────────────────

  const toggleSkip = (id: number) => {
    setSkips((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveSkips(channel, next);
      return next;
    });
  };

  const selectAll = () => {
    setSkips((prev) => {
      const next = new Set(prev);
      for (const p of prospects) next.delete(p.id);
      saveSkips(channel, next);
      return next;
    });
  };

  const deselectAll = () => {
    setSkips((prev) => {
      const next = new Set(prev);
      for (const p of prospects) next.add(p.id);
      saveSkips(channel, next);
      return next;
    });
  };

  // ── Template resolution ────────────────────────────────────────────────────

  const getGroupTemplate = (key: string): { body: string; subject: string | null } => {
    const version = templateVersions[key] ?? 1;
    const versions = templates[key] ?? [];
    const tmpl = versions.find((v) => v.version === version) ?? versions[0];
    return {
      body: editedBodies[key] ?? tmpl?.body ?? "",
      subject: key in editedSubjects ? editedSubjects[key] : (tmpl?.subject ?? null),
    };
  };

  const getProspectBody = (p: MessageRecipient): { body: string; subject: string | null } => {
    const custom = customBodies.get(p.id);
    if (custom !== undefined) return { body: custom, subject: null };
    const { body, subject } = getGroupTemplate(groupKey(p));
    return {
      body: mergeBody(body, p),
      subject: subject ? mergeBody(subject, p) : null,
    };
  };

  // ── Send mutation ──────────────────────────────────────────────────────────

  const sendMutation = useMutation({
    mutationFn: (sends: { prospectId: number; body: string; subject?: string }[]) =>
      api.sendBulk({ channel, sends }),
    onSuccess: (result, sends) => {
      const failedSet = new Map(result.failed.map((f) => [f.prospectId, f.error]));
      const successIds = sends.map((s) => s.prospectId).filter((id) => !failedSet.has(id));
      setSentIds((prev) => new Set([...prev, ...successIds]));
      if (failedSet.size > 0) setFailedIds((prev) => new Map([...prev, ...failedSet]));

      if (result.sent > 0) {
        toast({
          title: `${result.sent} ${channel === "text" ? "text" : "email"}${result.sent !== 1 ? "s" : ""} logged as sent`,
        });
      }
      if (result.failed.length > 0) {
        const names = result.failed.slice(0, 3).map((f) => `${f.firstName} ${f.lastName}`).join(", ");
        const extra = result.failed.length > 3 ? ` +${result.failed.length - 3} more` : "";
        toast({
          title: `${result.failed.length} SMS failed`,
          description: `${names}${extra}`,
          variant: "destructive",
        });
      }

      qc.invalidateQueries({ queryKey: ["prospects"] });
      setCustomModalId(null);
    },
    onError: (err: Error) =>
      toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const handleSendAll = () => {
    const selected = prospects.filter((p) => selectedIds.has(p.id));
    const sends = selected.map((p) => {
      const { body, subject } = getProspectBody(p);
      return { prospectId: p.id, body, ...(subject ? { subject } : {}) };
    });
    sendMutation.mutate(sends);
  };

  // ── Custom message modal ───────────────────────────────────────────────────

  const openCustomModal = (p: MessageRecipient) => {
    const existing = customBodies.get(p.id);
    setCustomDraft(
      existing !== undefined ? existing : mergeBody(getGroupTemplate(groupKey(p)).body, p)
    );
    setCustomModalId(p.id);
  };

  const saveCustomDraft = () => {
    if (customModalId === null) return;
    if (customDraft.trim()) {
      setCustomBodies((prev) => new Map(prev).set(customModalId, customDraft));
    } else {
      setCustomBodies((prev) => {
        const m = new Map(prev);
        m.delete(customModalId);
        return m;
      });
    }
    setCustomModalId(null);
  };

  const sendCustomNow = (p: MessageRecipient) => {
    const body = customDraft.trim() || getProspectBody(p).body;
    if (customDraft.trim()) {
      setCustomBodies((prev) => new Map(prev).set(p.id, customDraft));
    }
    sendMutation.mutate([{ prospectId: p.id, body }]);
  };

  const removeCustomBody = (id: number) => {
    setCustomBodies((prev) => {
      const m = new Map(prev);
      m.delete(id);
      return m;
    });
    setCustomModalId(null);
  };

  const customModalProspect = customModalId !== null
    ? (prospects.find((p) => p.id === customModalId) ?? null)
    : null;

  const selectedCount = selectedIds.size;
  const allSelected = selectedCount === prospects.length && prospects.length > 0;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="p-6 space-y-5 max-w-7xl">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">Messages</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          {data ? (
            <>
              Week {data.weekNumber} outreach
              {data.channelTerritories.length > 0 && (
                <span className="ml-2 text-slate-400">
                  · {data.channelTerritories.join(" · ")}
                </span>
              )}
            </>
          ) : (
            "Loading rotation…"
          )}
        </p>
      </div>

      {/* Channel tabs */}
      <div className="flex gap-0 border-b">
        {(["text", "email"] as const).map((ch) => (
          <button
            key={ch}
            onClick={() => setChannel(ch)}
            className={`flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
              channel === ch
                ? "border-[#F15A28] text-[#F15A28]"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {ch === "text" ? (
              <MessageSquare className="w-4 h-4" />
            ) : (
              <Mail className="w-4 h-4" />
            )}
            {ch === "text" ? "Texts" : "Emails"}
          </button>
        ))}
      </div>

      {/* Main content */}
      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className="lg:col-span-3 space-y-3">
            {[...Array(6)].map((_, i) => (
              <Skeleton key={i} className="h-12 rounded-xl" />
            ))}
          </div>
          <div className="lg:col-span-2 space-y-4">
            <Skeleton className="h-48 rounded-xl" />
          </div>
        </div>
      ) : prospects.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <MessageSquare className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No recipients this week</p>
          <p className="text-sm mt-1">
            No territories are currently scheduled for{" "}
            {channel === "text" ? "texts" : "emails"} this week.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          {/* ── Left: Prospect list ────────────────────────────────────────── */}
          <div className="lg:col-span-3">
            <Card className="shadow-sm">
              <CardHeader className="pb-3 pt-4 px-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Checkbox
                      checked={allSelected}
                      onCheckedChange={(checked) =>
                        checked ? selectAll() : deselectAll()
                      }
                    />
                    <span className="text-sm text-muted-foreground">
                      {selectedCount} of {prospects.length} selected
                    </span>
                  </div>
                  <Button
                    size="sm"
                    className="bg-[#F15A28] hover:bg-[#d64e22] gap-1.5"
                    disabled={selectedCount === 0 || sendMutation.isPending}
                    onClick={handleSendAll}
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendMutation.isPending
                      ? "Logging…"
                      : `Send ${selectedCount}`}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="px-4 pb-4">
                <div className="max-h-[72vh] overflow-y-auto space-y-0.5 pr-1">
                  {[...groups.entries()].map(([key, groupProspects]) => {
                    const groupSelected = groupProspects.filter(
                      (p) => !skips.has(p.id)
                    ).length;

                    return (
                      <div key={key}>
                        {/* Group header */}
                        <div className="flex items-center gap-2 pt-4 pb-1.5 px-1 first:pt-0">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            {groupLabel(key)}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {groupSelected}/{groupProspects.length}
                          </span>
                        </div>

                        {/* Prospect rows */}
                        {groupProspects.map((p) => {
                          const isSelected = !skips.has(p.id);
                          const isSent = sentIds.has(p.id);
                          const isFailed = failedIds.has(p.id);
                          const hasCustom = customBodies.has(p.id);

                          return (
                            <div
                              key={p.id}
                              className={`flex items-center gap-2.5 py-2 px-2 rounded-lg transition-colors cursor-pointer select-none ${
                                isFailed
                                  ? "bg-red-50/60"
                                  : isSent
                                  ? "bg-teal-50/60"
                                  : isSelected
                                  ? "hover:bg-muted/40"
                                  : "opacity-40 hover:opacity-60"
                              }`}
                              onClick={() => toggleSkip(p.id)}
                            >
                              <Checkbox
                                checked={isSelected}
                                onCheckedChange={() => toggleSkip(p.id)}
                                onClick={(e) => e.stopPropagation()}
                              />
                              {p.isPriority && (
                                <Star className="w-3 h-3 text-[#F15A28] fill-[#F15A28] flex-shrink-0" />
                              )}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-sm font-medium">
                                    {p.firstName} {p.lastName}
                                  </span>
                                  {isSent && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 flex-shrink-0" />
                                  )}
                                  {isFailed && (
                                    <span
                                      title={failedIds.get(p.id)}
                                      className="text-[10px] bg-red-50 text-red-600 border border-red-200 px-1.5 py-0.5 rounded font-medium flex-shrink-0"
                                    >
                                      SMS failed
                                    </span>
                                  )}
                                  {hasCustom && (
                                    <span className="text-[10px] bg-[#2864AA]/10 text-[#2864AA] px-1.5 py-0.5 rounded font-medium flex-shrink-0">
                                      Custom
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground truncate">
                                  {p.brokerage ?? p.territory?.displayName ?? "—"}
                                  {p.listingsPerYear != null
                                    ? ` · ${p.listingsPerYear}/yr`
                                    : ""}
                                </p>
                              </div>
                              <button
                                title="Customize message"
                                className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted flex-shrink-0"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openCustomModal(p);
                                }}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* ── Right: Template editor per group ──────────────────────────── */}
          <div className="lg:col-span-2 space-y-4 max-h-[80vh] overflow-y-auto pr-1">
            {[...groups.entries()].map(([key, groupProspects]) => {
              const versions = templates[key] ?? [];
              const version = templateVersions[key] ?? 1;
              const { body, subject } = getGroupTemplate(key);
              const exampleProspect = groupProspects[0];
              const preview = exampleProspect ? mergeBody(body, exampleProspect) : null;
              const isEdited = key in editedBodies || key in editedSubjects;

              return (
                <Card key={key} className="shadow-sm">
                  <CardHeader className="pb-2 pt-4 px-4">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-sm leading-tight">
                        {groupLabel(key)}
                      </CardTitle>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <Badge
                          className={`text-[10px] border ${
                            TRACK_BADGE[key.split(":")[0]] ?? ""
                          }`}
                        >
                          {groupProspects.filter((p) => !skips.has(p.id)).length}{" "}
                          selected
                        </Badge>
                        {versions.length > 1 && (
                          <Select
                            value={String(version)}
                            onValueChange={(v) => {
                              const ver = parseInt(v);
                              setTemplateVersions((prev) => ({
                                ...prev,
                                [key]: ver,
                              }));
                              // Clear edits when switching version
                              setEditedBodies((prev) => {
                                const n = { ...prev };
                                delete n[key];
                                return n;
                              });
                              setEditedSubjects((prev) => {
                                const n = { ...prev };
                                delete n[key];
                                return n;
                              });
                            }}
                          >
                            <SelectTrigger className="h-7 text-xs w-20">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {versions.map((v) => (
                                <SelectItem
                                  key={v.version}
                                  value={String(v.version)}
                                >
                                  v{v.version}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="px-4 pb-4 space-y-2">
                    {channel === "email" && (
                      <div>
                        <label className="text-[11px] text-muted-foreground mb-1 block">
                          Subject
                        </label>
                        <input
                          className="w-full text-xs border rounded-md px-2.5 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                          value={subject ?? ""}
                          onChange={(e) =>
                            setEditedSubjects((prev) => ({
                              ...prev,
                              [key]: e.target.value,
                            }))
                          }
                          placeholder="Subject line…"
                        />
                      </div>
                    )}

                    <Textarea
                      value={body}
                      onChange={(e) =>
                        setEditedBodies((prev) => ({
                          ...prev,
                          [key]: e.target.value,
                        }))
                      }
                      rows={channel === "email" ? 7 : 4}
                      className="text-xs font-mono resize-none"
                    />

                    <div className="flex items-center justify-between">
                      <p className="text-[10px] text-muted-foreground">
                        <code className="bg-muted px-1 rounded">
                          {"{{firstName}}"}
                        </code>{" "}
                        <code className="bg-muted px-1 rounded">
                          {"{{brokerage}}"}
                        </code>{" "}
                        <code className="bg-muted px-1 rounded">
                          {"{{territory}}"}
                        </code>
                      </p>
                      {isEdited && (
                        <button
                          className="text-[10px] text-muted-foreground hover:text-foreground flex items-center gap-0.5"
                          onClick={() => {
                            setEditedBodies((prev) => {
                              const n = { ...prev };
                              delete n[key];
                              return n;
                            });
                            setEditedSubjects((prev) => {
                              const n = { ...prev };
                              delete n[key];
                              return n;
                            });
                          }}
                        >
                          <RotateCcw className="w-3 h-3" /> Reset
                        </button>
                      )}
                    </div>

                    {preview && preview !== body && exampleProspect && (
                      <details className="text-xs">
                        <summary className="text-muted-foreground cursor-pointer select-none">
                          Preview for {exampleProspect.firstName}
                        </summary>
                        <p className="mt-1.5 p-2.5 bg-muted/50 rounded-md text-xs whitespace-pre-wrap leading-relaxed">
                          {preview}
                        </p>
                      </details>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Custom message modal ─────────────────────────────────────────────── */}
      <Dialog
        open={customModalId !== null}
        onOpenChange={(open) => {
          if (!open) setCustomModalId(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Custom message —{" "}
              {customModalProspect?.firstName} {customModalProspect?.lastName}
            </DialogTitle>
          </DialogHeader>
          {customModalProspect && (
            <div className="space-y-3 pt-1">
              <p className="text-xs text-muted-foreground">
                {customModalProspect.brokerage ?? customModalProspect.territory?.displayName}
                {" · "}
                {TRACK_LABELS[customModalProspect.track]}
                {" · Cycle "}
                {customModalProspect.cycleNumber}
              </p>
              <Textarea
                value={customDraft}
                onChange={(e) => setCustomDraft(e.target.value)}
                rows={7}
                className="text-sm font-mono"
                placeholder="Custom message for this person…"
                autoFocus
              />
              <div className="flex gap-2 flex-wrap">
                <Button
                  size="sm"
                  className="bg-[#F15A28] hover:bg-[#d64e22] gap-1.5"
                  disabled={sendMutation.isPending}
                  onClick={() => sendCustomNow(customModalProspect)}
                >
                  <Send className="w-3.5 h-3.5" />
                  Send Now
                </Button>
                <Button size="sm" variant="outline" onClick={saveCustomDraft}>
                  Save for Send All
                </Button>
                {customBodies.has(customModalId!) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground"
                    onClick={() => removeCustomBody(customModalId!)}
                  >
                    Remove Custom
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
