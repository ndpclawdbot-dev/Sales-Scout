import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Phone, Mail, MessageSquare, WifiOff, Users, CheckCircle2, TrendingUp, BarChart3 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const CHANNEL_CONFIG = {
  calls: { icon: Phone, label: "Calls", color: "bg-orange-100 text-orange-700 border-orange-200" },
  texts: { icon: MessageSquare, label: "Texts", color: "bg-teal-100 text-teal-700 border-teal-200" },
  emails: { icon: Mail, label: "Emails", color: "bg-blue-100 text-blue-700 border-blue-200" },
  off: { icon: WifiOff, label: "Off", color: "bg-slate-100 text-slate-500 border-slate-200" },
};

const KIND_ICONS: Record<string, React.ReactNode> = {
  call: <Phone className="w-3.5 h-3.5" />,
  text: <MessageSquare className="w-3.5 h-3.5" />,
  email: <Mail className="w-3.5 h-3.5" />,
  note: <span className="w-3.5 h-3.5 text-xs font-bold">N</span>,
};

export default function Dashboard() {
  const { data: stats, isLoading } = useQuery({
    queryKey: ["dashboard"],
    queryFn: api.getDashboard,
    refetchInterval: 60_000,
  });

  if (isLoading) {
    return (
      <div className="p-8 space-y-6">
        <Skeleton className="h-8 w-40" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  const { territories = [], totals, recentActivities = [], rotationState } = stats ?? {};

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Week {(rotationState?.currentWeekNumber ?? 0) + 1} of rotation
        </p>
      </div>

      {/* Global totals */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Active", value: totals?.active ?? 0, icon: Users, color: "text-primary", bg: "bg-primary/10" },
          { label: "Converted", value: totals?.converted ?? 0, icon: CheckCircle2, color: "text-teal-600", bg: "bg-teal-500/10" },
          { label: "Removed", value: totals?.removed ?? 0, icon: TrendingUp, color: "text-[#2864AA]", bg: "bg-[#2864AA]/10" },
          { label: "Disqualified", value: totals?.disqualified ?? 0, icon: WifiOff, color: "text-slate-500", bg: "bg-slate-500/10" },
        ].map(({ label, value, icon: Icon, color, bg }) => (
          <Card key={label} className="shadow-sm">
            <CardContent className="pt-5 pb-4 px-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
                <div className={`w-7 h-7 rounded-lg ${bg} flex items-center justify-center`}>
                  <Icon className={`w-3.5 h-3.5 ${color}`} />
                </div>
              </div>
              <p className="text-3xl font-bold">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Territory cards */}
      <div>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
          Territory Performance — This Week
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {territories.map(({ territory, totalActive, byTrack, byCycle, engagementRate, shootsBooked, meetingsBooked }) => {
            const ch = CHANNEL_CONFIG[territory.currentChannel];
            const ChIcon = ch.icon;
            return (
              <Card key={territory.id} className="shadow-sm">
                <CardHeader className="pb-3 pt-4 px-5">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-semibold">{territory.displayName}</CardTitle>
                    <Badge className={`text-xs border gap-1 ${ch.color}`}>
                      <ChIcon className="w-3 h-3" />
                      {ch.label}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="px-5 pb-4 space-y-3">
                  {/* Prospect count */}
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Active prospects</span>
                    <span className="font-semibold">{totalActive} / 100</span>
                  </div>
                  {/* Capacity bar */}
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full transition-all"
                      style={{ width: `${Math.min((totalActive / 100) * 100, 100)}%` }}
                    />
                  </div>
                  {/* By track */}
                  <div className="flex gap-3 text-xs">
                    <span className="text-[#F15A28] font-medium">{byTrack.decision_maker} DM</span>
                    <span className="text-[#2864AA] font-medium">{byTrack.top_agent} Top</span>
                    <span className="text-teal-600 font-medium">{byTrack.under_15} U15</span>
                  </div>
                  {/* By cycle */}
                  <div className="flex gap-3 text-xs text-muted-foreground">
                    <span>Cycle 1: {byCycle[1]}</span>
                    <span>Cycle 2: {byCycle[2]}</span>
                    <span>Cycle 3: {byCycle[3]}</span>
                  </div>
                  {/* Metrics */}
                  <div className="flex items-center gap-4 pt-1 border-t border-border text-xs">
                    <span className="text-muted-foreground">
                      <span className="font-semibold text-foreground">{engagementRate}%</span> engagement
                    </span>
                    <span className="text-muted-foreground">
                      <span className="font-semibold text-teal-600">{shootsBooked}</span> shoots
                    </span>
                    <span className="text-muted-foreground">
                      <span className="font-semibold text-[#2864AA]">{meetingsBooked}</span> meetings
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Weekly schedule + recent activity */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Weekly channel schedule */}
        <Card className="shadow-sm lg:col-span-2">
          <CardHeader className="pb-3 pt-5 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <BarChart3 className="w-4 h-4" />
              This Week's Channels
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-4 space-y-2">
            {territories.map(({ territory }) => {
              const ch = CHANNEL_CONFIG[territory.currentChannel];
              const ChIcon = ch.icon;
              return (
                <div key={territory.id} className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">{territory.displayName}</span>
                  <Badge className={`text-xs border gap-1 ${ch.color}`}>
                    <ChIcon className="w-3 h-3" />
                    {ch.label}
                  </Badge>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Recent activity */}
        <Card className="shadow-sm lg:col-span-3">
          <CardHeader className="pb-3 pt-5 px-5">
            <CardTitle className="text-sm font-semibold">Recent Activity</CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {!recentActivities.length ? (
              <p className="text-sm text-muted-foreground py-4 text-center">No activity yet</p>
            ) : (
              <div className="space-y-3">
                {recentActivities.map((a) => (
                  <div key={a.id} className="flex items-start gap-3">
                    <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5 text-primary">
                      {KIND_ICONS[a.kind]}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{a.prospectName}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {a.kind} {a.outcome ? `· ${a.outcome.replace("_", " ")}` : ""}{a.notes ? ` · ${a.notes}` : ""}
                      </p>
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
