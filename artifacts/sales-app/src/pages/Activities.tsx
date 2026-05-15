import { useState } from "react";
import {
  useListActivities,
  useCreateActivity,
  useDeleteActivity,
  useListProspects,
  getListActivitiesQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Phone, Mail, Video, FileText, Plus, Trash2, CheckCircle2, Circle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";
import { Link } from "wouter";

const TYPES = ["all", "call", "email", "meeting", "note"] as const;

const ACTIVITY_ICONS: Record<string, React.ReactNode> = {
  call: <Phone className="w-3.5 h-3.5" />,
  email: <Mail className="w-3.5 h-3.5" />,
  meeting: <Video className="w-3.5 h-3.5" />,
  note: <FileText className="w-3.5 h-3.5" />,
};

const ACTIVITY_COLORS: Record<string, string> = {
  call: "bg-blue-100 text-blue-600",
  email: "bg-violet-100 text-violet-600",
  meeting: "bg-amber-100 text-amber-600",
  note: "bg-slate-100 text-slate-600",
};

const TYPE_BADGE_COLORS: Record<string, string> = {
  call: "bg-blue-50 text-blue-700 border-blue-200",
  email: "bg-violet-50 text-violet-700 border-violet-200",
  meeting: "bg-amber-50 text-amber-700 border-amber-200",
  note: "bg-slate-100 text-slate-700 border-slate-200",
};

interface ActivityForm {
  prospectId: string;
  type: string;
  subject: string;
  notes: string;
  dueAt: string;
}

const defaultForm: ActivityForm = {
  prospectId: "",
  type: "call",
  subject: "",
  notes: "",
  dueAt: "",
};

export default function Activities() {
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<ActivityForm>(defaultForm);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const params = typeFilter !== "all" ? { type: typeFilter as "call" | "email" | "meeting" | "note" } : {};
  const { data: activities, isLoading } = useListActivities(params);
  const { data: prospects } = useListProspects();
  const createMutation = useCreateActivity();
  const deleteMutation = useDeleteActivity();

  const prospectMap = Object.fromEntries((prospects ?? []).map((p) => [p.id, p]));

  function handleCreate() {
    if (!form.subject.trim() || !form.prospectId) {
      toast({ title: "Subject and prospect are required", variant: "destructive" });
      return;
    }
    createMutation.mutate(
      {
        data: {
          prospectId: parseInt(form.prospectId, 10),
          type: form.type as "call" | "email" | "meeting" | "note",
          subject: form.subject.trim(),
          notes: form.notes.trim() || undefined,
          dueAt: form.dueAt || undefined,
        },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListActivitiesQueryKey() });
          setShowCreate(false);
          setForm(defaultForm);
          toast({ title: "Activity logged" });
        },
        onError: () => toast({ title: "Failed to log activity", variant: "destructive" }),
      }
    );
  }

  function handleDelete(id: number) {
    if (!confirm("Delete this activity?")) return;
    deleteMutation.mutate(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListActivitiesQueryKey() });
          toast({ title: "Activity deleted" });
        },
        onError: () => toast({ title: "Failed to delete", variant: "destructive" }),
      }
    );
  }

  function handleToggleComplete(id: number, currentlyComplete: boolean) {
    fetch(`/api/activities/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completedAt: currentlyComplete ? null : new Date().toISOString() }),
    }).then(() => queryClient.invalidateQueries({ queryKey: getListActivitiesQueryKey() }));
  }

  return (
    <div className="p-8 space-y-5 max-w-5xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Activities</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{activities?.length ?? 0} total</p>
        </div>
        <Button onClick={() => setShowCreate(true)} size="sm" className="gap-1.5">
          <Plus className="w-4 h-4" />
          Log Activity
        </Button>
      </div>

      {/* Type filter */}
      <div className="flex items-center gap-1">
        {TYPES.map((t) => (
          <button
            key={t}
            onClick={() => setTypeFilter(t)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors capitalize ${
              typeFilter === t
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-muted"
            }`}
          >
            {t !== "all" && ACTIVITY_ICONS[t]}
            {t}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        {isLoading ? (
          [...Array(6)].map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)
        ) : !activities?.length ? (
          <div className="border border-border rounded-xl py-16 text-center bg-card">
            <p className="text-muted-foreground text-sm">No activities yet</p>
            <button onClick={() => setShowCreate(true)} className="mt-2 text-sm text-primary hover:underline">
              Log your first activity
            </button>
          </div>
        ) : (
          activities.map((activity) => {
            const prospect = prospectMap[activity.prospectId];
            const isComplete = !!activity.completedAt;
            return (
              <div
                key={activity.id}
                className="flex items-center gap-4 p-4 bg-card border border-border rounded-xl hover:bg-muted/20 transition-colors group"
              >
                <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${ACTIVITY_COLORS[activity.type]}`}>
                  {ACTIVITY_ICONS[activity.type]}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className={`text-sm font-medium ${isComplete ? "line-through text-muted-foreground" : "text-foreground"}`}>
                      {activity.subject}
                    </p>
                    <Badge className={`text-xs font-medium border capitalize ${TYPE_BADGE_COLORS[activity.type]}`}>
                      {activity.type}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    {prospect && (
                      <Link href={`/prospects/${activity.prospectId}`}>
                        <span className="text-xs text-primary hover:underline cursor-pointer">{prospect.company}</span>
                      </Link>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(activity.createdAt), { addSuffix: true })}
                    </span>
                    {isComplete && <span className="text-xs text-green-600 font-medium">Completed</span>}
                  </div>
                  {activity.notes && (
                    <p className="text-xs text-muted-foreground mt-1 truncate">{activity.notes}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleToggleComplete(activity.id, isComplete)}
                    className="p-1 rounded hover:bg-muted transition-colors"
                    title={isComplete ? "Mark incomplete" : "Mark complete"}
                  >
                    {isComplete
                      ? <CheckCircle2 className="w-4 h-4 text-green-500" />
                      : <Circle className="w-4 h-4 text-muted-foreground/50 hover:text-muted-foreground" />}
                  </button>
                  <button
                    onClick={() => handleDelete(activity.id)}
                    className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Log Activity</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Prospect *</Label>
              <Select value={form.prospectId} onValueChange={(v) => setForm((f) => ({ ...f, prospectId: v }))}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a prospect..." />
                </SelectTrigger>
                <SelectContent>
                  {(prospects ?? []).map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>{p.name} — {p.company}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={form.type} onValueChange={(v) => setForm((f) => ({ ...f, type: v }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="call">Call</SelectItem>
                  <SelectItem value="email">Email</SelectItem>
                  <SelectItem value="meeting">Meeting</SelectItem>
                  <SelectItem value="note">Note</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Subject *</Label>
              <Input placeholder="e.g. Demo scheduled" value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea placeholder="What happened or what's planned?" rows={3} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Due Date</Label>
              <Input type="datetime-local" value={form.dueAt} onChange={(e) => setForm((f) => ({ ...f, dueAt: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createMutation.isPending}>
              {createMutation.isPending ? "Logging..." : "Log Activity"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
