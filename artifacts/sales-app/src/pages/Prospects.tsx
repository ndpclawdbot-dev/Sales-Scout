import { useState } from "react";
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { Link } from "wouter";
import { api, type Track, type ProspectStatus } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Search, Plus, Star, Trash2, ChevronLeft, ChevronRight, Phone, Mail, PlayCircle } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { formatDistanceToNow } from "date-fns";

const TRACK_CONFIG: Record<Track, { label: string; bg: string; color: string }> = {
  decision_maker: { label: "Decision Maker", bg: "bg-orange-50 border-orange-200", color: "text-orange-700" },
  top_agent: { label: "Top Agent", bg: "bg-blue-50 border-blue-200", color: "text-blue-700" },
  under_15: { label: "Under-15", bg: "bg-teal-50 border-teal-200", color: "text-teal-700" },
};

const STATUS_CONFIG: Record<ProspectStatus, { label: string; color: string }> = {
  pool: { label: "Pool", color: "bg-[#C7D9E4] text-[#0D1529] border-[#b3cad7]" },
  active: { label: "Active", color: "bg-teal-50 text-teal-700 border-teal-200" },
  inactive: { label: "Inactive", color: "bg-slate-100 text-slate-600 border-slate-300" },
  removed: { label: "Removed", color: "bg-slate-50 text-slate-500 border-slate-200" },
  converted: { label: "Converted", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  disqualified: { label: "Disqualified", color: "bg-red-50 text-red-700 border-red-200" },
  unresponsive: { label: "Unresponsive", color: "bg-yellow-50 text-yellow-700 border-yellow-200" },
};

const PAGE_SIZE = 50;

export default function Prospects() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [trackFilter, setTrackFilter] = useState<Track | "all">("all");
  const [statusFilter, setStatusFilter] = useState<ProspectStatus | "all">("active");
  const [territoryFilter, setTerritoryFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [showAdd, setShowAdd] = useState(false);
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  // Bulk selection state (pool tab only)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [selectAllMatching, setSelectAllMatching] = useState(false);

  const [form, setForm] = useState({
    firstName: "", lastName: "", email: "", phone: "",
    brokerage: "", track: "top_agent" as Track, listingsPerYear: "",
    territoryId: "", notes: "",
  });

  const { data: territories } = useQuery({ queryKey: ["territories"], queryFn: api.getTerritories });

  const { data: result, isLoading, isFetching, isError, error } = useQuery({
    queryKey: ["prospects", search, trackFilter, statusFilter, territoryFilter, page],
    queryFn: () =>
      api.getProspects({
        search: search || undefined,
        track: trackFilter !== "all" ? trackFilter : undefined,
        status: statusFilter !== "all" ? statusFilter : undefined,
        territoryId: territoryFilter !== "all" ? parseInt(territoryFilter) : undefined,
        page,
        limit: PAGE_SIZE,
      }),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    retry: 1,
  });

  const prospects = result?.data ?? [];
  const total = result?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const createMutation = useMutation({
    mutationFn: () =>
      api.createProspect({
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email || undefined,
        phone: form.phone || undefined,
        brokerage: form.brokerage || undefined,
        territoryId: form.territoryId ? parseInt(form.territoryId) : undefined,
        track: form.track,
        listingsPerYear: form.listingsPerYear ? parseInt(form.listingsPerYear) : undefined,
        notes: form.notes || undefined,
      }),
    onSuccess: () => {
      toast({ title: "Prospect added" });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["daily"] });
      setShowAdd(false);
      setForm({ firstName: "", lastName: "", email: "", phone: "", brokerage: "", track: "top_agent", listingsPerYear: "", territoryId: "", notes: "" });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: api.deleteProspect,
    onSuccess: () => {
      toast({ title: "Prospect removed" });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["daily"] });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const activateMutation = useMutation({
    mutationFn: api.activateProspect,
    onSuccess: () => {
      toast({ title: "Prospect activated", description: "Now in active outreach rotation." });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["daily"] });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const bulkActivateMutation = useMutation({
    mutationFn: api.bulkActivate,
    onSuccess: (data) => {
      toast({ title: `Activated ${data.activated.toLocaleString()} prospect${data.activated !== 1 ? "s" : ""}`, description: "They are now in the active outreach rotation." });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["daily"] });
      setSelectedIds(new Set());
      setSelectAllMatching(false);
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  // ─── Selection helpers ──────────────────────────────────────────────────────

  function clearSelection() {
    setSelectedIds(new Set());
    setSelectAllMatching(false);
  }

  function toggleSelect(id: number) {
    setSelectAllMatching(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleSelectPage() {
    const allOnPage = prospects.every((p) => selectedIds.has(p.id));
    if (allOnPage) {
      clearSelection();
    } else {
      setSelectAllMatching(false);
      setSelectedIds(new Set(prospects.map((p) => p.id)));
    }
  }

  function handleBulkActivate() {
    if (selectAllMatching) {
      bulkActivateMutation.mutate({
        allMatching: true,
        track: trackFilter !== "all" ? trackFilter : undefined,
        territoryId: territoryFilter !== "all" ? parseInt(territoryFilter) : undefined,
      });
    } else {
      bulkActivateMutation.mutate({ ids: [...selectedIds] });
    }
  }

  const allOnPageSelected = prospects.length > 0 && prospects.every((p) => selectedIds.has(p.id));
  const someOnPageSelected = prospects.some((p) => selectedIds.has(p.id));
  const selectionCount = selectAllMatching ? total : selectedIds.size;

  return (
    <div className={`p-6 space-y-5 max-w-5xl ${selectedIds.size > 0 || selectAllMatching ? "pb-24" : ""}`}>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Prospects</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {total.toLocaleString()} prospect{total !== 1 ? "s" : ""}
            {isFetching && !isLoading && <span className="ml-1 text-muted-foreground/60">·&nbsp;loading…</span>}
          </p>
        </div>
        <Button onClick={() => setShowAdd(true)} className="gap-2">
          <Plus className="w-4 h-4" /> Add Prospect
        </Button>
      </div>

      {/* Filters */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-48 max-w-64">
            <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); clearSelection(); }}
              placeholder="Search name, brokerage..."
              className="pl-8 h-9"
            />
          </div>
          {/* Status filter */}
          {(["all", "pool", "active", "converted", "removed", "disqualified", "unresponsive"] as const).map((s) => (
            <button
              key={s}
              onClick={() => { setStatusFilter(s as ProspectStatus | "all"); setPage(1); clearSelection(); }}
              className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                statusFilter === s
                  ? s === "pool"
                    ? "bg-[#0D1529] text-white border-[#0D1529]"
                    : "bg-foreground text-background border-foreground"
                  : "bg-background text-muted-foreground border-border hover:border-foreground"
              }`}
            >
              {s === "all" ? "All Status" : STATUS_CONFIG[s as ProspectStatus].label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          {/* Track filter */}
          {(["all", "decision_maker", "top_agent", "under_15"] as const).map((t) => (
            <button
              key={t}
              onClick={() => { setTrackFilter(t); setPage(1); clearSelection(); }}
              className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                trackFilter === t ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:border-foreground"
              }`}
            >
              {t === "all" ? "All Tracks" : TRACK_CONFIG[t].label}
            </button>
          ))}
          {/* Territory filter */}
          <Select
            value={territoryFilter}
            onValueChange={(v) => { setTerritoryFilter(v); setPage(1); clearSelection(); }}
          >
            <SelectTrigger className="h-8 w-44 text-sm">
              <SelectValue placeholder="All Territories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Territories</SelectItem>
              {(territories ?? []).map((t) => (
                <SelectItem key={t.id} value={String(t.id)}>{t.displayName}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Pool mode — select-all toolbar row */}
      {statusFilter === "pool" && (
        <div className="space-y-2">
          <div className="flex items-center gap-3 bg-white border rounded-xl px-4 py-2.5">
            <Checkbox
              checked={allOnPageSelected ? true : someOnPageSelected ? "indeterminate" : false}
              onCheckedChange={toggleSelectPage}
              disabled={prospects.length === 0 || isLoading}
              aria-label="Select all on page"
            />
            <span className="text-sm text-muted-foreground flex-1">
              {selectAllMatching
                ? <span className="font-medium text-[#0D1529]">All {total.toLocaleString()} matching selected</span>
                : selectedIds.size > 0
                  ? <span className="font-medium text-[#0D1529]">{selectedIds.size.toLocaleString()} of {total.toLocaleString()} selected</span>
                  : <span>{total.toLocaleString()} contacts in pool — check boxes to select</span>
              }
            </span>
            {selectedIds.size === 0 && !selectAllMatching && null}
          </div>
          {/* "Select all matching" offer banner */}
          {!selectAllMatching && allOnPageSelected && total > PAGE_SIZE && (
            <div className="flex items-center justify-between bg-[#C7D9E4]/40 border border-[#C7D9E4] rounded-lg px-4 py-2.5 text-sm text-[#0D1529]">
              <span>All {prospects.length} on this page selected.</span>
              <button
                className="text-[#2864AA] font-semibold hover:underline whitespace-nowrap ml-3"
                onClick={() => setSelectAllMatching(true)}
              >
                Select all {total.toLocaleString()} matching current filters →
              </button>
            </div>
          )}
        </div>
      )}

      {/* List */}
      {isLoading ? (
        <div className="space-y-2">
          {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-16 rounded-lg" />)}
        </div>
      ) : isError ? (
        <div className="text-center py-16 rounded-xl border border-red-200 bg-red-50">
          <p className="font-medium text-red-700">Failed to load prospects</p>
          <p className="text-sm text-red-600 mt-1">{(error as Error)?.message}</p>
          <p className="text-xs text-muted-foreground mt-3">
            If this mentions "pool" or enum, run <code className="bg-muted px-1 rounded">cd lib/db && npm run push-force</code> then reload.
          </p>
        </div>
      ) : prospects.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          {statusFilter === "pool" ? (
            <>
              <p className="font-medium">No contacts in pool yet</p>
              <p className="text-sm mt-1">
                Zoho-imported contacts start in pool. Go to{" "}
                <strong>Settings → Zoho CRM → Reset Zoho Contacts to Pool</strong>{" "}
                if contacts were imported before this feature was added.
              </p>
            </>
          ) : (
            <>
              <p className="font-medium">No prospects found</p>
              <p className="text-sm mt-1">Try adjusting your filters or add a new prospect.</p>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {prospects.map((p) => {
            const track = TRACK_CONFIG[p.track];
            const status = STATUS_CONFIG[p.status];
            const isPool = p.status === "pool";
            const isSelected = selectedIds.has(p.id);
            return (
              <div
                key={p.id}
                className={`bg-white border rounded-xl px-5 py-4 flex items-start gap-3 hover:shadow-sm transition-shadow ${isPool && isSelected ? "border-[#5BB6BC] bg-teal-50/30" : ""}`}
                onMouseEnter={() => setHoveredId(p.id)}
                onMouseLeave={() => setHoveredId(null)}
              >
                {/* Checkbox (pool mode only) or priority star */}
                {isPool ? (
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={() => toggleSelect(p.id)}
                    className="mt-1 flex-shrink-0"
                  />
                ) : (
                  p.isPriority && <Star className="w-4 h-4 mt-1 text-[#F15A28] fill-[#F15A28] flex-shrink-0" />
                )}

                <div className="flex-1 min-w-0 space-y-1">
                  {/* Line 1: name + badges */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link href={`/prospects/${p.id}`}>
                      <span className="font-semibold text-base hover:text-primary cursor-pointer leading-tight">
                        {p.firstName} {p.lastName}
                      </span>
                    </Link>
                    <Badge className={`text-xs border ${track.bg} ${track.color}`}>{track.label}</Badge>
                    <Badge className={`text-xs border ${status.color}`}>{status.label}</Badge>
                  </div>
                  {/* Line 2: contact info */}
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-foreground/80">
                    {p.brokerage && <span className="font-medium">{p.brokerage}</span>}
                    {p.phone && (
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <Phone className="w-3.5 h-3.5" />{p.phone}
                      </span>
                    )}
                    {p.email && (
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <Mail className="w-3.5 h-3.5" />{p.email}
                      </span>
                    )}
                  </div>
                  {/* Line 3: meta */}
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    {p.listingsPerYear != null && <span>{p.listingsPerYear} listings/yr</span>}
                    {p.territory && <span>{p.territory.displayName}</span>}
                    {p.status === "active" && (
                      <span>
                        Cycle {p.cycleNumber}
                        {p.tier === 1 ? ` · Sprint ${p.sprintStep}/5` : ""}
                        {p.tier === 2 && p.cycleWeek ? ` · Wk ${p.cycleWeek}/8` : ""}
                        {" · "}{p.engagementCountThisCycle} eng.
                      </span>
                    )}
                    <span>{formatDistanceToNow(new Date(p.updatedAt), { addSuffix: true })}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0 mt-0.5">
                  {isPool ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 h-8 text-xs border-[#F15A28] text-[#F15A28] hover:bg-[#F15A28] hover:text-white"
                      disabled={activateMutation.isPending}
                      onClick={(e) => { e.stopPropagation(); activateMutation.mutate(p.id); }}
                    >
                      <PlayCircle className="w-3.5 h-3.5" />
                      Activate
                    </Button>
                  ) : hoveredId === p.id ? (
                    <button
                      onClick={() => deleteMutation.mutate(p.id)}
                      className="w-7 h-7 flex items-center justify-center rounded hover:bg-red-50 text-red-400 hover:text-red-600 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                  <Link href={`/prospects/${p.id}`}>
                    <ChevronRight className="w-4 h-4 text-muted-foreground hover:text-foreground cursor-pointer" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {!isLoading && total > PAGE_SIZE && (
        <div className="flex items-center justify-between pt-2 border-t border-border">
          <span className="text-sm text-muted-foreground">
            {((page - 1) * PAGE_SIZE + 1).toLocaleString()}–{Math.min(page * PAGE_SIZE, total).toLocaleString()} of {total.toLocaleString()}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2"
              onClick={() => { setPage(1); clearSelection(); }}
              disabled={page === 1}
            >
              First
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2"
              onClick={() => { setPage((p) => p - 1); clearSelection(); }}
              disabled={page === 1}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm font-medium px-2 min-w-[6rem] text-center">
              Page {page} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2"
              onClick={() => { setPage((p) => p + 1); clearSelection(); }}
              disabled={page >= totalPages}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2"
              onClick={() => { setPage(totalPages); clearSelection(); }}
              disabled={page >= totalPages}
            >
              Last
            </Button>
          </div>
        </div>
      )}

      {/* Fixed floating action bar — appears whenever any pool contacts are checked */}
      {(selectedIds.size > 0 || selectAllMatching) && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 bg-[#0D1529] text-white rounded-2xl px-6 py-3.5 shadow-2xl border border-white/10 animate-in slide-in-from-bottom-4 duration-200">
          <span className="text-sm font-medium tabular-nums">
            {selectAllMatching ? total.toLocaleString() : selectedIds.size.toLocaleString()} selected
          </span>
          <div className="w-px h-4 bg-white/20" />
          <button
            onClick={clearSelection}
            className="text-xs text-white/60 hover:text-white transition-colors"
          >
            Clear
          </button>
          <Button
            onClick={handleBulkActivate}
            disabled={bulkActivateMutation.isPending}
            className="bg-[#F15A28] hover:bg-[#d64e22] text-white h-8 px-4 gap-1.5"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            {bulkActivateMutation.isPending
              ? "Activating…"
              : `Activate ${selectAllMatching ? total.toLocaleString() : selectedIds.size.toLocaleString()}`}
          </Button>
        </div>
      )}

      {/* Add Prospect Dialog */}
      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>Add Prospect</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs mb-1.5 block">First Name *</Label>
                <Input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} placeholder="Jane" />
              </div>
              <div>
                <Label className="text-xs mb-1.5 block">Last Name *</Label>
                <Input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} placeholder="Smith" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs mb-1.5 block">Phone</Label>
                <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="(555) 000-0000" />
              </div>
              <div>
                <Label className="text-xs mb-1.5 block">Email</Label>
                <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="jane@brokerage.com" type="email" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs mb-1.5 block">Brokerage</Label>
                <Input value={form.brokerage} onChange={(e) => setForm({ ...form, brokerage: e.target.value })} placeholder="ABC Realty" />
              </div>
              <div>
                <Label className="text-xs mb-1.5 block">Listings / Year</Label>
                <Input value={form.listingsPerYear} onChange={(e) => setForm({ ...form, listingsPerYear: e.target.value })} placeholder="12" type="number" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs mb-1.5 block">Track *</Label>
                <Select value={form.track} onValueChange={(v) => setForm({ ...form, track: v as Track })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="decision_maker">Decision Maker</SelectItem>
                    <SelectItem value="top_agent">Top Agent (15+)</SelectItem>
                    <SelectItem value="under_15">Under-15 Agent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs mb-1.5 block">Territory</Label>
                <Select value={form.territoryId} onValueChange={(v) => setForm({ ...form, territoryId: v })}>
                  <SelectTrigger><SelectValue placeholder="Select..." /></SelectTrigger>
                  <SelectContent>
                    {(territories ?? []).map((t) => (
                      <SelectItem key={t.id} value={String(t.id)}>{t.displayName}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs mb-1.5 block">Notes</Label>
              <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Any notes..." rows={2} className="text-sm" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button onClick={() => createMutation.mutate()} disabled={!form.firstName || !form.lastName || createMutation.isPending}>
              {createMutation.isPending ? "Adding..." : "Add Prospect"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
