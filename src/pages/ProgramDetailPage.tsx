import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, Copy, ExternalLink, Target, UsersRound } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { formatDateIST, getDaysRemaining } from '@/utils/ist';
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
import { Button } from '@/components/ui/Button';
import { Badge, getStatusBadgeTone } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { DashboardSkeleton } from '@/components/ui/LoadingState';
import { EmptyState } from '@/components/ui/EmptyState';

export function ProgramDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { settings, isManagement } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();
  const thresholds = extractThresholds(settings);

  const event = useMemo(() => data?.events.find((e) => e.id === id), [data, id]);

  const analytics = useMemo(() => {
    if (!data || !event) return null;

    const stats = getEventRegistrationStats(event.id, data.registrations, data.registrationCounts);
    const metrics = calculateTargetMetrics(stats.verified, event.total_target, thresholds);
    const daysLeft = getDaysRemaining(event.registration_deadline);

    const eventRegs = data.registrations.filter((r) => r.event_id === event.id);
    const eventCounts = data.registrationCounts.filter((c) => c.event_id === event.id);
    const dailyTrend = buildRegistrationTimeSeries(eventRegs, eventCounts, 14);

    const assignedTeamIds = new Set(
      data.eventAssignments.filter((ea) => ea.event_id === event.id && ea.team_id).map((ea) => ea.team_id!)
    );
    const assignedMemberIds = new Set(
      data.eventAssignments
        .filter((ea) => ea.event_id === event.id && ea.member_id)
        .map((ea) => ea.member_id!)
    );

    const teamContributions = data.teams
      .filter((t) => assignedTeamIds.has(t.id))
      .map((t) => {
        const mIds = data.teamMembers.filter((tm) => tm.team_id === t.id).map((tm) => tm.member_id);
        const verified = mIds.reduce(
          (s, mid) =>
            s + getMemberVerifiedRegistrations(mid, data.registrations, data.registrationCounts, event.id),
          0
        );
        const target = getTeamEffectiveTarget(t.id, data.targets, event.id);
        return { team: t, ...calculateTargetMetrics(verified, target, thresholds) };
      });

    // Include team members + directly assigned members
    const allMemberIds = new Set(assignedMemberIds);
    for (const tid of assignedTeamIds) {
      for (const tm of data.teamMembers) {
        if (tm.team_id === tid) allMemberIds.add(tm.member_id);
      }
    }

    const memberContributions = data.profiles
      .filter((p) => allMemberIds.has(p.id))
      .map((m) => {
        const verified = getMemberVerifiedRegistrations(
          m.id,
          data.registrations,
          data.registrationCounts,
          event.id
        );
        const target = getMemberEffectiveTarget(m.id, data.targets, event.id);
        return { member: m, ...calculateTargetMetrics(verified, target, thresholds) };
      })
      .sort((a, b) => b.completed - a.completed);

    const eventTasks = data.tasks.filter((t) => t.event_id === event.id);
    const recentReports = data.dailyReports
      .filter((r) => r.event_id === event.id)
      .slice(0, 6);

    return {
      stats,
      metrics,
      daysLeft,
      dailyTrend,
      teamContributions,
      memberContributions,
      eventTasks,
      recentReports,
    };
  }, [data, event, thresholds]);

  if (isLoading) return <DashboardSkeleton cards={4} />;
  if (!event || !analytics || !data) {
    return (
      <EmptyState
        title="Program not found"
        description="This program may have been deleted or you do not have access to it."
        action={<Button onClick={() => navigate('/programs')}>Back to Programs</Button>}
      />
    );
  }

  const handleDuplicate = async () => {
    const { data: newId, error } = await supabase.rpc('duplicate_event', {
      p_source_event_id: event.id,
      p_new_name: `${event.name} (Copy)`,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Event duplicated successfully');
    invalidate();
    if (newId) navigate(`/programs/${newId}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => navigate('/programs')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <h1 className="text-xl font-bold text-[#172033]">{event.name}</h1>
              <Badge tone={getStatusBadgeTone(event.status)} dot>
                {event.status}
              </Badge>
            </div>
            <p className="text-xs text-[#64748B]">
              {event.category} • {event.mode} • Event Date: {formatDateIST(event.event_date)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {event.registration_url && (
            <a
              href={event.registration_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#172033] hover:bg-slate-50"
            >
              Registration Page <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          {isManagement && (
            <Button size="sm" variant="outline" leftIcon={<Copy className="h-3.5 w-3.5" />} onClick={handleDuplicate}>
              Duplicate Event
            </Button>
          )}
        </div>
      </div>

      {/* Key KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label="Total Program Target"
          value={event.total_target}
          sublabel={`Status: ${analytics.metrics.statusLabel}`}
          icon={<Target className="h-5 w-5" />}
          tone="primary"
        />
        <StatCard
          label="Verified Registrations"
          value={analytics.stats.verified}
          sublabel={`${analytics.stats.reported} reported overall`}
          icon={<UsersRound className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="Remaining Target"
          value={analytics.metrics.remaining}
          sublabel={`${analytics.metrics.percentage}% achieved`}
          icon={<Target className="h-5 w-5" />}
          tone="warning"
        />
        <StatCard
          label="Deadline Countdown"
          value={
            analytics.daysLeft === null
              ? 'Not Set'
              : analytics.daysLeft >= 0
              ? `${analytics.daysLeft} Days`
              : 'Ended'
          }
          sublabel={`Deadline: ${formatDateIST(event.registration_deadline)}`}
          icon={<CalendarClock className="h-5 w-5" />}
          tone={analytics.daysLeft !== null && analytics.daysLeft <= 3 ? 'danger' : 'neutral'}
        />
      </div>

      {/* Daily Trend Chart */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Daily Registration Trend (Last 14 Days)</CardTitle>
            <CardDescription>Verified vs reported registrations for this program</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="h-56 sm:h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={analytics.dailyTrend}>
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

      {/* Team & Member Contributions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Team-Wise Contribution</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {analytics.teamContributions.length === 0 ? (
              <p className="text-xs text-[#64748B]">No teams assigned to this program yet.</p>
            ) : (
              analytics.teamContributions.map((tc) => (
                <div key={tc.team.id} className="space-y-1.5 rounded-xl border border-slate-100 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#172033]">{tc.team.name}</span>
                    <span>
                      <strong>{tc.completed}</strong> {tc.target > 0 ? `/ ${tc.target}` : 'verified'}
                    </span>
                  </div>
                  {tc.target > 0 && <ProgressBar value={tc.cappedPercentage} tone={tc.tone} height="sm" />}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Member-Wise Contribution</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {analytics.memberContributions.length === 0 ? (
              <p className="text-xs text-[#64748B]">No members assigned yet.</p>
            ) : (
              analytics.memberContributions.map((mc) => (
                <div key={mc.member.id} className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs">
                  <span className="font-medium text-[#172033]">{mc.member.full_name}</span>
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <span className="font-semibold">{mc.completed} verified</span>
                    {mc.target > 0 && <Badge tone="primary">{mc.percentage}%</Badge>}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Tasks & Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Assigned Tasks ({analytics.eventTasks.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {analytics.eventTasks.length === 0 ? (
              <p className="text-xs text-[#64748B]">No tasks linked to this program.</p>
            ) : (
              analytics.eventTasks.map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2.5 text-xs">
                  <span className="font-medium text-[#172033]">{t.title}</span>
                  <Badge tone={getStatusBadgeTone(t.status)}>{t.status.replace('_', ' ')}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Daily Activity</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {analytics.recentReports.length === 0 ? (
              <p className="text-xs text-[#64748B]">No daily reports submitted for this program yet.</p>
            ) : (
              analytics.recentReports.map((r) => {
                const m = data.profiles.find((p) => p.id === r.member_id);
                return (
                  <div key={r.id} className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-[#172033]">{m?.full_name || 'Member'}</p>
                      <p className="text-[#64748B]">{formatDateIST(r.report_date)} • {r.new_registrations} regs</p>
                    </div>
                    <Badge tone={getStatusBadgeTone(r.status)}>{r.status}</Badge>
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
