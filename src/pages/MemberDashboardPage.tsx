import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Clock,
  Download,
  Flame,
  PhoneCall,
  Plus,
  Target,
  Upload,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { formatDateIST, getDaysRemaining, getPersonalizedGreeting, getTodayIST } from '@/utils/ist';
import { downloadTodaysReportPDF } from '@/utils/dailyPdfReport';
import {
  getMemberEffectiveTarget,
  getMemberReportedRegistrations,
  getMemberVerifiedRegistrations,
} from '@/utils/metrics';
import { calculateTargetMetrics, extractThresholds } from '@/utils/targets';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { StatCard } from '@/components/ui/StatCard';
import { Button } from '@/components/ui/Button';
import { Badge, getStatusBadgeTone } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { DashboardSkeleton } from '@/components/ui/LoadingState';
import { EmptyState } from '@/components/ui/EmptyState';

export function MemberDashboardPage() {
  const { profile, settings } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();
  const navigate = useNavigate();

  const today = getTodayIST();
  const thresholds = extractThresholds(settings);
  const greeting = getPersonalizedGreeting(profile?.full_name || 'Member', 'member');

  const computed = useMemo(() => {
    if (!data || !profile) return null;

    const myTeamIds = new Set(
      data.teamMembers.filter((tm) => tm.member_id === profile.id).map((tm) => tm.team_id)
    );

    const assignedEventIds = new Set(
      data.eventAssignments
        .filter((ea) => ea.member_id === profile.id || (ea.team_id && myTeamIds.has(ea.team_id)))
        .map((ea) => ea.event_id)
    );
    const myEvents = data.events.filter((e) => assignedEventIds.has(e.id) && e.status !== 'archived');

    const myTaskAssignments = data.taskAssignments.filter(
      (ta) => ta.member_id === profile.id || (ta.team_id && myTeamIds.has(ta.team_id))
    );
    const taskAssignmentByTask = new Map(myTaskAssignments.map((ta) => [ta.task_id, ta]));
    const myTasks = data.tasks.filter((t) => taskAssignmentByTask.has(t.id));
    const todaysTasks = myTasks.filter((t) => {
      const assign = taskAssignmentByTask.get(t.id);
      return (assign?.member_status || t.status) !== 'completed';
    });

    // Daily Target & Today's Registrations
    const dailyTarget = data.targets
      .filter((t) => t.member_id === profile.id && t.scope === 'daily')
      .reduce((s, t) => s + t.target_count, 0);

    const todayVerified = getMemberVerifiedRegistrations(
      profile.id,
      data.registrations,
      data.registrationCounts,
      undefined,
      today,
      today
    );

    const overallTarget = getMemberEffectiveTarget(profile.id, data.targets);
    const overallVerified = getMemberVerifiedRegistrations(
      profile.id,
      data.registrations,
      data.registrationCounts
    );
    const overallReported = getMemberReportedRegistrations(
      profile.id,
      data.registrations,
      data.registrationCounts
    );
    const overallPending = Math.max(0, overallReported - overallVerified);
    const overallMetrics = calculateTargetMetrics(overallVerified, overallTarget, thresholds);

    const individualTargets = data.targets
      .filter((t) => t.member_id === profile.id)
      .map((t) => {
        const verified = getMemberVerifiedRegistrations(
          profile.id,
          data.registrations,
          data.registrationCounts,
          t.event_id || undefined,
          t.period_start || undefined,
          t.period_end || undefined
        );
        const reported = getMemberReportedRegistrations(
          profile.id,
          data.registrations,
          data.registrationCounts,
          t.event_id || undefined,
          t.period_start || undefined,
          t.period_end || undefined
        );
        const evName = t.event_id ? data.events.find((e) => e.id === t.event_id)?.name : null;
        return {
          target: t,
          label: evName ? `${evName} (${t.scope})` : `Overall (${t.scope})`,
          metrics: calculateTargetMetrics(verified, t.target_count, thresholds),
          pending: Math.max(0, reported - verified),
        };
      });

    const myReports = data.dailyReports.filter((r) => r.member_id === profile.id);
    const todayReports = myReports.filter((r) => r.report_date === today && r.status !== 'draft');
    const pendingReports = myReports.filter(
      (r) => r.status === 'draft' || r.status === 'revision_required' || r.status === 'rejected'
    );

    const upcomingDeadlines = myEvents
      .filter((e) => {
        const d = getDaysRemaining(e.registration_deadline);
        return d !== null && d >= 0 && d <= 10;
      })
      .sort((a, b) => (a.registration_deadline || '').localeCompare(b.registration_deadline || ''));

    return {
      myEvents,
      todaysTasks,
      taskAssignmentByTask,
      dailyTarget,
      todayVerified,
      overallMetrics,
      overallPending,
      individualTargets,
      todayReportDone: todayReports.length > 0,
      pendingReports,
      myReports: myReports.slice(0, 5),
      upcomingDeadlines,
    };
  }, [data, profile, today, thresholds]);

  if (isLoading || !computed || !data || !profile) {
    return <DashboardSkeleton cards={4} />;
  }

  const handleDownloadTodaysPdf = () => {
    const filename = downloadTodaysReportPDF({ data, profile, settings });
    toast.success(`Downloaded ${filename}`);
  };

  const quickToggleTask = async (_taskId: string, assignmentId: string, currentStatus: string) => {
    const next = currentStatus === 'completed' ? 'in_progress' : 'completed';
    const { error } = await supabase
      .from('task_assignments')
      .update({
        member_status: next,
        completed_at: next === 'completed' ? new Date().toISOString() : null,
      })
      .eq('id', assignmentId);

    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(next === 'completed' ? 'Task marked completed!' : 'Task reopened');
    invalidate();
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Member Greeting & Primary CTA */}
      <div className="relative overflow-hidden rounded-2xl border border-[#182A3A] bg-gradient-to-br from-[#010B1C] via-[#011E39] to-[#182A3A] p-4 sm:p-6 text-[#FEFEFE] shadow-md">
        <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#FCA622]/15 blur-2xl" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FCA622]/30 bg-[#FCA622]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#FDDE81]">
              {computed.todayReportDone ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#16A36A]" /> Today&apos;s report submitted
                </>
              ) : (
                <>Daily report pending for {formatDateIST(today)}</>
              )}
            </span>
            <h1 className="mt-2.5 text-xl sm:text-2xl font-bold tracking-tight">{greeting.headline}</h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-300">{greeting.subline}</p>
          </div>

          <div className="flex flex-col sm:items-end gap-2">
            <Button
              size="lg"
              variant="accent"
              className="w-full sm:w-auto"
              leftIcon={<ClipboardCheck className="h-5 w-5" />}
              onClick={() => navigate('/daily-reports?action=submit')}
            >
              SUBMIT TODAY&apos;S WORK
            </Button>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
              <Button
                size="sm"
                variant="ghost"
                className="bg-white/8 text-[#FEFEFE] hover:bg-white/15 hover:text-[#FDDE81] justify-center"
                leftIcon={<PhoneCall className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#FCA622]" />}
                onClick={() => navigate('/students-contacted?action=add')}
              >
                <span className="truncate">Log Contact</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="bg-white/8 text-[#FEFEFE] hover:bg-white/15 hover:text-[#FDDE81] justify-center"
                leftIcon={<Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#FCA622]" />}
                onClick={() => navigate('/registrations?action=add')}
              >
                <span className="truncate">Log Reg</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="col-span-2 bg-white/10 text-[#FDDE81] hover:bg-white/15 justify-center"
                leftIcon={<Download className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#FCA622]" />}
                onClick={handleDownloadTodaysPdf}
              >
                <span className="truncate">Download Today&apos;s Report (PDF)</span>
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Spotlight: Individual Registration Target & Status */}
      <Card className="border-2 border-[#FCA622]/70 bg-gradient-to-br from-white via-[#FFFDF7] to-[#FCA622]/10 shadow-md">
        <CardHeader className="pb-2">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#011E39] to-[#182A3A] text-[#FCA622] shadow-sm">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base sm:text-lg text-[#011E39]">
                  My Registration Target & Status
                </CardTitle>
                <Badge
                  tone={
                    computed.overallMetrics.target === 0
                      ? 'default'
                      : computed.overallMetrics.tone === 'primary'
                      ? 'primary'
                      : computed.overallMetrics.tone === 'success'
                      ? 'success'
                      : computed.overallMetrics.tone === 'warning'
                      ? 'warning'
                      : 'danger'
                  }
                  dot
                >
                  {computed.overallMetrics.target === 0
                    ? 'Awaiting Target Assignment'
                    : computed.overallMetrics.statusLabel}
                </Badge>
              </div>
              <CardDescription className="mt-0.5 text-xs sm:text-sm">
                {computed.overallMetrics.target > 0 ? (
                  <>
                    <strong className="text-[#011E39]">{computed.overallMetrics.remaining}</strong> registration
                    {computed.overallMetrics.remaining === 1 ? '' : 's'} remaining • Admin approval of your uploaded
                    registrations automatically decreases your remaining count.
                  </>
                ) : (
                  'Your Admin has not assigned an individual registration target yet. Once assigned, your live status appears here.'
                )}
              </CardDescription>
            </div>
          </div>
          {computed.overallMetrics.target > 0 && (
            <div className="text-left sm:text-right shrink-0">
              <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#011E39]">
                {computed.overallMetrics.remaining}
                <span className="ml-1 text-xs font-semibold uppercase tracking-wider text-[#64748B]">left</span>
              </p>
              <p className="text-[11px] font-semibold text-[#E9982F]">
                {computed.overallMetrics.percentage}% achieved
              </p>
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          <ProgressBar value={computed.overallMetrics.cappedPercentage} tone={computed.overallMetrics.tone} />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="rounded-xl border border-slate-200/80 bg-white/90 p-3">
              <p className="text-[11px] font-medium text-[#64748B]">Assigned Target</p>
              <p className="mt-0.5 text-xl font-bold text-[#011E39]">{computed.overallMetrics.target}</p>
            </div>
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3">
              <p className="text-[11px] font-medium text-emerald-700">Admin Approved</p>
              <p className="mt-0.5 text-xl font-bold text-[#16A36A]">{computed.overallMetrics.completed}</p>
            </div>
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-3">
              <p className="flex items-center gap-1 text-[11px] font-medium text-amber-800">
                <Clock className="h-3 w-3" /> Pending Approval
              </p>
              <p className="mt-0.5 text-xl font-bold text-[#E9982F]">{computed.overallPending}</p>
            </div>
            <div className="rounded-xl border border-[#FCA622]/40 bg-[#FCA622]/12 p-3">
              <p className="text-[11px] font-medium text-[#011E39]">Remaining to Hit</p>
              <p className="mt-0.5 text-xl font-bold text-[#011E39]">{computed.overallMetrics.remaining}</p>
            </div>
          </div>

          {computed.individualTargets.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                Active Target Breakdown
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {computed.individualTargets.map((item) => (
                  <div
                    key={item.target.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#172033]">{item.label}</p>
                      <p className="text-[11px] text-[#64748B]">
                        Approved {item.metrics.completed}/{item.metrics.target}
                        {item.pending > 0 ? ` • ${item.pending} pending` : ''}
                      </p>
                    </div>
                    <Badge tone={item.metrics.remaining === 0 ? 'success' : 'warning'}>
                      {item.metrics.remaining} left
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              size="sm"
              variant="accent"
              leftIcon={<Upload className="h-3.5 w-3.5" />}
              onClick={() => navigate('/registrations?action=upload')}
            >
              Upload Registration Sheet
            </Button>
            <Button
              size="sm"
              variant="primary"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => navigate('/registrations?action=add')}
            >
              Add Student Record
            </Button>
            <Button
              size="sm"
              variant="outline"
              leftIcon={<Target className="h-3.5 w-3.5" />}
              onClick={() => navigate('/targets')}
            >
              My Targets
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 4 Key Member Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label="Today's Registration Target"
          value={computed.dailyTarget || '—'}
          sublabel={`${computed.todayVerified} verified today`}
          icon={<Target className="h-5 w-5" />}
          tone="primary"
        />
        <StatCard
          label="Today's Completed"
          value={computed.todayVerified}
          sublabel="Verified student registrations"
          icon={<UserPlus className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="Overall Target Progress"
          value={`${computed.overallMetrics.percentage}%`}
          sublabel={`${computed.overallMetrics.completed} / ${computed.overallMetrics.target} verified`}
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone={computed.overallMetrics.tone === 'danger' ? 'warning' : computed.overallMetrics.tone}
        />
        <StatCard
          label="Assigned Programs"
          value={computed.myEvents.length}
          sublabel={`${computed.todaysTasks.length} open tasks`}
          icon={<CalendarRange className="h-5 w-5" />}
          tone="neutral"
          onClick={() => navigate('/programs')}
        />
      </div>

      {/* Today's Tasks + Assigned Programs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Today&apos;s Tasks</CardTitle>
              <CardDescription>Update progress directly from your dashboard</CardDescription>
            </div>
            <Button size="xs" variant="outline" onClick={() => navigate('/tasks')}>
              View All Tasks
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {computed.todaysTasks.length === 0 ? (
              <EmptyState
                icon={<CheckSquare className="h-5 w-5" />}
                title="All caught up!"
                description="You have no pending tasks right now."
              />
            ) : (
              computed.todaysTasks.slice(0, 6).map((task) => {
                const assign = computed.taskAssignmentByTask.get(task.id);
                const status = assign?.member_status || task.status;
                return (
                  <div
                    key={task.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-[#172033]">{task.title}</p>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        Priority: <span className="capitalize font-medium">{task.priority}</span> • Due:{' '}
                        {formatDateIST(task.deadline)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={getStatusBadgeTone(status)}>{status.replace('_', ' ')}</Badge>
                      {assign && (
                        <Button
                          size="xs"
                          variant={status === 'completed' ? 'outline' : 'success'}
                          onClick={() => quickToggleTask(task.id, assign.id, status)}
                        >
                          {status === 'completed' ? 'Reopen' : 'Mark Done'}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Assigned Programs & Deadlines</CardTitle>
              <CardDescription>Active programs you are promoting</CardDescription>
            </div>
            <CalendarClock className="h-4 w-4 text-[#64748B]" />
          </CardHeader>
          <CardContent className="space-y-3">
            {computed.myEvents.length === 0 ? (
              <EmptyState
                title="No programs assigned"
                description="Programs assigned to you or your team will appear here."
              />
            ) : (
              computed.myEvents.slice(0, 5).map((ev) => {
                const days = getDaysRemaining(ev.registration_deadline);
                return (
                  <div
                    key={ev.id}
                    onClick={() => navigate(`/programs/${ev.id}`)}
                    className="rounded-xl border border-slate-100 p-3.5 hover:border-[#E9982F]/50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-[#172033]">{ev.name}</p>
                      <Badge tone={getStatusBadgeTone(ev.status)}>{ev.status}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-[#64748B]">
                      {ev.category} • {ev.mode} •{' '}
                      {days !== null ? (days >= 0 ? `${days}d left` : 'Deadline passed') : 'No deadline'}
                    </p>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity / Reports */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Recent Daily Reports</CardTitle>
            <CardDescription>Track approval status and management feedback</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" variant="outline" leftIcon={<Download className="h-3.5 w-3.5" />} onClick={handleDownloadTodaysPdf}>
              Today&apos;s PDF
            </Button>
            <Button size="xs" variant="outline" onClick={() => navigate('/daily-reports')}>
              Open Daily Work Report
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {computed.myReports.length === 0 ? (
            <EmptyState
              title="No daily reports yet"
              description="Submit your first daily report in under 60 seconds."
              action={
                <Button size="sm" onClick={() => navigate('/daily-reports?action=submit')}>
                  SUBMIT TODAY&apos;S WORK
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {computed.myReports.map((rep) => (
                <div key={rep.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-[#172033]">
                      {formatDateIST(rep.report_date)} — {rep.new_registrations} registrations, {rep.calls_made} calls
                    </p>
                    <p className="text-xs text-[#64748B] line-clamp-1">{rep.work_description || 'Saved draft'}</p>
                  </div>
                  <Badge tone={getStatusBadgeTone(rep.status)}>{rep.status.replace('_', ' ')}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
