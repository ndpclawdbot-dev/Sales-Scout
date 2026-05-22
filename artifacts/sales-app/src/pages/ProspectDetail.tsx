import { useState } from "react";
import { useRoute, Link, useLocation } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type Track, type EngagementType, type ActivityOutcome } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Star, Phone, Mail, MessageSquare, Building2,
  CheckCircle2, AlertTriangle, ChevronLeft, ChevronRight, Plus, MapPin, PlayCircle,
  PhoneMissed, Voicemail, Pencil, Trash2
} from "lucide-react";
import { formatDistanceToNow, format } from "date-fns";

const TRACK_CONFIG: Record<Track, { label: string; bg: string; color: string }> = {
  decision_maker: { label: "Decision Maker", bg: "bg-orange-50 border-orange-200", color: "text-orange-700" },
  top_agent: { label: "Top Agent", bg: "bg-blue-50 border-blue-200", color: "text-blue-700" },
  under_15: { label: "Under-15", bg: "bg-teal-50 border-teal-200", color: "text-teal-700" },
};

const KIND_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  call: Phone,
  text: MessageSquare,
  email: Mail,
  note: AlertTriangle,
};

const OUTCOME_COLORS: Record<string, string> = {
  connected: "text-teal-600",
  voicemail: "text-amber-600",
  no_answer: "text-slate-400",
  replied: "text-teal-600",
  no_reply: "text-slate-400",
  clicked: "text-[#2864AA]",
  bounced: "text-red-500",
  completed: "text-teal-600",
};

export default function ProspectDetail() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [, params] = useRoute("/prospects/:id");
  const [, navigate] = useLocation();
  const id = parseInt(params?.id ?? "");
  const fromDaily = new URLSearchParams(window.location.search).get("from") === "daily";
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesValue, setNotesValue] = useState("");
  const [logEngagementType, setLogEngagementType] = useState<EngagementType>("call_answered");
  const [engagementNotes, setEngagementNotes] = useState("");
  const [showEngagementForm, setShowEngagementForm] = useState(false);
  const [logActivityKind, setLogActivityKind] = useState<"call" | "text" | "email" | "note">("call");
  const [logActivityOutcome, setLogActivityOutcome] = useState<ActivityOutcome>("connected");
  const [logActivityNotes, setLogActivityNotes] = useState("");
  const [showActivityForm, setShowActivityForm] = useState(false);
  const [showCallModal, setShowCallModal] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [callNotes, setCallNotes] = useState("");
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState({
    firstName: "", lastName: "", phone: "", email: "", brokerage: "", listingsPerYear: "",
  });

  const { data: prospect, isLoading } = useQuery({
    queryKey: ["prospect", id],
    queryFn: () => api.getProspect(id),
    enabled: !isNaN(id),
  });

  const { data: daily } = useQuery({
    queryKey: ["daily"],
    queryFn: api.getDaily,
    enabled: fromDaily,
    staleTime: 60_000,
  });

  const dailyIndex = fromDaily && daily ? daily.findIndex((p) => p.id === id) : -1;
  const prevProspect = dailyIndex > 0 ? daily![dailyIndex - 1] : null;
  const nextProspect = dailyIndex >= 0 && dailyIndex < (daily?.length ?? 0) - 1 ? daily![dailyIndex + 1] : null;

  const updateMutation = useMutation({
    mutationFn: (data: Parameters<typeof api.updateProspect>[1]) => api.updateProspect(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prospect", id] });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["daily"] });
      setEditingNotes(false);
      setEditingProfile(false);
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const engageMutation = useMutation({
    mutationFn: () => api.logEngagement(id, { type: logEngagementType, notes: engagementNotes || undefined, qualityScore: 5 }),
    onSuccess: () => {
      toast({ title: "Engagement logged" });
      qc.invalidateQueries({ queryKey: ["prospect", id] });
      qc.invalidateQueries({ queryKey: ["daily"] });
      setShowEngagementForm(false);
      setEngagementNotes("");
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const activityMutation = useMutation({
    mutationFn: () =>
      api.logActivity({
        prospectId: id,
        kind: logActivityKind,
        outcome: logActivityOutcome,
        notes: logActivityNotes || undefined,
      }),
    onSuccess: () => {
      toast({ title: "Activity logged" });
      qc.invalidateQueries({ queryKey: ["prospect", id] });
      setShowActivityForm(false);
      setLogActivityNotes("");
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const moveToPoolMutation = useMutation({
    mutationFn: () => api.moveToPool(id),
    onSuccess: () => {
      toast({ title: "Moved to pool", description: "Prospect removed from active rotation." });
      qc.invalidateQueries({ queryKey: ["prospect", id] });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["daily"] });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteProspect(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prospects"] });
      navigate("/prospects");
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const activateMutation = useMutation({
    mutationFn: () => api.activateProspect(id),
    onSuccess: () => {
      toast({ title: "Prospect activated", description: "Now in the active outreach rotation." });
      qc.invalidateQueries({ queryKey: ["prospect", id] });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["daily"] });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const logCallMutation = useMutation({
    mutationFn: async (outcome: ActivityOutcome) => {
      await api.logActivity({ prospectId: id, kind: "call", outcome, notes: callNotes || undefined });
      if (outcome === "connected") {
        await api.logEngagement(id, { type: "call_answered", qualityScore: 5 });
      } else if (outcome === "voicemail") {
        await api.logEngagement(id, { type: "call_answered", qualityScore: 1 });
      }
    },
    onSuccess: () => {
      toast({ title: "Call logged" });
      qc.invalidateQueries({ queryKey: ["prospect", id] });
      qc.invalidateQueries({ queryKey: ["daily"] });
      setShowCallModal(false);
      setCallNotes("");
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const sprintMutation = useMutation({
    mutationFn: () => api.advanceSprint(id),
    onSuccess: (data) => {
      toast({ title: data.movedToTier2 ? "Moved to Tier 2 rotation!" : "Sprint advanced" });
      qc.invalidateQueries({ queryKey: ["prospect", id] });
      qc.invalidateQueries({ queryKey: ["daily"] });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  if (isLoading) {
    return (
      <div className="p-8 space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (!prospect) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground">Prospect not found.</p>
        <Link href="/prospects"><span className="text-primary hover:underline cursor-pointer text-sm">← Back to Prospects</span></Link>
      </div>
    );
  }

  const track = TRACK_CONFIG[prospect.track];

  return (
    <div className="p-6 space-y-5 max-w-4xl">
      {/* Back + Daily List navigation */}
      <div className="flex items-center justify-between gap-4">
        <Link href={fromDaily ? "/daily" : "/prospects"}>
          <span className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground cursor-pointer w-fit">
            <ArrowLeft className="w-4 h-4" /> {fromDaily ? "Daily List" : "Prospects"}
          </span>
        </Link>

        {fromDaily && daily && dailyIndex >= 0 && (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!prevProspect}
              onClick={() => prevProspect && navigate(`/prospects/${prevProspect.id}?from=daily`)}
              className="gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
              {dailyIndex + 1} of {daily.length}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={!nextProspect}
              onClick={() => nextProspect && navigate(`/prospects/${nextProspect.id}?from=daily`)}
              className="gap-1"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}
      </div>

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        {editingProfile ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 flex-1">
            {([
              { label: "First Name", field: "firstName", type: "text" },
              { label: "Last Name", field: "lastName", type: "text" },
              { label: "Phone", field: "phone", type: "tel" },
              { label: "Email", field: "email", type: "email" },
              { label: "Brokerage", field: "brokerage", type: "text" },
              { label: "Listings / Year", field: "listingsPerYear", type: "number" },
            ] as { label: string; field: keyof typeof profileDraft; type: string }[]).map(({ label, field, type }) => (
              <div key={field}>
                <label className="text-xs text-muted-foreground block mb-0.5">{label}</label>
                <input
                  className="w-full text-sm border rounded-md px-2.5 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                  type={type}
                  value={profileDraft[field]}
                  onChange={(e) => setProfileDraft((prev) => ({ ...prev, [field]: e.target.value }))}
                />
              </div>
            ))}
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-2.5 flex-wrap mb-1">
              {prospect.isPriority && <Star className="w-5 h-5 text-[#F15A28] fill-[#F15A28]" />}
              <h1 className="text-2xl font-bold">{prospect.firstName} {prospect.lastName}</h1>
              <Badge className={`text-sm border px-2.5 py-0.5 ${track.bg} ${track.color}`}>{track.label}</Badge>
              {prospect.status === "pool" && (
                <Badge className="text-xs bg-[#C7D9E4] text-[#0D1529] border-[#b3cad7]">Pool — Not Activated</Badge>
              )}
              {prospect.hasHadConversation && (
                <Badge className="text-xs bg-teal-50 text-teal-700 border-teal-200">Spoke Before</Badge>
              )}
              {prospect.hasInhousePhotographer && (
                <Badge className="text-xs bg-red-50 text-red-700 border-red-200">In-House Photographer</Badge>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {prospect.brokerage && (
                <span className="flex items-center gap-1.5"><Building2 className="w-4 h-4" />{prospect.brokerage}</span>
              )}
              {prospect.phone && (
                <a href={`tel:${prospect.phone}`} className="flex items-center gap-1.5 hover:text-foreground">
                  <Phone className="w-4 h-4" />{prospect.phone}
                </a>
              )}
              {prospect.email && (
                <a href={`mailto:${prospect.email}`} className="flex items-center gap-1.5 hover:text-foreground">
                  <Mail className="w-4 h-4" />{prospect.email}
                </a>
              )}
              {prospect.officeAddress && (
                <span className="flex items-center gap-1.5"><MapPin className="w-4 h-4" />{prospect.officeAddress}</span>
              )}
            </div>
          </div>
        )}

        {/* Actions */}
        {editingProfile ? (
          <div className="flex gap-2 flex-shrink-0">
            <Button
              size="sm"
              className="bg-[#2864AA] hover:bg-[#1f5090] text-white"
              disabled={updateMutation.isPending}
              onClick={() => {
                const lpy = profileDraft.listingsPerYear !== "" ? parseInt(profileDraft.listingsPerYear) : undefined;
                updateMutation.mutate({
                  firstName: profileDraft.firstName,
                  lastName: profileDraft.lastName,
                  phone: profileDraft.phone || undefined,
                  email: profileDraft.email || undefined,
                  brokerage: profileDraft.brokerage || undefined,
                  listingsPerYear: lpy,
                });
              }}
            >
              {updateMutation.isPending ? "Saving…" : "Save"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditingProfile(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <div className="flex gap-2 flex-shrink-0 flex-wrap">
            {prospect.phone && (
              <Button
                size="sm"
                className="bg-[#F15A28] hover:bg-[#d64e22] text-white gap-1.5"
                onClick={() => {
                  window.open(`tel:${prospect.phone}`);
                  setShowCallModal(true);
                }}
              >
                <Phone className="w-4 h-4" />
                Call
              </Button>
            )}
            {prospect.status === "pool" && (
              <Button
                size="sm"
                className="bg-[#2864AA] hover:bg-[#1f5090] text-white gap-1.5"
                disabled={activateMutation.isPending}
                onClick={() => activateMutation.mutate()}
              >
                <PlayCircle className="w-4 h-4" />
                Activate into Rotation
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => updateMutation.mutate({ isPriority: !prospect.isPriority })}
            >
              <Star className={`w-4 h-4 mr-1.5 ${prospect.isPriority ? "fill-[#F15A28] text-[#F15A28]" : ""}`} />
              {prospect.isPriority ? "Unmark Priority" : "Mark Priority"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setProfileDraft({
                  firstName: prospect.firstName,
                  lastName: prospect.lastName,
                  phone: prospect.phone ?? "",
                  email: prospect.email ?? "",
                  brokerage: prospect.brokerage ?? "",
                  listingsPerYear: prospect.listingsPerYear != null ? String(prospect.listingsPerYear) : "",
                });
                setEditingProfile(true);
              }}
            >
              <Pencil className="w-4 h-4 mr-1.5" />
              Edit
            </Button>
            {prospect.isActive && (
              <Button
                variant="outline"
                size="sm"
                disabled={moveToPoolMutation.isPending}
                onClick={() => moveToPoolMutation.mutate()}
              >
                {moveToPoolMutation.isPending ? "Moving…" : "Move to Pool"}
              </Button>
            )}
            {prospect.status !== "converted" && (
              <Button
                variant="outline"
                size="sm"
                className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                onClick={() => setShowDeleteDialog(true)}
              >
                <Trash2 className="w-4 h-4 mr-1.5" />
                Delete
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Cycle & Engagement status */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: prospect.track === "decision_maker" ? "DM Cycle" : "Cycle",
            value:
              prospect.track === "decision_maker"
                ? prospect.dmWeek
                  ? "Active"
                  : prospect.tier === 1
                    ? "Sprint"
                    : "—"
                : prospect.tier === 1
                  ? "Sprint"
                  : `Cycle ${prospect.cycleNumber}`,
          },
          {
            label: "Position",
            value:
              prospect.track === "decision_maker" && prospect.dmWeek
                ? `Week ${prospect.dmWeek}/4`
                : prospect.tier === 1
                  ? `Step ${prospect.sprintStep}/5`
                  : `Week ${prospect.cycleWeek ?? "?"}/8`,
          },
          { label: "Engagements", value: prospect.engagementCountThisCycle },
          { label: "Listings/Yr", value: prospect.listingsPerYear ?? "—" },
        ].map(({ label, value }) => (
          <Card key={label} className="shadow-sm">
            <CardContent className="pt-4 pb-3 px-4">
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">{label}</p>
              <p className="text-xl font-bold">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Territory & Sprint controls */}
      <div className="flex flex-wrap gap-2">
        {prospect.territory && (
          <Badge className="text-sm border bg-muted border-border text-foreground px-3 py-1">
            {prospect.territory.displayName} · {prospect.territory.currentChannel}
          </Badge>
        )}
        {prospect.tier === 1 && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => sprintMutation.mutate()}
            disabled={sprintMutation.isPending}
          >
            <ChevronRight className="w-4 h-4 mr-1" />
            {prospect.sprintStep >= 5 ? "Complete Sprint → Tier 2" : `Advance Sprint (Step ${prospect.sprintStep} → ${prospect.sprintStep + 1})`}
          </Button>
        )}
        {prospect.isActive && (
          <Button
            size="sm"
            variant="outline"
            className="text-red-600 hover:bg-red-50"
            onClick={() => updateMutation.mutate({ hasInhousePhotographer: true })}
          >
            <AlertTriangle className="w-4 h-4 mr-1" /> Has In-House Photographer
          </Button>
        )}
        {prospect.isActive && prospect.track === "top_agent" && (
          <Button
            size="sm"
            variant="outline"
            className="text-teal-700 hover:bg-teal-50"
            onClick={() => updateMutation.mutate({ conversionType: "meeting_booked" })}
          >
            <CheckCircle2 className="w-4 h-4 mr-1" /> Meeting Booked
          </Button>
        )}
        {prospect.isActive && prospect.track === "decision_maker" && (
          <Button
            size="sm"
            variant="outline"
            className="text-orange-700 hover:bg-orange-50"
            onClick={() => updateMutation.mutate({ conversionType: "meeting_booked" })}
          >
            <CheckCircle2 className="w-4 h-4 mr-1" /> Meeting Booked
          </Button>
        )}
        {prospect.isActive && prospect.track === "under_15" && (
          <Button
            size="sm"
            variant="outline"
            className="text-teal-700 hover:bg-teal-50"
            onClick={() => updateMutation.mutate({ conversionType: "shoot_booked" })}
          >
            <CheckCircle2 className="w-4 h-4 mr-1" /> Shoot Booked
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Left: Notes + Log */}
        <div className="lg:col-span-2 space-y-4">
          {/* Notes */}
          <Card className="shadow-sm">
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="text-sm flex items-center justify-between">
                Notes
                <button
                  className="text-xs text-primary hover:underline font-normal"
                  onClick={() => {
                    setNotesValue(prospect.notes ?? "");
                    setEditingNotes(true);
                  }}
                >
                  Edit
                </button>
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              {editingNotes ? (
                <div className="space-y-2">
                  <Textarea
                    value={notesValue}
                    onChange={(e) => setNotesValue(e.target.value)}
                    rows={4}
                    className="text-sm"
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => updateMutation.mutate({ notes: notesValue })} disabled={updateMutation.isPending}>
                      Save
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEditingNotes(false)}>Cancel</Button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground whitespace-pre-wrap min-h-[3rem]">
                  {prospect.notes || "No notes yet. Click Edit to add."}
                </p>
              )}
            </CardContent>
          </Card>

          {/* Log Engagement */}
          <Card className="shadow-sm">
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="text-sm flex items-center justify-between">
                Log Engagement
                <button className="text-xs text-primary hover:underline font-normal" onClick={() => setShowEngagementForm(!showEngagementForm)}>
                  {showEngagementForm ? "Cancel" : <><Plus className="w-3 h-3 inline mr-0.5" />Log</>}
                </button>
              </CardTitle>
            </CardHeader>
            {showEngagementForm && (
              <CardContent className="px-4 pb-4 space-y-2">
                <Select value={logEngagementType} onValueChange={(v) => setLogEngagementType(v as EngagementType)}>
                  <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="call_answered">Call Answered</SelectItem>
                    <SelectItem value="text_replied">Text Replied</SelectItem>
                    <SelectItem value="email_clicked">Email Clicked</SelectItem>
                    <SelectItem value="email_replied">Email Replied</SelectItem>
                    <SelectItem value="substantive_conversation">Substantive Conversation</SelectItem>
                  </SelectContent>
                </Select>
                <Textarea
                  placeholder="Notes..."
                  value={engagementNotes}
                  onChange={(e) => setEngagementNotes(e.target.value)}
                  rows={2}
                  className="text-sm"
                />
                <Button size="sm" onClick={() => engageMutation.mutate()} disabled={engageMutation.isPending}>
                  Log Engagement
                </Button>
              </CardContent>
            )}
          </Card>

          {/* Log Activity */}
          <Card className="shadow-sm">
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="text-sm flex items-center justify-between">
                Log Activity
                <button className="text-xs text-primary hover:underline font-normal" onClick={() => setShowActivityForm(!showActivityForm)}>
                  {showActivityForm ? "Cancel" : <><Plus className="w-3 h-3 inline mr-0.5" />Log</>}
                </button>
              </CardTitle>
            </CardHeader>
            {showActivityForm && (
              <CardContent className="px-4 pb-4 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Select value={logActivityKind} onValueChange={(v) => setLogActivityKind(v as "call" | "text" | "email" | "note")}>
                    <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Type" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="call">Call</SelectItem>
                      <SelectItem value="text">Text</SelectItem>
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="note">Note</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={logActivityOutcome} onValueChange={(v) => setLogActivityOutcome(v as ActivityOutcome)}>
                    <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Outcome" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="connected">Connected</SelectItem>
                      <SelectItem value="voicemail">Voicemail</SelectItem>
                      <SelectItem value="no_answer">No Answer</SelectItem>
                      <SelectItem value="replied">Replied</SelectItem>
                      <SelectItem value="no_reply">No Reply</SelectItem>
                      <SelectItem value="clicked">Clicked</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Textarea
                  placeholder="Notes..."
                  value={logActivityNotes}
                  onChange={(e) => setLogActivityNotes(e.target.value)}
                  rows={2}
                  className="text-sm"
                />
                <Button size="sm" onClick={() => activityMutation.mutate()} disabled={activityMutation.isPending}>
                  Log Activity
                </Button>
              </CardContent>
            )}
          </Card>
        </div>

        {/* Right: Activity timeline */}
        <div className="lg:col-span-3">
          <Card className="shadow-sm h-full">
            <CardHeader className="pb-2 pt-4 px-4">
              <CardTitle className="text-sm">Activity History</CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              {(!prospect.activities?.length && !prospect.engagements?.length) ? (
                <p className="text-sm text-muted-foreground text-center py-6">No activity recorded yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-[60vh] overflow-y-auto">
                  {/* Combine and sort activities + engagements */}
                  {[
                    ...(prospect.activities ?? []).map((a) => ({ ...a, _type: "activity" as const, _date: a.createdAt })),
                    ...(prospect.engagements ?? []).map((e) => ({ ...e, _type: "engagement" as const, _date: e.occurredAt })),
                  ]
                    .sort((a, b) => new Date(b._date).getTime() - new Date(a._date).getTime())
                    .map((item) => {
                      if (item._type === "engagement") {
                        return (
                          <div key={`e-${item.id}`} className="flex items-start gap-2.5 text-sm">
                            <div className="w-5 h-5 rounded-full bg-teal-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                              <CheckCircle2 className="w-3 h-3 text-teal-600" />
                            </div>
                            <div className="flex-1">
                              <span className="font-medium text-teal-700">
                                {item.type.replace(/_/g, " ")}
                              </span>
                              {item.notes && <p className="text-xs text-muted-foreground mt-0.5">{item.notes}</p>}
                              <p className="text-xs text-muted-foreground">
                                {formatDistanceToNow(new Date(item._date), { addSuffix: true })}
                              </p>
                            </div>
                          </div>
                        );
                      }
                      const a = item as typeof prospect.activities[0] & { _type: "activity"; _date: string };
                      const Icon = KIND_ICONS[a.kind] ?? Phone;
                      return (
                        <div key={`a-${a.id}`} className="flex items-start gap-2.5 text-sm">
                          <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center flex-shrink-0 mt-0.5">
                            <Icon className="w-3 h-3 text-muted-foreground" />
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium capitalize">{a.kind}</span>
                              {a.outcome && (
                                <span className={`text-xs font-medium ${OUTCOME_COLORS[a.outcome] ?? "text-slate-500"}`}>
                                  · {a.outcome.replace(/_/g, " ")}
                                </span>
                              )}
                            </div>
                            {a.notes && <p className="text-xs text-muted-foreground mt-0.5">{a.notes}</p>}
                            <p className="text-xs text-muted-foreground">
                              {formatDistanceToNow(new Date(a._date), { addSuffix: true })}
                              {a.completedAt && ` · ${format(new Date(a.completedAt), "MMM d, h:mm a")}`}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Delete confirmation */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete prospect?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure? This will permanently delete this prospect from Sales Scout but not from Zoho.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={() => deleteMutation.mutate()}
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Call outcome modal */}
      <Dialog open={showCallModal} onOpenChange={(open) => { if (!open) { setShowCallModal(false); setCallNotes(""); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Log call outcome — {prospect.firstName} {prospect.lastName}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-3 gap-2">
              {([
                { value: "connected" as ActivityOutcome, label: "Connected", icon: CheckCircle2, color: "border-teal-500 text-teal-700 hover:bg-teal-50" },
                { value: "voicemail" as ActivityOutcome, label: "Voicemail", icon: Voicemail, color: "" },
                { value: "no_answer" as ActivityOutcome, label: "No Answer", icon: PhoneMissed, color: "" },
              ]).map(({ value, label, icon: Icon, color }) => (
                <Button
                  key={value}
                  variant="outline"
                  className={`flex-col h-16 gap-1.5 ${color}`}
                  disabled={logCallMutation.isPending}
                  onClick={() => logCallMutation.mutate(value)}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-xs">{label}</span>
                </Button>
              ))}
            </div>
            <Textarea
              placeholder="Notes (optional)..."
              value={callNotes}
              onChange={(e) => setCallNotes(e.target.value)}
              rows={2}
              className="text-sm"
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
