import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { api, type DailyProspect, type Track, type ActivityOutcome } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  Phone, Mail, MessageSquare, Star, CheckCircle2, ChevronRight,
  PhoneCall, PhoneMissed, Voicemail, Users, Building2
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const TRACK_CONFIG: Record<Track, { label: string; color: string; bg: string }> = {
  decision_maker: { label: "Decision Maker", color: "text-orange-700", bg: "bg-orange-50 border-orange-200" },
  top_agent: { label: "Top Agent", color: "text-blue-700", bg: "bg-blue-50 border-blue-200" },
  under_15: { label: "Under-15", color: "text-teal-700", bg: "bg-teal-50 border-teal-200" },
};

const ACTION_CONFIG = {
  call: { icon: Phone, label: "Call", color: "bg-[#F15A28] hover:bg-[#d64e22]" },
  text: { icon: MessageSquare, label: "Text", color: "bg-[#5BB6BC] hover:bg-[#4da3a9]" },
  email: { icon: Mail, label: "Email", color: "bg-[#2864AA] hover:bg-[#1f5090]" },
  social: { icon: Users, label: "Social", color: "bg-[#C7D9E4] hover:bg-[#b3cad7] text-[#0D1529]" },
};

const OUTCOME_OPTIONS: { value: ActivityOutcome; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: "connected", label: "Connected", icon: CheckCircle2 },
  { value: "voicemail", label: "Voicemail", icon: Voicemail },
  { value: "no_answer", label: "No Answer", icon: PhoneMissed },
];

type OutcomeModalState = { prospect: DailyProspect } | null;

function ProspectCard({ prospect, onAction }: { prospect: DailyProspect; onAction: (p: DailyProspect) => void }) {
  const track = TRACK_CONFIG[prospect.track];
  const actionCfg = ACTION_CONFIG[prospect.todayAction];
  const ActionIcon = actionCfg.icon;

  return (
    <div className={`bg-white border rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow ${prospect.isPriority ? "ring-2 ring-[#F15A28]" : ""}`}>
      <div className="flex items-start gap-3">
        {/* Priority star */}
        <div className="flex-shrink-0 mt-0.5">
          {prospect.isPriority ? (
            <Star className="w-4 h-4 text-[#F15A28] fill-[#F15A28]" />
          ) : (
            <div className="w-4 h-4" />
          )}
        </div>

        {/* Main content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <Link href={`/prospects/${prospect.id}?from=daily`}>
              <span className="font-semibold text-foreground hover:text-primary cursor-pointer">
                {prospect.firstName} {prospect.lastName}
              </span>
            </Link>
            <Badge className={`text-xs font-medium border ${track.bg} ${track.color}`}>
              {track.label}
            </Badge>
            {prospect.hasHadConversation && (
              <Badge className="text-xs bg-green-50 text-green-700 border-green-200">Spoke Before</Badge>
            )}
            <Badge className="text-xs bg-slate-50 text-slate-600 border-slate-200">
              {prospect.track === "decision_maker" && prospect.dmWeek ? (
                `DM · Wk ${prospect.dmWeek}/4`
              ) : (
                <>
                  Cycle {prospect.cycleNumber}
                  {prospect.tier === 2 && prospect.cycleWeek && ` · Wk ${prospect.cycleWeek}/8`}
                  {prospect.tier === 1 && ` · Sprint Step ${prospect.sprintStep}`}
                </>
              )}
            </Badge>
          </div>

          {/* Contact info */}
          <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted-foreground mb-2">
            {prospect.brokerage && (
              <span className="flex items-center gap-1">
                <Building2 className="w-3 h-3" />
                {prospect.brokerage}
              </span>
            )}
            {prospect.phone && (
              <a href={`tel:${prospect.phone}`} className="flex items-center gap-1 hover:text-foreground transition-colors">
                <Phone className="w-3 h-3" />
                {prospect.phone}
              </a>
            )}
            {prospect.email && (
              <a href={`mailto:${prospect.email}`} className="flex items-center gap-1 hover:text-foreground transition-colors">
                <Mail className="w-3 h-3" />
                {prospect.email}
              </a>
            )}
          </div>

          {/* Engagement + listings */}
          <div className="flex items-center gap-3 text-xs text-muted-foreground mb-2">
            <span>{prospect.engagementCountThisCycle} engagement{prospect.engagementCountThisCycle !== 1 ? "s" : ""} this cycle</span>
            {prospect.listingsPerYear != null && (
              <span>{prospect.listingsPerYear} listings/yr</span>
            )}
            {prospect.territory && (
              <span className="text-slate-400">{prospect.territory.displayName}</span>
            )}
            <span className="text-slate-400">{formatDistanceToNow(new Date(prospect.updatedAt), { addSuffix: true })}</span>
          </div>

          {/* Notes preview */}
          {prospect.notes && (
            <p className="text-xs text-muted-foreground bg-muted/50 rounded-md px-2.5 py-1.5 mb-2 line-clamp-2">
              {prospect.notes}
            </p>
          )}
        </div>

        {/* Action area */}
        <div className="flex flex-col items-end gap-2 flex-shrink-0">
          <Button
            size="sm"
            className={`gap-1.5 ${actionCfg.color}`}
            onClick={() => onAction(prospect)}
          >
            <ActionIcon className="w-3.5 h-3.5" />
            {actionCfg.label}
          </Button>
          <Link href={`/prospects/${prospect.id}?from=daily`}>
            <span className="text-xs text-muted-foreground hover:text-foreground cursor-pointer flex items-center gap-0.5">
              View <ChevronRight className="w-3 h-3" />
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function DailyActionList() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [trackFilter, setTrackFilter] = useState<Track | "all">("all");
  const [outcomeModal, setOutcomeModal] = useState<OutcomeModalState>(null);
  const [outcomeNotes, setOutcomeNotes] = useState("");

  const { data: daily, isLoading } = useQuery({
    queryKey: ["daily"],
    queryFn: api.getDaily,
    refetchInterval: 60_000,
  });

  const { data: rotation } = useQuery({
    queryKey: ["rotation"],
    queryFn: api.getRotation,
  });

  const logActivityMutation = useMutation({
    mutationFn: async ({ prospect, outcome }: { prospect: DailyProspect; outcome: ActivityOutcome }) => {
      await api.logActivity({
        prospectId: prospect.id,
        kind: prospect.todayAction === "call" ? "call" : prospect.todayAction === "text" ? "text" : "email",
        outcome,
        notes: outcomeNotes || undefined,
      });
      if (outcome === "connected") {
        await api.logEngagement(prospect.id, { type: "call_answered", qualityScore: 5 });
      } else if (outcome === "voicemail") {
        await api.logEngagement(prospect.id, { type: "call_answered", qualityScore: 1 });
      }
      if (prospect.tier === 1) {
        await api.advanceSprint(prospect.id);
      }
    },
    onSuccess: () => {
      toast({ title: "Activity logged" });
      qc.invalidateQueries({ queryKey: ["daily"] });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      setOutcomeModal(null);
      setOutcomeNotes("");
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const handleAction = (prospect: DailyProspect) => {
    if (prospect.todayAction === "call") {
      if (prospect.phone) {
        window.open(`tel:${prospect.phone}`);
      }
      setOutcomeModal({ prospect });
    } else if (prospect.todayAction === "text") {
      if (prospect.phone) window.open(`sms:${prospect.phone}`);
      setOutcomeModal({ prospect });
    } else if (prospect.todayAction === "email") {
      if (prospect.email) window.open(`mailto:${prospect.email}`);
      setOutcomeModal({ prospect });
    }
  };

  const filtered = (daily ?? []).filter(
    (p) => trackFilter === "all" || p.track === trackFilter
  );

  const channelSummary = rotation?.territories
    .map((t) => `${t.displayName}: ${t.currentChannel}`)
    .join(" · ");

  return (
    <div className="p-6 max-w-4xl space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Daily Action List</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
          {channelSummary && <span className="ml-2 text-slate-400">· {channelSummary}</span>}
        </p>
      </div>

      {/* Track filter */}
      <div className="flex items-center gap-2 flex-wrap">
        {(["all", "decision_maker", "top_agent", "under_15"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTrackFilter(t)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
              trackFilter === t
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-background text-muted-foreground border-border hover:border-foreground"
            }`}
          >
            {t === "all" ? "All" : TRACK_CONFIG[t].label}
          </button>
        ))}
        <span className="ml-auto text-sm text-muted-foreground">
          {filtered.length} prospect{filtered.length !== 1 ? "s" : ""} today
        </span>
      </div>

      {/* Prospect cards */}
      {isLoading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <PhoneCall className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No actions for today</p>
          <p className="text-sm mt-1">All territories may be on their off week, or no prospects are active.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => (
            <ProspectCard key={p.id} prospect={p} onAction={handleAction} />
          ))}
        </div>
      )}

      {/* Outcome modal */}
      <Dialog open={!!outcomeModal} onOpenChange={(open) => !open && setOutcomeModal(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Log {outcomeModal?.prospect.todayAction} outcome
              {outcomeModal && ` — ${outcomeModal.prospect.firstName} ${outcomeModal.prospect.lastName}`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-3 gap-2">
              {OUTCOME_OPTIONS.map(({ value, label, icon: Icon }) => (
                <Button
                  key={value}
                  variant="outline"
                  className="flex-col h-16 gap-1.5"
                  disabled={logActivityMutation.isPending}
                  onClick={() => logActivityMutation.mutate({ prospect: outcomeModal!.prospect, outcome: value })}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-xs">{label}</span>
                </Button>
              ))}
            </div>
            <Textarea
              placeholder="Notes (optional)..."
              value={outcomeNotes}
              onChange={(e) => setOutcomeNotes(e.target.value)}
              rows={2}
              className="text-sm"
            />
            {outcomeModal?.prospect.todayAction !== "call" && (
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  className="gap-1.5"
                  disabled={logActivityMutation.isPending}
                  onClick={() => logActivityMutation.mutate({ prospect: outcomeModal!.prospect, outcome: "replied" })}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Got a Reply
                </Button>
                <Button
                  variant="outline"
                  className="gap-1.5"
                  disabled={logActivityMutation.isPending}
                  onClick={() => logActivityMutation.mutate({ prospect: outcomeModal!.prospect, outcome: "no_reply" })}
                >
                  <PhoneMissed className="w-4 h-4" />
                  No Reply
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
