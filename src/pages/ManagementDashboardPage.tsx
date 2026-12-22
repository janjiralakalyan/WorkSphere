import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Database,
  Download,
  Megaphone,
  PhoneCall,
  Plus,
  Target,
  TrendingUp,
  UserCheck,
  UserPlus,
  UsersRound,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import {
  formatDateIST,
  getDateRangeForPreset,
  getDaysRemaining,
  getPersonalizedGreeting,
  getTodayIST,
  type DatePreset,
} from '@/utils/ist';
import {
  buildRegistrationTimeSeries,
  computeSmartAlerts,
  getEventRegistrationStats,
  getMemberVerifiedRegistrations,
  getMemberEffectiveTarget,
  getTeamEffectiveTarget,
} from '@/utils/metrics';
import { calculateTargetMetrics, extractThresholds } from '@/utils/targets';
import { exportToCSV } from '@/utils/export';
import { downloadTodaysReportPDF } from '@/utils/dailyPdfReport';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { StatCard } from '@/components/ui/StatCard';
import { Button } from '@/components/ui/Button';
import { Badge, getStatusBadgeTone } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Avatar } from '@/components/ui/Avatar';
import { DashboardSkeleton } from '@/components/ui/LoadingState';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';

export function ManagementDashboardPage() {
  const { profile, settings } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const navigate = useNavigate();

  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [customStart, setCustomStart] = useState(getTodayIST());
  const [customEnd, setCustomEnd] = useState(getTodayIST());
  const [chartGranularity, setChartGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const dateRange = useMemo(
    () => getDateRangeForPreset(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const thresholds = extractThresholds(settings);
  const greeting = getPersonalizedGreeting(profile?.full_name || 'Leader', profile?.role || 'admin');

  const computed = useMemo(() => {
    if (!data) return null;

    const members = data.profiles.filter((p) => p.role === 'member');
    const activePrograms = data.events.filter((e) => e.status === 'active');

    // Verified & Reported in selected date range
    const rangeVerifiedInd = data.registrations.filter(
      (r) =>
        r.status === 'verified' &&
        r.registration_date >= dateRange.start &&
        r.registration_date <= dateRange.end
    ).length;
    const rangeVerifiedBulk = data.registrationCounts
      .filter(
        (c) =>
          c.approval_status === 'approved' &&
          c.report_date >= dateRange.start &&
          c.report_date <= dateRange.end
      )
      .reduce((s, c) => s + c.verified_count, 0);
    const rangeVerified = rangeVerifiedInd + rangeVerifiedBulk;

    const rangeReportedInd = data.registrations.filter(
      (r) =>
        r.status !== 'rejected' &&
        r.status !== 'cancelled' &&
        r.registration_date >= dateRange.start &&
        r.registration_date <= dateRange.end
    ).length;
    const rangeReportedBulk = data.registrationCounts
      .filter(
        (c) =>
          c.approval_status !== 'rejected' &&
          c.report_date >= dateRange.start &&
          c.report_date <= dateRange.end
      )
      .reduce((s, c) => s + c.reported_count, 0);
    const rangeReported = rangeReportedInd + rangeReportedBulk;

    const totalProgramTarget = data.events
      .filter((e) => e.status !== 'archived' && e.status !== 'cancelled')
      .reduce((s, e) => s + e.total_target, 0);
    const allTimeVerified =
      data.registrations.filter((r) => r.status === 'verified').length +
      data.registrationCounts
        .filter((c) => c.approval_status === 'approved')
        .reduce((s, c) => s + c.verified_count, 0);
    const overallAchievement = calculateTargetMetrics(allTimeVerified, totalProgramTarget, thresholds);

    const pendingReports = data.dailyReports.filter(
      (r) => r.status === 'submitted' || r.status === 'under_review'
    );
    const pendingTasks = data.tasks.filter((t) => t.status !== 'completed');

    // Time-series chart data
    const dailySeries = buildRegistrationTimeSeries(data.registrations, data.registrationCounts, 14);
    const weeklySeries = (() => {
      const weeks: Array<{ label: string; verified: number; reported: number }> = [];
      const full30 = buildRegistrationTimeSeries(data.registrations, data.registrationCounts, 28);
      for (let w = 0; w < 4; w++) {
        const slice = full30.slice(w * 7, (w + 1) * 7);
        weeks.push({
          label: `Week ${w + 1}`,
          verified: slice.reduce((s, p) => s + p.verified, 0),
          reported: slice.reduce((s, p) => s + p.reported, 0),
        });
      }
      return weeks;
    })();
    const monthlySeries = (() => {
      const map = new Map<string, { label: string; verified: number; reported: number }>();
      for (const r of data.registrations) {
        const key = r.registration_date.slice(0, 7);
        const cur = map.get(key) || { label: key, verified: 0, reported: 0 };
        if (r.status === 'verified') cur.verified += 1;
        if (r.status !== 'rejected' && r.status !== 'cancelled') cur.reported += 1;
        map.set(key, cur);
      }
      for (const c of data.registrationCounts) {
        const key = c.report_date.slice(0, 7);
        const cur = map.get(key) || { label: key, verified: 0, reported: 0 };
        if (c.approval_status === 'approved') cur.verified += c.verified_count;
        if (c.approval_status !== 'rejected') cur.reported += c.reported_count;
        map.set(key, cur);
      }
      return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label)).slice(-6);
    })();

    // Program comparison
    const programComparison = data.events
      .filter((e) => e.status !== 'archived')
      .slice(0, 6)
      .map((e) => {
        const st = getEventRegistrationStats(e.id, data.registrations, data.registrationCounts);
        return {
          id: e.id,
          name: e.name.length > 18 ? `${e.name.slice(0, 18)}…` : e.name,
          fullName: e.name,
          verified: st.verified,
          reported: st.reported,
          target: e.total_target,
        };
      });

    // Team performance
    const teamPerformance = data.teams.map((t) => {
      const mIds = data.teamMembers.filter((tm) => tm.team_id === t.id).map((tm) => tm.member_id);
      const verified = mIds.reduce(
        (sum, mid) =>
          sum +
          getMemberVerifiedRegistrations(
            mid,
            data.registrations,
            data.registrationCounts,
            undefined,
            dateRange.start,
            dateRange.end
          ),
        0
      );
      const target = getTeamEffectiveTarget(t.id, data.targets);
      const metrics = calculateTargetMetrics(verified, target, thresholds);
      return { team: t, memberCount: mIds.length, ...metrics };
    });

    // Individual rankings
    const memberRankings = members
      .map((m) => {
        const verified = getMemberVerifiedRegistrations(
          m.id,
          data.registrations,
          data.registrationCounts,
          undefined,
          dateRange.start,
          dateRange.end
        );
        const target = getMemberEffectiveTarget(m.id, data.targets);
        const metrics = calculateTargetMetrics(verified, target, thresholds);
        return { member: m, ...metrics };
      })
      .sort((a, b) => b.completed - a.completed || b.percentage - a.percentage);

    const smartAlerts = computeSmartAlerts(data, settings);

    return {
      members,
      activePrograms,
      rangeVerified,
      rangeReported,
      overallAchievement,
      pendingReports,
      pendingTasks,
      chartSeries:
        chartGranularity === 'daily'
          ? dailySeries
          : chartGranularity === 'weekly'
          ? weeklySeries
          : monthlySeries,
      programComparison,
      teamPerformance,
      memberRankings,
      smartAlerts,
    };
  }, [data, dateRange, thresholds, chartGranularity, settings]);

  if (isLoading || !computed || !data) {
    return <DashboardSkeleton cards={8} />;
  }

  const quickActions = [
    { label: 'Create Event', icon: Plus, path: '/programs?action=create', shortcut: 'Alt+N', primary: true },
    { label: 'Add Member', icon: UserPlus, path: '/members?action=invite', shortcut: 'Alt+M' },
    { label: 'Create Team', icon: UsersRound, path: '/teams?action=create' },
    { label: 'Assign Task', icon: CheckSquare, path: '/tasks?action=create', shortcut: 'Alt+T' },
    { label: 'Set Targets', icon: Target, path: '/targets?action=create' },
    { label: 'Review Reports', icon: ClipboardCheck, path: '/daily-reports', shortcut: 'Alt+R' },
    { label: 'Student Data Bank', icon: Database, path: '/student-data' },
    { label: 'Students Contacted', icon: PhoneCall, path: '/students-contacted' },
    { label: 'Send Announcement', icon: Megaphone, path: '/notifications?action=announce' },
  ];

  const handleQuickExport = () => {
    const rows = computed.memberRankings.map((r, idx) => ({
      Rank: idx + 1,
      Member: r.member.full_name,
      Email: r.member.email,
      VerifiedRegistrations: r.completed,
      AssignedTarget: r.target,
      AchievementPercent: `${r.percentage}%`,
      Status: r.statusLabel,
    }));
    exportToCSV(rows, `worksphere-summary-${dateRange.start}-to-${dateRange.end}.csv`);
  };

  const handleDownloadTodaysPdf = () => {
    if (!profile) return;
    const filename = downloadTodaysReportPDF({ data, profile, settings });
    toast.success(`Downloaded ${filename}`);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Greeting + Date Filter Header */}
      <div className="flex flex-col gap-3.5 sm:gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-6 shadow-[0_1px_3px_rgba(23,32,51,0.04)]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-[#010B1C]">
              {greeting.headline}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#64748B]">{greeting.subline}</p>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-[#F0F0F1] p-1">
            {(
              [
                ['today', 'Today'],
                ['yesterday', 'Yesterday'],
                ['this_week', 'This Week'],
                ['this_month', 'This Month'],
                ['custom', 'Custom'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                  preset === key
                    ? 'bg-[#011E39] text-[#FEFEFE] shadow-2xs font-semibold'
                    : 'text-[#64748B] hover:text-[#010B1C]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 pt-2 border-t border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 text-xs text-[#64748B]">
              <span>From</span>
              <Input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="w-full sm:w-40 h-8 text-xs"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 text-xs text-[#64748B]">
              <span>To</span>
              <Input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="w-full sm:w-40 h-8 text-xs"
              />
            </div>
          </div>
        )}

        {/* Quick Action Center */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap pt-3 border-t border-slate-100">
          <span className="hidden sm:inline text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mr-1 shrink-0">
            Quick Actions:
          </span>
          {quickActions.map((act) => {
            const Icon = act.icon;
            return (
              <Button
                key={act.label}
                size="sm"
                variant={act.primary ? 'accent' : 'outline'}
                leftIcon={<Icon className="h-3.5 w-3.5" />}
                title={act.shortcut ? `${act.label} (${act.shortcut})` : act.label}
                onClick={() => navigate(act.path)}
                className="shrink-0 whitespace-nowrap"
              >
                {act.label}
              </Button>
            );
          })}
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={handleQuickExport}
            className="shrink-0 whitespace-nowrap"
          >
            Export Report
          </Button>
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={handleDownloadTodaysPdf}
            className="shrink-0 whitespace-nowrap"
          >
            Today&apos;s Report (PDF)
          </Button>
        </div>
      </div>

      {/* 8 Summary Stat Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label="Total Programs"
          value={data.events.length}
          sublabel={`${computed.activePrograms.length} active right now`}
          icon={<CalendarRange className="h-5 w-5" />}
          tone="primary"
          onClick={() => navigate('/programs')}
        />
        <StatCard
          label="Active Programs"
          value={computed.activePrograms.length}
          sublabel="Live registration campaigns"
          icon={<TrendingUp className="h-5 w-5" />}
          tone="success"
          onClick={() => navigate('/programs')}
        />
        <StatCard
          label="Total Team Members"
          value={computed.members.length}
          sublabel={`${computed.members.filter((m) => m.status === 'active').length} active members`}
          icon={<UserCheck className="h-5 w-5" />}
          tone="primary"
          onClick={() => navigate('/members')}
        />
        <StatCard
          label="Total Marketing Teams"
          value={data.teams.length}
          sublabel={`${data.teams.filter((t) => t.status === 'active').length} active teams`}
          icon={<UsersRound className="h-5 w-5" />}
          tone="neutral"
          onClick={() => navigate('/teams')}
        />
        <StatCard
          label="Registrations (Selected Period)"
          value={computed.rangeVerified}
          sublabel={`${computed.rangeReported} reported • ${computed.rangeVerified} verified`}
          icon={<UserPlus className="h-5 w-5" />}
          tone="success"
          onClick={() => navigate('/registrations')}
        />
        <StatCard
          label="Overall Target Achievement"
          value={`${computed.overallAchievement.percentage}%`}
          sublabel={`${computed.overallAchievement.completed} / ${computed.overallAchievement.target} verified`}
          icon={<Target className="h-5 w-5" />}
          tone={computed.overallAchievement.tone === 'danger' ? 'warning' : computed.overallAchievement.tone}
          onClick={() => navigate('/targets')}
        />
        <StatCard
          label="Pending Reports"
          value={computed.pendingReports.length}
          sublabel="Awaiting review & approval"
          icon={<ClipboardCheck className="h-5 w-5" />}
          tone={computed.pendingReports.length > 0 ? 'warning' : 'success'}
          onClick={() => navigate('/daily-reports')}
        />
        <StatCard
          label="Pending Tasks"
          value={computed.pendingTasks.length}
          sublabel={`${computed.smartAlerts.overdueTasks.length} overdue tasks`}
          icon={<CheckSquare className="h-5 w-5" />}
          tone={computed.smartAlerts.overdueTasks.length > 0 ? 'danger' : 'primary'}
          onClick={() => navigate('/tasks')}
        />
      </div>

      {/* Smart Attention Strip */}
      <Card className="border-[#FCA622]/40 bg-gradient-to-r from-[#FDDE81]/20 via-[#FEFEFE] to-[#FEFEFE]">
        <CardHeader className="py-3.5">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#E9982F]" />
            <CardTitle>Smart Attention Center — Items Requiring Action</CardTitle>
          </div>
          <Badge tone="warning">Live IST Monitoring</Badge>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-2.5 sm:gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <button
            type="button"
            onClick={() => navigate('/daily-reports')}
            className="rounded-xl border border-slate-200 bg-[#FEFEFE] p-3 text-left hover:border-[#E9982F] transition-colors cursor-pointer"
          >
            <p className="text-[11px] text-[#64748B]">Missing Today&apos;s Report</p>
            <p className="mt-1 text-lg font-bold text-[#010B1C]">{computed.smartAlerts.missingReports.length}</p>
          </button>
          <button
            type="button"
            onClick={() => navigate('/daily-reports')}
            className="rounded-xl border border-slate-200 bg-[#FEFEFE] p-3 text-left hover:border-[#E9982F] transition-colors cursor-pointer"
          >
            <p className="text-[11px] text-[#64748B]">Unapproved Reports</p>
            <p className="mt-1 text-lg font-bold text-[#E9982F]">{computed.smartAlerts.unapprovedReports.length}</p>
          </button>
          <button
            type="button"
            onClick={() => navigate('/targets')}
            className="rounded-xl border border-slate-200 bg-[#FEFEFE] p-3 text-left hover:border-[#E9982F] transition-colors cursor-pointer"
          >
            <p className="text-[11px] text-[#64748B]">Members Below Target</p>
            <p className="mt-1 text-lg font-bold text-[#EF4444]">{computed.smartAlerts.membersBelowTarget.length}</p>
          </button>
          <button
            type="button"
            onClick={() => navigate('/tasks')}
            className="rounded-xl border border-slate-200 bg-[#FEFEFE] p-3 text-left hover:border-[#E9982F] transition-colors cursor-pointer"
          >
            <p className="text-[11px] text-[#64748B]">Overdue Tasks</p>
            <p className="mt-1 text-lg font-bold text-[#EF4444]">{computed.smartAlerts.overdueTasks.length}</p>
          </button>
          <button
            type="button"
            onClick={() => navigate('/programs')}
            className="rounded-xl border border-slate-200 bg-[#FEFEFE] p-3 text-left hover:border-[#E9982F] transition-colors cursor-pointer"
          >
            <p className="text-[11px] text-[#64748B]">Deadlines (&le; 7 Days)</p>
            <p className="mt-1 text-lg font-bold text-[#011E39]">{computed.smartAlerts.upcomingDeadlines.length}</p>
          </button>
          <button
            type="button"
            onClick={() => navigate('/programs')}
            className="rounded-xl border border-slate-200 bg-[#FEFEFE] p-3 text-left hover:border-[#E9982F] transition-colors cursor-pointer"
          >
            <p className="text-[11px] text-[#64748B]">Programs Behind</p>
            <p className="mt-1 text-lg font-bold text-[#925400]">{computed.smartAlerts.programsBehind.length}</p>
          </button>
        </CardContent>
      </Card>

      {/* Analytics Row: Registration Trend + Program Comparison */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Registration Velocity (Verified vs Reported)</CardTitle>
              <CardDescription>Verified records are separated from unverified reported counts</CardDescription>
            </div>
            <div className="flex rounded-lg bg-[#F0F0F1] p-0.5 text-xs">
              {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setChartGranularity(g)}
                  className={`rounded-md px-2.5 py-1 capitalize cursor-pointer ${
                    chartGranularity === g ? 'bg-[#011E39] font-semibold text-[#FEFEFE] shadow-2xs' : 'text-[#64748B]'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="h-60 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={computed.chartSeries}>
                <defs>
                  <linearGradient id="verifiedFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FCA622" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#FCA622" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="reported"
                  name="Reported"
                  stroke="#94A3B8"
                  strokeDasharray="4 4"
                  fill="transparent"
                />
                <Area
                  type="monotone"
                  dataKey="verified"
                  name="Verified"
                  stroke="#011E39"
                  strokeWidth={2.5}
                  fill="url(#verifiedFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Program-Wise Comparison</CardTitle>
              <CardDescription>Verified registrations vs target per program</CardDescription>
            </div>
            <BarChart3 className="h-4 w-4 text-[#E9982F]" />
          </CardHeader>
          <CardContent className="h-60 sm:h-72">
            {computed.programComparison.length === 0 ? (
              <EmptyState
                title="No programs yet"
                description="Create your first program to compare registration performance."
                action={
                  <Button size="sm" variant="accent" onClick={() => navigate('/programs?action=create')}>
                    + Create Event
                  </Button>
                }
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={computed.programComparison}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="verified" name="Verified" fill="#011E39" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="target" name="Target" fill="#FBCC74" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Team Performance + Individual Leaderboard */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <div>
              <CardTitle>Team Performance</CardTitle>
              <CardDescription>Verified registrations vs team targets</CardDescription>
            </div>
            <Button size="xs" variant="outline" onClick={() => navigate('/teams')}>
              View Teams
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {computed.teamPerformance.length === 0 ? (
              <EmptyState
                title="No teams created"
                description="Organize marketing members into teams to track group targets."
              />
            ) : (
              computed.teamPerformance.map((tp) => (
                <div
                  key={tp.team.id}
                  onClick={() => navigate(`/teams/${tp.team.id}`)}
                  className="rounded-xl border border-slate-100 p-3.5 hover:border-[#E9982F]/50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div>
                      <p className="text-sm font-semibold text-[#172033]">{tp.team.name}</p>
                      <p className="text-xs text-[#64748B]">{tp.memberCount} members</p>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-bold text-[#172033]">
                        {tp.completed} / {tp.target}
                      </span>
                      <p className="text-[11px] text-[#64748B]">{tp.percentage}% achieved</p>
                    </div>
                  </div>
                  <ProgressBar value={tp.cappedPercentage} tone={tp.tone} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <div>
              <CardTitle>Individual Performance Rankings</CardTitle>
              <CardDescription>Top contributors in selected date range</CardDescription>
            </div>
            <Button size="xs" variant="outline" onClick={() => navigate('/analytics')}>
              Full Analytics
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {computed.memberRankings.length === 0 ? (
              <EmptyState
                title="No marketing members yet"
                description="Invite marketing members to track individual rankings."
              />
            ) : (
              computed.memberRankings.slice(0, 6).map((item, idx) => (
                <div key={item.member.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3.5 py-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-[#172033]">
                      {idx + 1}
                    </span>
                    <Avatar name={item.member.full_name} avatarPath={item.member.avatar_url} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#172033]">{item.member.full_name}</p>
                      <p className="text-[11px] text-[#64748B]">
                        {item.completed} verified • Target {item.target}
                      </p>
                    </div>
                  </div>
                  <Badge tone={item.tone === 'primary' ? 'primary' : item.tone === 'success' ? 'success' : item.tone === 'warning' ? 'warning' : 'danger'}>
                    {item.percentage}%
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Management Overview: Pending Approvals, Upcoming Deadlines, Recent Events & Activities */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Pending Report Approvals</CardTitle>
            <Badge tone="warning">{computed.pendingReports.length}</Badge>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {computed.pendingReports.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-[#16A36A] py-4">
                <CheckCircle2 className="h-4 w-4" /> All daily reports reviewed!
              </div>
            ) : (
              computed.pendingReports.slice(0, 5).map((r) => {
                const m = data.profiles.find((p) => p.id === r.member_id);
                const ev = data.events.find((e) => e.id === r.event_id);
                return (
                  <div
                    key={r.id}
                    onClick={() => navigate('/daily-reports')}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#172033]">
                        {m?.full_name || 'Member'}
                      </p>
                      <p className="truncate text-[11px] text-[#64748B]">
                        {ev?.name || 'Program'} • {formatDateIST(r.report_date)}
                      </p>
                    </div>
                    <Badge tone={getStatusBadgeTone(r.status)}>{r.new_registrations} regs</Badge>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Upcoming Deadlines</CardTitle>
            <CalendarClock className="h-4 w-4 text-[#64748B]" />
          </CardHeader>
          <CardContent className="space-y-2.5">
            {computed.smartAlerts.upcomingDeadlines.length === 0 ? (
              <p className="text-xs text-[#64748B] py-4">No registration deadlines in the next 7 days.</p>
            ) : (
              computed.smartAlerts.upcomingDeadlines.slice(0, 5).map((ev) => {
                const days = getDaysRemaining(ev.registration_deadline);
                return (
                  <div
                    key={ev.id}
                    onClick={() => navigate(`/programs/${ev.id}`)}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#172033]">{ev.name}</p>
                      <p className="text-[11px] text-[#64748B]">
                        Deadline: {formatDateIST(ev.registration_deadline)}
                      </p>
                    </div>
                    <Badge tone={days !== null && days <= 2 ? 'danger' : 'warning'}>
                      {days === 0 ? 'Today' : `${days}d left`}
                    </Badge>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recently Created Events</CardTitle>
            <Button size="xs" variant="ghost" onClick={() => navigate('/programs')}>
              All
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.events.length === 0 ? (
              <p className="text-xs text-[#64748B] py-4">No events created yet.</p>
            ) : (
              data.events.slice(0, 5).map((ev) => (
                <div
                  key={ev.id}
                  onClick={() => navigate(`/programs/${ev.id}`)}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 hover:bg-slate-50 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#172033]">{ev.name}</p>
                    <p className="text-[11px] text-[#64748B]">
                      {ev.category} • Target {ev.total_target}
                    </p>
                  </div>
                  <Badge tone={getStatusBadgeTone(ev.status)}>{ev.status}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recently Added Members & Latest Team Activities */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recently Added Members</CardTitle>
            <Button size="xs" variant="ghost" onClick={() => navigate('/members')}>
              Manage
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {computed.members.length === 0 ? (
              <p className="text-xs text-[#64748B] py-4">No marketing members added yet.</p>
            ) : (
              [...computed.members]
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .slice(0, 5)
                .map((m) => (
                  <div
                    key={m.id}
                    onClick={() => navigate('/members')}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-3 hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={m.full_name} avatarPath={m.avatar_url} size="xs" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#172033]">
                          {m.full_name}{' '}
                          {m.employee_id && (
                            <span className="font-mono text-[10px] text-[#925400]">({m.employee_id})</span>
                          )}
                        </p>
                        <p className="truncate text-[11px] text-[#64748B]">
                          {m.department || 'Marketing'} • Joined {formatDateIST(m.joining_date)}
                        </p>
                      </div>
                    </div>
                    <Badge tone={getStatusBadgeTone(m.status)} dot>
                      {m.status}
                    </Badge>
                  </div>
                ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Latest Team Activities</CardTitle>
            <Button size="xs" variant="ghost" onClick={() => navigate('/daily-reports')}>
              All Reports
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.dailyReports.length === 0 && data.studentsContacted.length === 0 ? (
              <p className="text-xs text-[#64748B] py-4">No recent daily activities recorded yet.</p>
            ) : (
              data.dailyReports.slice(0, 5).map((r) => {
                const m = data.profiles.find((p) => p.id === r.member_id);
                const ev = data.events.find((e) => e.id === r.event_id);
                return (
                  <div
                    key={r.id}
                    onClick={() => navigate('/daily-reports')}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#172033]">
                        {m?.full_name || 'Member'} — {ev?.name || 'Program'}
                      </p>
                      <p className="truncate text-[11px] text-[#64748B]">
                        {formatDateIST(r.report_date)} • {r.calls_made} calls • {r.new_registrations} regs
                      </p>
                    </div>
                    <Badge tone={getStatusBadgeTone(r.status)}>{r.status.replace('_', ' ')}</Badge>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
