import type {
  DailyReport,
  EventAssignment,
  PlatformSettings,
  Profile,
  Registration,
  RegistrationCount,
  Target,
  Task,
  TaskAssignment,
  Team,
  TeamMember,
  WorkEvent,
} from '@/types/database';
import { addDaysIST, getDaysRemaining, getTodayIST } from '@/utils/ist';
import { calculateTargetMetrics, extractThresholds } from '@/utils/targets';

export interface WorkspaceData {
  profiles: Profile[];
  teams: Team[];
  teamMembers: TeamMember[];
  events: WorkEvent[];
  eventAssignments: EventAssignment[];
  tasks: Task[];
  taskAssignments: TaskAssignment[];
  dailyReports: DailyReport[];
  registrations: Registration[];
  registrationCounts: RegistrationCount[];
  targets: Target[];
}

export function getMemberVerifiedRegistrations(
  memberId: string,
  registrations: Registration[],
  counts: RegistrationCount[],
  eventId?: string,
  dateStart?: string,
  dateEnd?: string
): number {
  const ind = registrations.filter(
    (r) =>
      r.member_id === memberId &&
      r.status === 'verified' &&
      (!eventId || r.event_id === eventId) &&
      (!dateStart || r.registration_date >= dateStart) &&
      (!dateEnd || r.registration_date <= dateEnd)
  ).length;

  const bulk = counts
    .filter(
      (c) =>
        c.member_id === memberId &&
        c.approval_status === 'approved' &&
        (!eventId || c.event_id === eventId) &&
        (!dateStart || c.report_date >= dateStart) &&
        (!dateEnd || c.report_date <= dateEnd)
    )
    .reduce((sum, c) => sum + c.verified_count, 0);

  return ind + bulk;
}

export function getMemberReportedRegistrations(
  memberId: string,
  registrations: Registration[],
  counts: RegistrationCount[],
  eventId?: string,
  dateStart?: string,
  dateEnd?: string
): number {
  const ind = registrations.filter(
    (r) =>
      r.member_id === memberId &&
      r.status !== 'rejected' &&
      r.status !== 'cancelled' &&
      (!eventId || r.event_id === eventId) &&
      (!dateStart || r.registration_date >= dateStart) &&
      (!dateEnd || r.registration_date <= dateEnd)
  ).length;

  const bulk = counts
    .filter(
      (c) =>
        c.member_id === memberId &&
        c.approval_status !== 'rejected' &&
        (!eventId || c.event_id === eventId) &&
        (!dateStart || c.report_date >= dateStart) &&
        (!dateEnd || c.report_date <= dateEnd)
    )
    .reduce((sum, c) => sum + c.reported_count, 0);

  return ind + bulk;
}

export function getEventRegistrationStats(
  eventId: string,
  registrations: Registration[],
  counts: RegistrationCount[],
  dateStart?: string,
  dateEnd?: string
) {
  const verifiedIndividual = registrations.filter(
    (r) =>
      r.event_id === eventId &&
      r.status === 'verified' &&
      (!dateStart || r.registration_date >= dateStart) &&
      (!dateEnd || r.registration_date <= dateEnd)
  ).length;

  const reportedIndividual = registrations.filter(
    (r) =>
      r.event_id === eventId &&
      r.status !== 'rejected' &&
      r.status !== 'cancelled' &&
      (!dateStart || r.registration_date >= dateStart) &&
      (!dateEnd || r.registration_date <= dateEnd)
  ).length;

  const verifiedBulk = counts
    .filter(
      (c) =>
        c.event_id === eventId &&
        c.approval_status === 'approved' &&
        (!dateStart || c.report_date >= dateStart) &&
        (!dateEnd || c.report_date <= dateEnd)
    )
    .reduce((sum, c) => sum + c.verified_count, 0);

  const reportedBulk = counts
    .filter(
      (c) =>
        c.event_id === eventId &&
        c.approval_status !== 'rejected' &&
        (!dateStart || c.report_date >= dateStart) &&
        (!dateEnd || c.report_date <= dateEnd)
    )
    .reduce((sum, c) => sum + c.reported_count, 0);

  return {
    verified: verifiedIndividual + verifiedBulk,
    reported: reportedIndividual + reportedBulk,
  };
}

export function getMemberEffectiveTarget(
  memberId: string,
  targets: Target[],
  eventId?: string
): number {
  const matching = targets.filter(
    (t) =>
      t.member_id === memberId &&
      (t.scope === 'member' || t.scope === 'weekly' || t.scope === 'daily') &&
      (!eventId || t.event_id === eventId)
  );
  // Prefer explicit member-scope targets; fallback to sum of all member targets
  const memberScoped = matching.filter((t) => t.scope === 'member');
  const pool = memberScoped.length > 0 ? memberScoped : matching;
  return pool.reduce((sum, t) => sum + t.target_count, 0);
}

export function getTeamEffectiveTarget(
  teamId: string,
  targets: Target[],
  eventId?: string
): number {
  return targets
    .filter((t) => t.team_id === teamId && t.scope === 'team' && (!eventId || t.event_id === eventId))
    .reduce((sum, t) => sum + t.target_count, 0);
}

export function buildRegistrationTimeSeries(
  registrations: Registration[],
  counts: RegistrationCount[],
  days = 14
) {
  const today = getTodayIST();
  const points: Array<{ date: string; label: string; verified: number; reported: number }> = [];

  for (let i = days - 1; i >= 0; i--) {
    const iso = addDaysIST(today, -i);
    const verifiedInd = registrations.filter(
      (r) => r.registration_date === iso && r.status === 'verified'
    ).length;
    const reportedInd = registrations.filter(
      (r) => r.registration_date === iso && r.status !== 'rejected' && r.status !== 'cancelled'
    ).length;
    const verifiedBulk = counts
      .filter((c) => c.report_date === iso && c.approval_status === 'approved')
      .reduce((s, c) => s + c.verified_count, 0);
    const reportedBulk = counts
      .filter((c) => c.report_date === iso && c.approval_status !== 'rejected')
      .reduce((s, c) => s + c.reported_count, 0);

    const [, mm, dd] = iso.split('-');
    points.push({
      date: iso,
      label: `${dd}/${mm}`,
      verified: verifiedInd + verifiedBulk,
      reported: reportedInd + reportedBulk,
    });
  }
  return points;
}

export function computeSmartAlerts(data: WorkspaceData, settings?: PlatformSettings | null) {
  const today = getTodayIST();
  const thresholds = extractThresholds(settings);

  const activeMembers = data.profiles.filter((p) => p.role === 'member' && p.status === 'active');

  const submittedTodayIds = new Set(
    data.dailyReports
      .filter((r) => r.report_date === today && r.status !== 'draft')
      .map((r) => r.member_id)
  );
  const missingReports = activeMembers.filter((m) => !submittedTodayIds.has(m.id));

  const unapprovedReports = data.dailyReports.filter(
    (r) => r.status === 'submitted' || r.status === 'under_review'
  );

  const overdueTasks = data.tasks.filter(
    (t) => t.status !== 'completed' && t.deadline && t.deadline < today
  );

  const upcomingDeadlines = data.events.filter((e) => {
    if (e.status === 'completed' || e.status === 'cancelled' || e.status === 'archived') return false;
    const rem = getDaysRemaining(e.registration_deadline);
    return rem !== null && rem >= 0 && rem <= 7;
  });

  const membersBelowTarget = activeMembers
    .map((m) => {
      const target = getMemberEffectiveTarget(m.id, data.targets);
      const completed = getMemberVerifiedRegistrations(m.id, data.registrations, data.registrationCounts);
      const metrics = calculateTargetMetrics(completed, target, thresholds);
      return { member: m, ...metrics };
    })
    .filter((item) => item.target > 0 && item.percentage < thresholds.inProgress);

  const programsBehind = data.events
    .filter((e) => e.status === 'active' || e.status === 'upcoming')
    .map((e) => {
      const stats = getEventRegistrationStats(e.id, data.registrations, data.registrationCounts);
      const metrics = calculateTargetMetrics(stats.verified, e.total_target, thresholds);
      return { event: e, ...metrics };
    })
    .filter((p) => p.target > 0 && p.percentage < thresholds.inProgress);

  return {
    missingReports,
    unapprovedReports,
    overdueTasks,
    upcomingDeadlines,
    membersBelowTarget,
    programsBehind,
  };
}
