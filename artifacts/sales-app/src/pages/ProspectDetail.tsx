import { useState } from "react";
import { useRoute, Link } from "wouter";
import {
  useGetProspectSummary,
  useUpdateProspect,
  useCreateContact,
  useDeleteContact,
  useCreateActivity,
  useDeleteActivity,
  getGetProspectSummaryQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Phone, Mail, Video, FileText, Plus, Trash2, CheckCircle2, Circle, Globe, Building2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow, format } from "date-fns";

const STATUS_COLORS: Record<string, string> = {
  new: "bg-slate-100 text-slate-700 border-slate-200",
  contacted: "bg-blue-50 text-blue-700 border-blue-200",
  qualified: "bg-violet-50 text-violet-700 border-violet-200",
  proposal: "bg-amber-50 text-amber-700 border-amber-200",
  won: "bg-green-50 text-green-700 border-green-200",
  lost: "bg-red-50 text-red-700 border-red-200",
};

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

function formatCurrency(val: number | null | undefined) {
  if (!val) return null;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(0)}K`;
  return `$${val.toFixed(0)}`;
}

export default function ProspectDetail() {
  const [, params] = useRoute("/prospects/:id");
  const id = params ? parseInt(params.id, 10) : 0;
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [editingStatus, setEditingStatus] = useState(false);
  const [showAddContact, setShowAddContact] = useState(false);
  const [showAddActivity, setShowAddActivity] = useState(false);

  const [contactForm, setContactForm] = useState({ firstName: "", lastName: "", email: "", phone: "", title: "" });
  const [activityForm, setActivityForm] = useState({ type: "call", subject: "", notes: "", dueAt: "" });

  const { data, isLoading } = useGetProspectSummary(id, { query: { enabled: !!id, queryKey: ["/prospects", id, "summary"] } });
  const updateMutation = useUpdateProspect();
  const createContactMutation = useCreateContact();
  const deleteContactMutation = useDeleteContact();
  const createActivityMutation = useCreateActivity();
  const deleteActivityMutation = useDeleteActivity();

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: getGetProspectSummaryQueryKey(id) });
  }

  function handleStatusChange(status: string) {
    updateMutation.mutate(
      { id, data: { status: status as "new" | "contacted" | "qualified" | "proposal" | "won" | "lost" } },
      {
        onSuccess: () => { invalidate(); setEditingStatus(false); toast({ title: "Status updated" }); },
        onError: () => toast({ title: "Failed to update", variant: "destructive" }),
      }
    );
  }

  function handleAddContact() {
    if (!contactForm.firstName.trim() || !contactForm.lastName.trim()) {
      toast({ title: "First and last name required", variant: "destructive" });
      return;
    }
    createContactMutation.mutate(
      {
        data: {
          prospectId: id,
          firstName: contactForm.firstName.trim(),
          lastName: contactForm.lastName.trim(),
          email: contactForm.email.trim() || undefined,
          phone: contactForm.phone.trim() || undefined,
          title: contactForm.title.trim() || undefined,
        },
      },
      {
        onSuccess: () => {
          invalidate();
          setShowAddContact(false);
          setContactForm({ firstName: "", lastName: "", email: "", phone: "", title: "" });
          toast({ title: "Contact added" });
        },
        onError: () => toast({ title: "Failed to add contact", variant: "destructive" }),
      }
    );
  }

  function handleAddActivity() {
    if (!activityForm.subject.trim()) {
      toast({ title: "Subject is required", variant: "destructive" });
      return;
    }
    createActivityMutation.mutate(
      {
        data: {
          prospectId: id,
          type: activityForm.type as "call" | "email" | "meeting" | "note",
          subject: activityForm.subject.trim(),
          notes: activityForm.notes.trim() || undefined,
          dueAt: activityForm.dueAt || undefined,
        },
      },
      {
        onSuccess: () => {
          invalidate();
          setShowAddActivity(false);
          setActivityForm({ type: "call", subject: "", notes: "", dueAt: "" });
          toast({ title: "Activity logged" });
        },
        onError: () => toast({ title: "Failed to log activity", variant: "destructive" }),
      }
    );
  }

  function handleDeleteContact(contactId: number) {
    if (!confirm("Remove this contact?")) return;
    deleteContactMutation.mutate(
      { id: contactId },
      {
        onSuccess: () => { invalidate(); toast({ title: "Contact removed" }); },
        onError: () => toast({ title: "Failed to remove", variant: "destructive" }),
      }
    );
  }

  function handleDeleteActivity(activityId: number) {
    if (!confirm("Delete this activity?")) return;
    deleteActivityMutation.mutate(
      { id: activityId },
      {
        onSuccess: () => { invalidate(); toast({ title: "Activity deleted" }); },
        onError: () => toast({ title: "Failed to delete", variant: "destructive" }),
      }
    );
  }

  function handleMarkComplete(activityId: number, isComplete: boolean) {
    const mutation = updateMutation;
    createActivityMutation.mutate; // no-op, using activity update
    // Use a direct fetch to patch activity
    fetch(`/api/activities/${activityId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completedAt: isComplete ? null : new Date().toISOString() }),
    }).then(() => invalidate());
  }

  if (isLoading) {
    return (
      <div className="p-8 space-y-6">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-32 rounded-xl" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-8 text-center">
        <p className="text-muted-foreground">Prospect not found</p>
        <Link href="/prospects">
          <span className="text-primary hover:underline cursor-pointer text-sm mt-2 inline-block">Back to prospects</span>
        </Link>
      </div>
    );
  }

  const { prospect, contacts, recentActivities } = data;

  return (
    <div className="p-8 space-y-6 max-w-5xl">
      {/* Back */}
      <Link href="/prospects">
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground cursor-pointer transition-colors w-fit">
          <ArrowLeft className="w-3.5 h-3.5" />
          Prospects
        </span>
      </Link>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">{prospect.name}</h1>
          <div className="flex items-center gap-3 mt-1">
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Building2 className="w-3.5 h-3.5" />
              {prospect.company}
            </span>
            {prospect.industry && (
              <span className="text-muted-foreground text-sm">· {prospect.industry}</span>
            )}
            {prospect.website && (
              <a href={prospect.website} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-1 text-sm text-primary hover:underline">
                <Globe className="w-3 h-3" />
                Website
              </a>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {formatCurrency(prospect.dealValue) && (
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Deal Value</p>
              <p className="text-xl font-bold text-foreground font-mono">{formatCurrency(prospect.dealValue)}</p>
            </div>
          )}
          {editingStatus ? (
            <Select value={prospect.status} onValueChange={handleStatusChange}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["new", "contacted", "qualified", "proposal", "won", "lost"].map((s) => (
                  <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <button onClick={() => setEditingStatus(true)}>
              <Badge className={`text-xs font-medium border capitalize cursor-pointer hover:opacity-80 transition-opacity ${STATUS_COLORS[prospect.status]}`}>
                {prospect.status}
              </Badge>
            </button>
          )}
        </div>
      </div>

      {prospect.notes && (
        <div className="bg-muted/50 rounded-lg px-4 py-3 text-sm text-muted-foreground border border-border">
          {prospect.notes}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Contacts */}
        <Card className="shadow-sm">
          <CardHeader className="pb-3 pt-5 px-5 flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-semibold">Contacts</CardTitle>
            <Button size="sm" variant="outline" className="gap-1.5 h-7 text-xs" onClick={() => setShowAddContact(true)}>
              <Plus className="w-3 h-3" /> Add
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-5">
            {contacts.length === 0 ? (
              <p className="text-sm text-muted-foreground py-3 text-center">No contacts yet</p>
            ) : (
              <div className="space-y-3">
                {contacts.map((c) => (
                  <div key={c.id} className="flex items-start justify-between group">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {c.firstName} {c.lastName}
                      </p>
                      {c.title && <p className="text-xs text-muted-foreground">{c.title}</p>}
                      <div className="flex items-center gap-3 mt-0.5">
                        {c.email && (
                          <a href={`mailto:${c.email}`} className="text-xs text-primary hover:underline flex items-center gap-1">
                            <Mail className="w-3 h-3" />{c.email}
                          </a>
                        )}
                        {c.phone && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Phone className="w-3 h-3" />{c.phone}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeleteContact(c.id)}
                      className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Info */}
        <Card className="shadow-sm">
          <CardHeader className="pb-3 pt-5 px-5">
            <CardTitle className="text-sm font-semibold">Details</CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-5 space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Created</span>
              <span className="text-foreground">{format(new Date(prospect.createdAt), "MMM d, yyyy")}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Last updated</span>
              <span className="text-foreground">{formatDistanceToNow(new Date(prospect.updatedAt), { addSuffix: true })}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Activities</span>
              <span className="text-foreground font-medium">{recentActivities.length}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Contacts</span>
              <span className="text-foreground font-medium">{contacts.length}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Activity timeline */}
      <Card className="shadow-sm">
        <CardHeader className="pb-3 pt-5 px-5 flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm font-semibold">Activity Timeline</CardTitle>
          <Button size="sm" variant="outline" className="gap-1.5 h-7 text-xs" onClick={() => setShowAddActivity(true)}>
            <Plus className="w-3 h-3" /> Log Activity
          </Button>
        </CardHeader>
        <CardContent className="px-5 pb-5">
          {recentActivities.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No activities logged yet</p>
          ) : (
            <div className="space-y-4">
              {recentActivities.map((activity) => (
                <div key={activity.id} className="flex items-start gap-3 group">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${ACTIVITY_COLORS[activity.type]}`}>
                    {ACTIVITY_ICONS[activity.type]}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-foreground">{activity.subject}</p>
                      <button onClick={() => handleMarkComplete(activity.id, !!activity.completedAt)}>
                        {activity.completedAt
                          ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />
                          : <Circle className="w-3.5 h-3.5 text-muted-foreground/50 hover:text-muted-foreground" />}
                      </button>
                    </div>
                    {activity.notes && (
                      <p className="text-xs text-muted-foreground mt-0.5">{activity.notes}</p>
                    )}
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {formatDistanceToNow(new Date(activity.createdAt), { addSuffix: true })}
                      {activity.completedAt && <span className="ml-2 text-green-600">Completed</span>}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDeleteActivity(activity.id)}
                    className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add contact dialog */}
      <Dialog open={showAddContact} onOpenChange={setShowAddContact}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add Contact</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>First Name *</Label>
                <Input value={contactForm.firstName} onChange={(e) => setContactForm((f) => ({ ...f, firstName: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Last Name *</Label>
                <Input value={contactForm.lastName} onChange={(e) => setContactForm((f) => ({ ...f, lastName: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Title</Label>
              <Input placeholder="VP of Engineering" value={contactForm.title} onChange={(e) => setContactForm((f) => ({ ...f, title: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input type="email" value={contactForm.email} onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Phone</Label>
              <Input type="tel" value={contactForm.phone} onChange={(e) => setContactForm((f) => ({ ...f, phone: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddContact(false)}>Cancel</Button>
            <Button onClick={handleAddContact} disabled={createContactMutation.isPending}>
              {createContactMutation.isPending ? "Adding..." : "Add Contact"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add activity dialog */}
      <Dialog open={showAddActivity} onOpenChange={setShowAddActivity}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Log Activity</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={activityForm.type} onValueChange={(v) => setActivityForm((f) => ({ ...f, type: v }))}>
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
              <Input placeholder="e.g. Initial discovery call" value={activityForm.subject} onChange={(e) => setActivityForm((f) => ({ ...f, subject: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea placeholder="What happened?" rows={3} value={activityForm.notes} onChange={(e) => setActivityForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Due Date</Label>
              <Input type="datetime-local" value={activityForm.dueAt} onChange={(e) => setActivityForm((f) => ({ ...f, dueAt: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddActivity(false)}>Cancel</Button>
            <Button onClick={handleAddActivity} disabled={createActivityMutation.isPending}>
              {createActivityMutation.isPending ? "Logging..." : "Log Activity"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
