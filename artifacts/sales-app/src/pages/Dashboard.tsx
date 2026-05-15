import { useGetDashboardStats } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import { Users, DollarSign, Activity, Trophy, Phone, Mail, Video, FileText, TrendingUp } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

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

function formatCurrency(val: number) {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(0)}K`;
  return `$${val.toFixed(0)}`;
}

const STATUS_ORDER = ["new", "contacted", "qualified", "proposal", "won", "lost"];

export default function Dashboard() {
  const { data: stats, isLoading } = useGetDashboardStats();

  if (isLoading) {
    return (
      <div className="p-8 space-y-6">
        <Skeleton className="h-8 w-40" />
        <div className="grid grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
        </div>
        <Skeleton className="h-56 rounded-xl" />
      </div>
    );
  }

  const pipeline = stats?.pipeline ?? [];
  const sortedPipeline = [...pipeline].sort(
    (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)
  );
  const maxCount = Math.max(...pipeline.map((p) => p.count), 1);

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Your pipeline at a glance</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="shadow-sm">
          <CardContent className="pt-5 pb-4 px-5">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Total Prospects</p>
              <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center">
                <Users className="w-3.5 h-3.5 text-primary" />
              </div>
            </div>
            <p className="text-3xl font-bold text-foreground">{stats?.totalProspects ?? 0}</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardContent className="pt-5 pb-4 px-5">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Pipeline Value</p>
              <div className="w-7 h-7 rounded-lg bg-violet-500/10 flex items-center justify-center">
                <TrendingUp className="w-3.5 h-3.5 text-violet-600" />
              </div>
            </div>
            <p className="text-3xl font-bold text-foreground">{formatCurrency(stats?.totalPipelineValue ?? 0)}</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardContent className="pt-5 pb-4 px-5">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">This Week</p>
              <div className="w-7 h-7 rounded-lg bg-amber-500/10 flex items-center justify-center">
                <Activity className="w-3.5 h-3.5 text-amber-600" />
              </div>
            </div>
            <p className="text-3xl font-bold text-foreground">{stats?.activitiesThisWeek ?? 0}</p>
            <p className="text-xs text-muted-foreground mt-0.5">activities</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardContent className="pt-5 pb-4 px-5">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Won Deals</p>
              <div className="w-7 h-7 rounded-lg bg-green-500/10 flex items-center justify-center">
                <Trophy className="w-3.5 h-3.5 text-green-600" />
              </div>
            </div>
            <p className="text-3xl font-bold text-foreground">{formatCurrency(stats?.wonDealsValue ?? 0)}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Pipeline stages */}
        <Card className="shadow-sm lg:col-span-3">
          <CardHeader className="pb-3 pt-5 px-5">
            <CardTitle className="text-sm font-semibold text-foreground">Pipeline by Stage</CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-5 space-y-3">
            {sortedPipeline.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">No prospects yet</p>
            ) : (
              sortedPipeline.map((stage) => (
                <div key={stage.status} className="flex items-center gap-3">
                  <div className="w-20 flex-shrink-0">
                    <Badge className={`text-xs font-medium border ${STATUS_COLORS[stage.status]}`}>
                      {stage.status}
                    </Badge>
                  </div>
                  <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full transition-all"
                      style={{ width: `${(stage.count / maxCount) * 100}%` }}
                    />
                  </div>
                  <div className="w-16 text-right flex items-center justify-end gap-2">
                    <span className="text-sm font-medium text-foreground">{stage.count}</span>
                    {stage.totalValue > 0 && (
                      <span className="text-xs text-muted-foreground">{formatCurrency(stage.totalValue)}</span>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Recent activity */}
        <Card className="shadow-sm lg:col-span-2">
          <CardHeader className="pb-3 pt-5 px-5">
            <CardTitle className="text-sm font-semibold text-foreground">Recent Activity</CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-5">
            {!stats?.recentActivities?.length ? (
              <p className="text-sm text-muted-foreground py-4 text-center">No activity yet</p>
            ) : (
              <div className="space-y-3">
                {stats.recentActivities.map((activity) => (
                  <div key={activity.id} className="flex items-start gap-3">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${ACTIVITY_COLORS[activity.type]}`}>
                      {ACTIVITY_ICONS[activity.type]}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{activity.subject}</p>
                      <p className="text-xs text-muted-foreground truncate">{activity.prospectName}</p>
                    </div>
                    <span className="text-xs text-muted-foreground flex-shrink-0 whitespace-nowrap">
                      {formatDistanceToNow(new Date(activity.createdAt), { addSuffix: true })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Quick links */}
      <div className="flex items-center gap-3">
        <Link href="/prospects">
          <span className="text-sm text-primary hover:underline cursor-pointer font-medium">View all prospects →</span>
        </Link>
        <span className="text-muted-foreground">·</span>
        <Link href="/activities">
          <span className="text-sm text-primary hover:underline cursor-pointer font-medium">View all activities →</span>
        </Link>
      </div>
    </div>
  );
}
