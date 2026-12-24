import type { fetchWorkspaceBundle } from '@/services/worksphere';
import type { NotificationType, PlatformSettings, Profile } from '@/types/database';
import { getDaysRemaining, getTodayIST } from '@/utils/ist';
import {
  getMemberEffectiveTarget,
  getMemberReportedRegistrations,
  getMemberVerifiedRegistrations,
} from '@/utils/metrics';
import { calculateTargetMetrics, extractThresholds } from '@/utils/targets';

export type WorkspaceBundleData = Awaited<ReturnType<typeof fetchWorkspaceBundle>>;

export interface EmployeeWorkStatus {
  member: Profile;
  todayReportSubmitted: boolean;
  todayReportStatus: string | null;
  targetCount: number;
  approvedRegs: number;
  pendingApprovalRegs: number;
  remainingTarget: number;
  targetPercentage: number;
  openTasks: number;
  overdueTasks: number;
  pendingCalls: number;
  dueCallbacks: number;
  upcomingDeadlines: number;
  needsAttention: boolean;
  priorityIssues: string[];
  recommendedType: NotificationType;
  recommendedTitle: string;
  recommendedMessage: string;
  recommendedLink: string;
}

export function computeEmployeeWorkStatuses(
  workspace: WorkspaceBundleData,
  settings: PlatformSettings | null
): EmployeeWorkStatus[] {
  const today = getTodayIST();
  const thresholds = extractThresholds(settings);

  const activeMembers = workspace.profiles.filter(
    (p) => p.role === 'member' && p.status === 'active'
  );

  return activeMembers.map((member) => {
    const teamIds = new Set(
      workspace.teamMembers.filter((tm) => tm.member_id === member.id).map((tm) => tm.team_id)
    );

    const todayReports = workspace.dailyReports.filter(
      (r) => r.member_id === member.id && r.report_date === today
    );
    const activeReport = todayReports.find((r) => r.status !== 'draft');
    const todayReportSubmitted = Boolean(activeReport);
    const todayReportStatus = activeReport?.status || (todayReports[0]?.status ?? null);

    const targetCount = getMemberEffectiveTarget(member.id, workspace.targets);
    const approvedRegs = getMemberVerifiedRegistrations(
      member.id,
      workspace.registrations,
      workspace.registrationCounts
    );
    const reportedRegs = getMemberReportedRegistrations(
      member.id,
      workspace.registrations,
      workspace.registrationCounts
    );
    const pendingApprovalRegs = Math.max(0, reportedRegs - approvedRegs);
    const targetMetrics = calculateTargetMetrics(approvedRegs, targetCount, thresholds);

    const myTaskAssigns = workspace.taskAssignments.filter(
      (ta) => ta.member_id === member.id || (ta.team_id && teamIds.has(ta.team_id))
    );
    const assignByTask = new Map(myTaskAssigns.map((ta) => [ta.task_id, ta]));
    const myTasks = workspace.tasks.filter((t) => assignByTask.has(t.id));
    const openTaskList = myTasks.filter((t) => {
      const st = assignByTask.get(t.id)?.member_status || t.status;
      return st !== 'completed';
    });
    const overdueTaskList = openTaskList.filter(
      (t) => t.deadline && t.deadline.slice(0, 10) < today
    );

    const assignedLeads = workspace.studentLeads.filter((l) => l.assigned_to === member.id);
    const pendingCalls = assignedLeads.filter((l) => l.call_status === 'not_called').length;
    const dueCallbacks = assignedLeads.filter(
      (l) =>
        l.next_follow_up_date &&
        l.next_follow_up_date <= today &&
        l.call_status !== 'registered' &&
        l.call_status !== 'not_interested'
    ).length;

    const assignedEventIds = new Set(
      workspace.eventAssignments
        .filter((ea) => ea.member_id === member.id || (ea.team_id && teamIds.has(ea.team_id)))
        .map((ea) => ea.event_id)
    );
    const upcomingDeadlines = workspace.events.filter((ev) => {
      if (!assignedEventIds.has(ev.id) || ev.status === 'archived') return false;
      const d = getDaysRemaining(ev.registration_deadline);
      return d !== null && d >= 0 && d <= 3;
    }).length;

    const priorityIssues: string[] = [];
    if (!todayReportSubmitted) {
      priorityIssues.push(`Daily report pending (${today})`);
    } else if (todayReportStatus === 'revision_required' || todayReportStatus === 'rejected') {
      priorityIssues.push(`Report needs revision`);
    }
    if (overdueTaskList.length > 0) {
      priorityIssues.push(`${overdueTaskList.length} overdue task(s)`);
    } else if (openTaskList.length > 0) {
      priorityIssues.push(`${openTaskList.length} open task(s)`);
    }
    if (dueCallbacks > 0) {
      priorityIssues.push(`${dueCallbacks} follow-up callback(s) due`);
    }
    if (pendingCalls > 0) {
      priorityIssues.push(`${pendingCalls} student call(s) pending`);
    }
    if (targetCount > 0 && targetMetrics.remaining > 0) {
      priorityIssues.push(
        `Target: ${approvedRegs}/${targetCount} approved (${targetMetrics.remaining} left)`
      );
    }
    if (upcomingDeadlines > 0) {
      priorityIssues.push(`${upcomingDeadlines} program deadline(s) within 3 days`);
    }

    let recommendedType: NotificationType = 'daily_reminder';
    let recommendedTitle = 'Work Status & Daily Reminder';
    let recommendedLink = '/daily-reports?action=submit';

    if (overdueTaskList.length > 0) {
      recommendedType = 'task_overdue';
      recommendedTitle = `Reminder: ${overdueTaskList.length} Overdue Task(s) & Work Status`;
      recommendedLink = '/tasks';
    } else if (!todayReportSubmitted) {
      recommendedType = 'daily_reminder';
      recommendedTitle = 'Daily Work Status & Report Reminder';
      recommendedLink = '/daily-reports?action=submit';
    } else if (dueCallbacks > 0 || pendingCalls > 0) {
      recommendedType = 'daily_reminder';
      recommendedTitle = 'Calling Traction & Work Status Reminder';
      recommendedLink = '/student-data';
    } else if (upcomingDeadlines > 0) {
      recommendedType = 'deadline_approaching';
      recommendedTitle = 'Program Deadline & Target Status Update';
      recommendedLink = '/programs';
    } else if (targetCount > 0) {
      recommendedType = 'target_updated';
      recommendedTitle = 'Registration Target Status Update';
      recommendedLink = '/';
    }

    const summaryParts: string[] = [];
    if (targetCount > 0) {
      summaryParts.push(
        `Target: ${approvedRegs}/${targetCount} approved (${targetMetrics.remaining} left${
          pendingApprovalRegs > 0 ? `, ${pendingApprovalRegs} awaiting approval` : ''
        })`
      );
    }
    if (pendingCalls > 0 || dueCallbacks > 0) {
      summaryParts.push(
        `Calls: ${pendingCalls} pending${dueCallbacks > 0 ? `, ${dueCallbacks} callbacks due` : ''}`
      );
    }
    if (openTaskList.length > 0) {
      summaryParts.push(
        `Tasks: ${openTaskList.length} open${overdueTaskList.length > 0 ? ` (${overdueTaskList.length} overdue)` : ''}`
      );
    }
    summaryParts.push(
      todayReportSubmitted ? `Daily Report: Submitted (${todayReportStatus})` : `Daily Report: Pending for ${today}`
    );

    const recommendedMessage = `Hi ${member.full_name.split(' ')[0]}, here is your live WorkSphere status — ${summaryParts.join(' • ')}.`;

    const needsAttention =
      !todayReportSubmitted ||
      todayReportStatus === 'revision_required' ||
      todayReportStatus === 'rejected' ||
      overdueTaskList.length > 0 ||
      dueCallbacks > 0 ||
      pendingCalls > 0 ||
      (targetCount > 0 && targetMetrics.remaining > 0);

    return {
      member,
      todayReportSubmitted,
      todayReportStatus,
      targetCount,
      approvedRegs,
      pendingApprovalRegs,
      remainingTarget: targetMetrics.remaining,
      targetPercentage: targetMetrics.percentage,
      openTasks: openTaskList.length,
      overdueTasks: overdueTaskList.length,
      pendingCalls,
      dueCallbacks,
      upcomingDeadlines,
      needsAttention,
      priorityIssues,
      recommendedType,
      recommendedTitle,
      recommendedMessage,
      recommendedLink,
    };
  });
}

export function buildFreeWhatsAppReminderUrl(phone: string, message: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  const waPhone = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
}

export function buildFreeMailtoReminderUrl(email: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
