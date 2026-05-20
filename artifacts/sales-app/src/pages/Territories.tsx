import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Phone, Mail, MessageSquare, WifiOff, ChevronRight, AlertCircle } from "lucide-react";

const CHANNEL_CONFIG = {
  calls: { icon: Phone, label: "Calls", color: "bg-orange-100 text-orange-700 border-orange-200" },
  texts: { icon: MessageSquare, label: "Texts", color: "bg-teal-100 text-teal-700 border-teal-200" },
  emails: { icon: Mail, label: "Emails", color: "bg-blue-100 text-blue-700 border-blue-200" },
  off: { icon: WifiOff, label: "Off", color: "bg-slate-100 text-slate-500 border-slate-200" },
};

function WeekPreview({ currentWeekNumber, territories }: {
  currentWeekNumber: number;
  territories: { id: number; displayName: string; phaseOffset: number }[];
}) {
  const channels = ["calls", "texts", "emails", "off"] as const;
  const weeks = Array.from({ length: 8 }, (_, i) => i);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className="text-left text-xs text-muted-foreground font-medium pb-2 pr-4">Territory</th>
            {weeks.map((w) => (
              <th
                key={w}
                className={`text-center text-xs font-medium pb-2 px-2 ${
                  w === currentWeekNumber % 8 ? "text-primary" : "text-muted-foreground"
                }`}
              >
                Wk {w + 1}
                {w === currentWeekNumber % 8 && " ←"}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {territories.map((t) => (
            <tr key={t.id}>
              <td className="pr-4 py-1.5 font-medium text-foreground text-xs">{t.displayName}</td>
              {weeks.map((w) => {
                const ch = channels[(w + t.phaseOffset) % 4];
                const cfg = CHANNEL_CONFIG[ch!];
                const isCurrent = w === currentWeekNumber % 8;
                return (
                  <td key={w} className="px-1 py-1.5 text-center">
                    <span className={`inline-block text-[10px] font-medium px-1.5 py-0.5 rounded border ${cfg.color} ${isCurrent ? "ring-1 ring-[#5BB6BC]" : ""}`}>
                      {cfg.label}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Territories() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");

  const { data: rotation, isLoading: rotationLoading } = useQuery({
    queryKey: ["rotation"],
    queryFn: api.getRotation,
  });

  const { data: territories, isLoading: terrLoading } = useQuery({
    queryKey: ["territories"],
    queryFn: api.getTerritories,
  });

  const advanceMutation = useMutation({
    mutationFn: api.advanceWeek,
    onSuccess: () => {
      toast({ title: "Advanced to next week" });
      qc.invalidateQueries({ queryKey: ["rotation"] });
      qc.invalidateQueries({ queryKey: ["territories"] });
      qc.invalidateQueries({ queryKey: ["daily"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) => api.updateTerritory(id, name),
    onSuccess: () => {
      toast({ title: "Territory renamed" });
      qc.invalidateQueries({ queryKey: ["territories"] });
      qc.invalidateQueries({ queryKey: ["rotation"] });
      setEditingId(null);
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const isLoading = rotationLoading || terrLoading;

  if (isLoading) {
    return (
      <div className="p-8 space-y-4">
        <Skeleton className="h-8 w-40" />
        <div className="grid grid-cols-2 gap-4">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-36 rounded-xl" />)}
        </div>
      </div>
    );
  }

  const currentWeekNumber = rotation?.currentWeekNumber ?? 0;

  return (
    <div className="p-6 space-y-5 max-w-5xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Territories</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Rotation Week {currentWeekNumber + 1} · Started {rotation?.rotationStartDate}
          </p>
        </div>
        <Button
          onClick={() => advanceMutation.mutate()}
          disabled={advanceMutation.isPending}
          variant="outline"
          className="gap-2"
        >
          <ChevronRight className="w-4 h-4" />
          {advanceMutation.isPending ? "Advancing..." : "Advance to Week " + (currentWeekNumber + 2)}
        </Button>
      </div>

      {/* Warning about advance */}
      <div className="flex items-start gap-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
        <span>Advancing the week triggers cycle evaluation — prospects at week 8 who don't meet engagement thresholds will be automatically removed.</span>
      </div>

      {/* Territory cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {(territories ?? []).map((territory) => {
          const ch = CHANNEL_CONFIG[territory.currentChannel];
          const ChIcon = ch.icon;
          return (
            <Card key={territory.id} className="shadow-sm">
              <CardHeader className="pb-2 pt-4 px-4">
                <div className="flex items-center justify-between gap-2">
                  {editingId === territory.id ? (
                    <div className="flex items-center gap-2 flex-1">
                      <Input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="h-7 text-sm"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === "Enter") renameMutation.mutate({ id: territory.id, name: editName });
                          if (e.key === "Escape") setEditingId(null);
                        }}
                      />
                      <Button size="sm" className="h-7 px-2 text-xs" onClick={() => renameMutation.mutate({ id: territory.id, name: editName })}>
                        Save
                      </Button>
                      <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-base">{territory.displayName}</CardTitle>
                      <button
                        className="text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => { setEditingId(territory.id); setEditName(territory.displayName); }}
                      >
                        rename
                      </button>
                    </div>
                  )}
                  <Badge className={`text-xs border gap-1 flex-shrink-0 ${ch.color}`}>
                    <ChIcon className="w-3 h-3" />
                    {ch.label} this week
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-2">
                <p className="text-xs text-muted-foreground">
                  Phase offset {territory.phaseOffset} · {["Calls→Texts→Emails→Off","Texts→Emails→Off→Calls","Emails→Off→Calls→Texts","Off→Calls→Texts→Emails"][territory.phaseOffset]}
                </p>
                <div className="flex gap-1.5 flex-wrap">
                  {(["calls", "texts", "emails", "off"] as const).map((ch, idx) => {
                    const upcoming = (["calls", "texts", "emails", "off"] as const)[(currentWeekNumber + territory.phaseOffset + idx) % 4];
                    const cfg = CHANNEL_CONFIG[upcoming!];
                    const UpIcon = cfg.icon;
                    return (
                      <span key={idx} className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${cfg.color} ${idx === 0 ? "ring-1 ring-[#5BB6BC]" : "opacity-60"}`}>
                        <UpIcon className="w-2.5 h-2.5 inline mr-0.5" />
                        Wk+{idx}
                      </span>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* 8-week rotation preview */}
      <Card className="shadow-sm">
        <CardHeader className="pb-2 pt-4 px-4">
          <CardTitle className="text-sm">8-Week Rotation Preview</CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          <WeekPreview
            currentWeekNumber={currentWeekNumber}
            territories={(territories ?? []).map((t) => ({
              id: t.id,
              displayName: t.displayName,
              phaseOffset: t.phaseOffset,
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
