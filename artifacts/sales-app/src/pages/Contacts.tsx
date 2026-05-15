import { useState } from "react";
import {
  useListContacts,
  useCreateContact,
  useDeleteContact,
  useListProspects,
  getListContactsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Mail, Phone, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";

interface ContactForm {
  prospectId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  title: string;
}

const defaultForm: ContactForm = {
  prospectId: "",
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  title: "",
};

export default function Contacts() {
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<ContactForm>(defaultForm);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: contacts, isLoading } = useListContacts();
  const { data: prospects } = useListProspects();
  const createMutation = useCreateContact();
  const deleteMutation = useDeleteContact();

  const prospectMap = Object.fromEntries((prospects ?? []).map((p) => [p.id, p]));

  function handleCreate() {
    if (!form.firstName.trim() || !form.lastName.trim() || !form.prospectId) {
      toast({ title: "First name, last name, and prospect are required", variant: "destructive" });
      return;
    }
    createMutation.mutate(
      {
        data: {
          prospectId: parseInt(form.prospectId, 10),
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim() || undefined,
          phone: form.phone.trim() || undefined,
          title: form.title.trim() || undefined,
        },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListContactsQueryKey() });
          setShowCreate(false);
          setForm(defaultForm);
          toast({ title: "Contact created" });
        },
        onError: () => toast({ title: "Failed to create contact", variant: "destructive" }),
      }
    );
  }

  function handleDelete(id: number) {
    if (!confirm("Delete this contact?")) return;
    deleteMutation.mutate(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListContactsQueryKey() });
          toast({ title: "Contact deleted" });
        },
        onError: () => toast({ title: "Failed to delete", variant: "destructive" }),
      }
    );
  }

  return (
    <div className="p-8 space-y-5 max-w-5xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Contacts</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{contacts?.length ?? 0} total</p>
        </div>
        <Button onClick={() => setShowCreate(true)} size="sm" className="gap-1.5">
          <Plus className="w-4 h-4" />
          Add Contact
        </Button>
      </div>

      <div className="border border-border rounded-xl overflow-hidden bg-card shadow-sm">
        {isLoading ? (
          <div className="p-4 space-y-3">
            {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        ) : !contacts?.length ? (
          <div className="py-16 text-center">
            <p className="text-muted-foreground text-sm">No contacts yet</p>
            <button onClick={() => setShowCreate(true)} className="mt-2 text-sm text-primary hover:underline">
              Add your first contact
            </button>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="text-left px-4 py-3 font-medium text-muted-foreground text-xs uppercase tracking-wide">Name</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground text-xs uppercase tracking-wide">Title</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground text-xs uppercase tracking-wide">Company</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground text-xs uppercase tracking-wide">Email</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground text-xs uppercase tracking-wide">Phone</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {contacts.map((c) => {
                const prospect = prospectMap[c.prospectId];
                return (
                  <tr key={c.id} className="hover:bg-muted/30 transition-colors group">
                    <td className="px-4 py-3 font-medium text-foreground">
                      {c.firstName} {c.lastName}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{c.title || "—"}</td>
                    <td className="px-4 py-3">
                      {prospect ? (
                        <Link href={`/prospects/${c.prospectId}`}>
                          <span className="text-primary hover:underline cursor-pointer text-sm">{prospect.company}</span>
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {c.email ? (
                        <a href={`mailto:${c.email}`} className="flex items-center gap-1.5 text-primary hover:underline text-sm">
                          <Mail className="w-3 h-3" />{c.email}
                        </a>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      {c.phone ? (
                        <span className="flex items-center gap-1.5 text-muted-foreground text-sm">
                          <Phone className="w-3 h-3" />{c.phone}
                        </span>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => handleDelete(c.id)}
                        className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add Contact</DialogTitle></DialogHeader>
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
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>First Name *</Label>
                <Input value={form.firstName} onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Last Name *</Label>
                <Input value={form.lastName} onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Title</Label>
              <Input placeholder="e.g. CTO" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Phone</Label>
              <Input type="tel" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createMutation.isPending}>
              {createMutation.isPending ? "Creating..." : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
