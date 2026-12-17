import { useMemo, useState } from 'react';
import { Award, BarChart3, CheckCircle2, ClipboardCheck, TrendingUp } from 'lucide-react';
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
import { getDateRangeForPreset, type DatePreset } from '@/utils/ist';
import {
  buildRegistrationTimeSeries,
  getEventRegistrationStats,
  getMemberEffectiveTarget,
  getMemberVerifiedRegistrations,
  getTeamEffectiveTarget,
} from '@/utils/metrics';
import { calculateTargetMetrics, extractThresholds } from '@/utils/targets';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { StatCard } from '@/components/ui/StatCard';
import { Badge } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { DashboardSkeleton } from '@/components/ui/LoadingState';

export function AnalyticsPage() {
  const { profile, settings, isManagement } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();

  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');

  const dateRange = useMemo(() => getDateRangeForPreset(preset), [preset]);
  const thresholds = extractThresholds(settings);

  const canSeeTeamPerf = Boolean(
    isManagement || settings?.allow_members_view_team_perf || profile?.can_view_team_performance
  );

  const analytics = useMemo(() => {
    if (!data || !profile) return null;

    const focusMemberId = isManagement ? selectedMemberId || data.profiles.find((p) => p.role === 'member')?.id || profile.id : profile.id;
    const focusMember = data.profiles.find((p) => p.id === focusMemberId) || profile;

    const memberVerified = getMemberVerifiedRegistrations(
      focusMember.id,
      data.registrations,
      data.registrationCounts,
      undefined,
      dateRange.start,
      dateRange.end
    );
    const memberTarget = getMemberEffectiveTarget(focusMember.id, data.targets);
    const memberMetrics = calculateTargetMetrics(memberVerified, memberTarget, thresholds);

    const memberReports = data.dailyReports.filter(
      (r) =>
        r.member_id === focusMember.id &&
        r.report_date >= dateRange.start &&
        r.report_date <= dateRange.end &&
        r.status !== 'draft'
    );
    const approvedReports = memberReports.filter((r) => r.status === 'approved').length;

    const memberTaskAssigns = data.taskAssignments.filter((ta) => ta.member_id === focusMember.id);
    const completedTasks = memberTaskAssigns.filter((ta) => ta.member_status === 'completed').length;
    const taskCompletionRate = memberTaskAssigns.length
      ? Math.round((completedTasks / memberTaskAssigns.length) * 100)
      : 0;

    const totalDays = Math.max(
      1,
      Math.round(
        (new Date(dateRange.end).getTime() - new Date(dateRange.start).getTime()) / 86400000
      ) + 1
    );
    const dailyAverage = (memberVerified / totalDays).toFixed(1);

    const memberSeries = buildRegistrationTimeSeries(
      data.registrations.filter((r) => r.member_id === focusMember.id),
      data.registrationCounts.filter((c) => c.member_id === focusMember.id),
      14
    );

    const teamRows = data.teams.map((t) => {
      const mIds = data.teamMembers.filter((tm) => tm.team_id === t.id).map((tm) => tm.member_id);
      const verified = mIds.reduce(
        (s, mid) =>
          s +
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
      return {
        name: t.name,
        verified,
        avgPerMember: mIds.length ? Number((verified / mIds.length).toFixed(1)) : 0,
        ...calculateTargetMetrics(verified, target, thresholds),
      };
    });

    const programRows = data.events.map((ev) => {
      const stats = getEventRegistrationStats(
        ev.id,
        data.registrations,
        data.registrationCounts,
        dateRange.start,
        dateRange.end
      );
      return {
        name: ev.name,
        verified: stats.verified,
        reported: stats.reported,
        ...calculateTargetMetrics(stats.verified, ev.total_target, thresholds),
      };
    });

    return {
      focusMember,
      memberMetrics,
      memberReportsCount: memberReports.length,
      approvedReports,
      taskCompletionRate,
      dailyAverage,
      memberSeries,
      teamRows,
      programRows,
    };
  }, [data, profile, isManagement, selectedMemberId, dateRange, thresholds]);

  if (isLoading || !analytics || !data) return <DashboardSkeleton cards={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">
            {isManagement ? 'Performance Analytics' : 'My Performance Analytics'}
          </h1>
          <p className="text-xs text-[#64748B]">
            Real-time registration velocity, task completion, and target achievement rates.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
          {isManagement && (
            <select
              value={analytics.focusMember.id}
              onChange={(e) => setSelectedMemberId(e.target.value)}
              className="w-full sm:w-auto h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#172033]"
            >
              {data.profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  Member: {p.full_name}
                </option>
              ))}
            </select>
          )}
          <div className="grid grid-cols-3 sm:flex rounded-xl bg-white border border-slate-200 p-1 text-xs w-full sm:w-auto">
            {(
              [
                ['today', 'Today'],
                ['this_week', 'This Week'],
                ['this_month', 'This Month'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPreset(k)}
                className={`rounded-lg px-3 py-1 font-medium cursor-pointer ${
                  preset === k ? 'bg-[#011E39] text-[#FEFEFE]' : 'text-[#64748B]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Individual KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label={`${analytics.focusMember.full_name.split(' ')[0]}'s Verified Regs`}
          value={analytics.memberMetrics.completed}
          sublabel={`Target: ${analytics.memberMetrics.target} (${analytics.memberMetrics.percentage}%)`}
          icon={<Award className="h-5 w-5" />}
          tone="primary"
        />
        <StatCard
          label="Daily Average"
          value={analytics.dailyAverage}
          sublabel="Verified registrations / day"
          icon={<TrendingUp className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="Task Completion"
          value={`${analytics.taskCompletionRate}%`}
          sublabel="Assigned tasks completed"
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="primary"
        />
        <StatCard
          label="Daily Reports Submitted"
          value={analytics.memberReportsCount}
          sublabel={`${analytics.approvedReports} approved in period`}
          icon={<ClipboardCheck className="h-5 w-5" />}
          tone="neutral"
        />
      </div>

      {/* Individual Trend */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Individual 14-Day Registration Trend</CardTitle>
            <CardDescription>{analytics.focusMember.full_name}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={analytics.memberSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
              <Tooltip />
              <Area type="monotone" dataKey="reported" name="Reported" stroke="#94A3B8" fill="transparent" strokeDasharray="4 4" />
              <Area type="monotone" dataKey="verified" name="Verified" stroke="#011E39" fill="#FCA622" fillOpacity={0.22} />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {canSeeTeamPerf && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Team Analytics Comparison</CardTitle>
              <BarChart3 className="h-4 w-4 text-[#64748B]" />
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.teamRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="verified" name="Verified" fill="#011E39" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="target" name="Target" fill="#FBCC74" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Program Target Achievement</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {analytics.programRows.slice(0, 6).map((pr) => (
                <div key={pr.name} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-[#172033]">{pr.name}</span>
                    <Badge tone="primary">{pr.percentage}%</Badge>
                  </div>
                  <ProgressBar value={pr.cappedPercentage} tone={pr.tone} height="sm" />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
