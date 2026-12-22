import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { FOOTER_ATTRIBUTION, ROLE_LABELS } from '@/constants/app';
import type { fetchWorkspaceBundle } from '@/services/worksphere';
import type { PlatformSettings, Profile } from '@/types/database';
import { formatDateIST, formatDateTimeIST, getISTParts, getTodayIST } from '@/utils/ist';
import { getMemberEffectiveTarget, getMemberReportedRegistrations, getMemberVerifiedRegistrations } from '@/utils/metrics';
import { calculateTargetMetrics, extractThresholds } from '@/utils/targets';

type WorkspaceBundle = Awaited<ReturnType<typeof fetchWorkspaceBundle>>;

interface DailyPdfParams {
  data: WorkspaceBundle;
  profile: Profile;
  settings: PlatformSettings | null;
}

const NAVY: [number, number, number] = [1, 30, 57];
const ABYSS: [number, number, number] = [1, 11, 28];
const AMBER: [number, number, number] = [252, 166, 34];
const LIGHT_BG: [number, number, number] = [244, 245, 247];
const MUTED: [number, number, number] = [100, 116, 139];

function toISTDate(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return '';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return '';
  return getISTParts(d).isoDate;
}

function addSectionHeading(doc: jsPDF, title: string, y: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  let nextY = y;
  if (nextY > pageHeight - 36) {
    doc.addPage();
    nextY = 18;
  }
  doc.setFillColor(...AMBER);
  doc.rect(14, nextY - 3.5, 2.5, 5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...ABYSS);
  doc.text(title, 19, nextY);
  return nextY + 4;
}

function getFinalY(doc: jsPDF, fallback: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return typeof last?.finalY === 'number' ? last.finalY + 9 : fallback + 12;
}

export function downloadTodaysReportPDF({ data, profile, settings }: DailyPdfParams): string {
  const today = getTodayIST();
  const isManagement = profile.role === 'admin' || profile.role === 'program_lead';
  const thresholds = extractThresholds(settings);

  const profileMap = new Map(data.profiles.map((p) => [p.id, p]));
  const eventMap = new Map(data.events.map((e) => [e.id, e]));

  const myTeamIds = new Set(
    data.teamMembers.filter((tm) => tm.member_id === profile.id).map((tm) => tm.team_id)
  );

  // Filter today's records scoped by role
  const todaysReports = data.dailyReports.filter(
    (r) => r.report_date === today && (isManagement || r.member_id === profile.id)
  );

  const todaysContacts = data.studentsContacted.filter(
    (s) =>
      (s.contacted_date === today || toISTDate(s.last_contacted_at) === today) &&
      (isManagement || s.member_id === profile.id)
  );

  const todaysRegistrations = data.registrations.filter(
    (r) => r.registration_date === today && (isManagement || r.member_id === profile.id)
  );

  const todaysCounts = data.registrationCounts.filter(
    (c) => c.report_date === today && (isManagement || c.member_id === profile.id)
  );

  const myTaskAssignMap = new Map(
    data.taskAssignments
      .filter((ta) => ta.member_id === profile.id || (ta.team_id && myTeamIds.has(ta.team_id)))
      .map((ta) => [ta.task_id, ta])
  );

  const todaysTasks = data.tasks.filter((t) => {
    const assigns = data.taskAssignments.filter((ta) => ta.task_id === t.id);
    const completedToday = assigns.some((a) => toISTDate(a.completed_at) === today);
    const relevantDate =
      t.deadline === today ||
      completedToday ||
      toISTDate(t.updated_at) === today ||
      toISTDate(t.created_at) === today;
    if (!relevantDate) return false;
    return isManagement || myTaskAssignMap.has(t.id);
  });

  // Aggregate KPI totals for today
  const totalCalls = todaysReports.reduce((s, r) => s + r.calls_made, 0);
  const reportContacted = todaysReports.reduce((s, r) => s + r.students_contacted, 0);
  const totalContacted = Math.max(reportContacted, todaysContacts.length);
  const totalFollowUps = todaysReports.reduce((s, r) => s + r.followups_completed, 0);
  const submittedReportsCount = todaysReports.filter((r) => r.status !== 'draft').length;

  const verifiedIndToday = todaysRegistrations.filter((r) => r.status === 'verified').length;
  const verifiedBulkToday = todaysCounts
    .filter((c) => c.approval_status === 'approved')
    .reduce((s, c) => s + c.verified_count, 0);
  const totalVerifiedToday = verifiedIndToday + verifiedBulkToday;

  const reportedIndToday = todaysRegistrations.filter(
    (r) => r.status !== 'rejected' && r.status !== 'cancelled'
  ).length;
  const reportedBulkToday = todaysCounts
    .filter((c) => c.approval_status !== 'rejected')
    .reduce((s, c) => s + c.reported_count, 0);
  const reportLoggedRegs = todaysReports.reduce((s, r) => s + r.new_registrations, 0);
  const totalReportedToday = Math.max(reportedIndToday + reportedBulkToday, reportLoggedRegs);

  const completedTasksToday = todaysTasks.filter((t) => {
    if (isManagement) {
      return (
        t.status === 'completed' ||
        data.taskAssignments.some((a) => a.task_id === t.id && toISTDate(a.completed_at) === today)
      );
    }
    const assign = myTaskAssignMap.get(t.id);
    return (assign?.member_status || t.status) === 'completed';
  }).length;

  const dailyTargetTotal = isManagement
    ? data.targets
        .filter((t) => t.scope === 'daily')
        .reduce((s, t) => s + t.target_count, 0)
    : data.targets
        .filter((t) => t.member_id === profile.id && t.scope === 'daily')
        .reduce((s, t) => s + t.target_count, 0);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Brand Header Banner
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(...AMBER);
  doc.rect(0, 34, pageWidth, 1.8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(254, 254, 254);
  doc.text("WorkSphere — Today's Full Activity Report", 14, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(253, 222, 129);
  doc.text(FOOTER_ATTRIBUTION, 14, 20.5);

  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  doc.text(
    `Date: ${formatDateIST(today)} (IST)   |   Scope: ${isManagement ? 'Organization Summary' : 'Individual Activity'}`,
    14,
    27.5
  );

  doc.setFontSize(8);
  doc.text(
    `Prepared by: ${profile.full_name} (${ROLE_LABELS[profile.role]}${profile.employee_id ? ` • ${profile.employee_id}` : ''})`,
    pageWidth - 14,
    20.5,
    { align: 'right' }
  );
  doc.text(`Generated: ${formatDateTimeIST(new Date())}`, pageWidth - 14, 27.5, { align: 'right' });

  // KPI Grid (8 compact summary cards)
  let y = 43;
  const kpis = [
    { label: 'Calls Made', value: String(totalCalls) },
    { label: 'Students Contacted', value: String(totalContacted) },
    { label: 'Follow-Ups Done', value: String(totalFollowUps) },
    { label: 'Reports Submitted', value: String(submittedReportsCount) },
    { label: 'Reported Regs', value: String(totalReportedToday) },
    { label: 'Verified Regs', value: String(totalVerifiedToday) },
    { label: 'Tasks Done / Active', value: `${completedTasksToday} / ${todaysTasks.length}` },
    {
      label: 'Daily Target',
      value: dailyTargetTotal > 0 ? `${totalVerifiedToday} / ${dailyTargetTotal}` : `${totalVerifiedToday} reg`,
    },
  ];

  const cardW = (pageWidth - 28 - 9) / 4;
  const cardH = 16;
  kpis.forEach((kpi, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const x = 14 + col * (cardW + 3);
    const cy = y + row * (cardH + 3);

    doc.setFillColor(...LIGHT_BG);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cy, cardW, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(kpi.label, x + 3, cy + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...ABYSS);
    doc.text(kpi.value, x + 3, cy + 12.5);
  });

  y += cardH * 2 + 12;

  // Section 1: Member Breakdown (Management) or Personal Target Overview (Member)
  if (isManagement) {
    const members = data.profiles.filter((p) => p.role === 'member');
    y = addSectionHeading(doc, "1. Member-Wise Today's Breakdown", y);
    if (members.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(...MUTED);
      doc.text('No marketing members in the organization yet.', 14, y + 3);
      y += 10;
    } else {
      autoTable(doc, {
        startY: y,
        theme: 'striped',
        headStyles: { fillColor: NAVY, textColor: [254, 254, 254], fontSize: 8 },
        bodyStyles: { fontSize: 7.5, textColor: ABYSS },
        alternateRowStyles: { fillColor: LIGHT_BG },
        margin: { left: 14, right: 14 },
        head: [['Emp ID', 'Member', 'Calls', 'Contacted', 'Follow-Ups', 'Reported', 'Verified', 'Report Status']],
        body: members.map((m) => {
          const mReps = todaysReports.filter((r) => r.member_id === m.id);
          const mContacts = todaysContacts.filter((c) => c.member_id === m.id).length;
          const mCalls = mReps.reduce((s, r) => s + r.calls_made, 0);
          const mContactSum = Math.max(
            mReps.reduce((s, r) => s + r.students_contacted, 0),
            mContacts
          );
          const mFollow = mReps.reduce((s, r) => s + r.followups_completed, 0);
          const mRep = getMemberReportedRegistrations(
            m.id,
            data.registrations,
            data.registrationCounts,
            undefined,
            today,
            today
          );
          const mVer = getMemberVerifiedRegistrations(
            m.id,
            data.registrations,
            data.registrationCounts,
            undefined,
            today,
            today
          );
          const repStatus = mReps.length ? mReps.map((r) => r.status.replace('_', ' ')).join(', ') : 'Not submitted';
          return [
            m.employee_id || '—',
            m.full_name,
            String(mCalls),
            String(mContactSum),
            String(mFollow),
            String(mRep),
            String(mVer),
            repStatus,
          ];
        }),
      });
      y = getFinalY(doc, y);
    }
  } else {
    const overallTarget = getMemberEffectiveTarget(profile.id, data.targets);
    const overallVerified = getMemberVerifiedRegistrations(
      profile.id,
      data.registrations,
      data.registrationCounts
    );
    const overallMetrics = calculateTargetMetrics(overallVerified, overallTarget, thresholds);

    y = addSectionHeading(doc, '1. My Target & Performance Snapshot', y);
    autoTable(doc, {
      startY: y,
      theme: 'striped',
      headStyles: { fillColor: NAVY, textColor: [254, 254, 254], fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: ABYSS },
      margin: { left: 14, right: 14 },
      head: [['Metric', 'Today', 'Overall Progress', 'Status']],
      body: [
        [
          'Verified Registrations',
          String(totalVerifiedToday),
          `${overallMetrics.completed} / ${overallMetrics.target} (${overallMetrics.percentage}%)`,
          overallMetrics.statusLabel,
        ],
        ['Calls / Contacted / Follow-Ups', `${totalCalls} / ${totalContacted} / ${totalFollowUps}`, '—', 'Logged Today'],
      ],
    });
    y = getFinalY(doc, y);
  }

  // Section 2: Daily Work Reports Today
  y = addSectionHeading(doc, `2. Daily Work Reports (${todaysReports.length})`, y);
  if (todaysReports.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text('No daily work reports submitted for today yet.', 14, y + 3);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      theme: 'striped',
      headStyles: { fillColor: NAVY, textColor: [254, 254, 254], fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: ABYSS },
      alternateRowStyles: { fillColor: LIGHT_BG },
      margin: { left: 14, right: 14 },
      head: [['Member', 'Program', 'Metrics (C/S/F/R)', 'Status', 'Work Summary & Next Plan']],
      body: todaysReports.map((r) => {
        const mName = profileMap.get(r.member_id)?.full_name || 'Member';
        const pName = eventMap.get(r.event_id)?.name || 'Program';
        const summaryParts = [
          r.work_description,
          r.challenges_faced ? `Challenges: ${r.challenges_faced}` : '',
          r.next_day_plan ? `Next Plan: ${r.next_day_plan}` : '',
        ].filter(Boolean);
        return [
          mName,
          pName,
          `${r.calls_made}/${r.students_contacted}/${r.followups_completed}/${r.new_registrations}`,
          r.status.replace('_', ' '),
          summaryParts.join(' | ') || '—',
        ];
      }),
    });
    y = getFinalY(doc, y);
  }

  // Section 3: Students Contacted Today
  y = addSectionHeading(doc, `3. Students Contacted Today (${todaysContacts.length})`, y);
  if (todaysContacts.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text('No student outreach contacts logged today.', 14, y + 3);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      theme: 'striped',
      headStyles: { fillColor: NAVY, textColor: [254, 254, 254], fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: ABYSS },
      alternateRowStyles: { fillColor: LIGHT_BG },
      margin: { left: 14, right: 14 },
      head: [['Student', 'Phone', 'College', 'Program', 'Owner', 'Status', 'Notes']],
      body: todaysContacts.map((s) => [
        s.student_name,
        s.phone_number,
        s.college || '—',
        eventMap.get(s.event_id)?.name || 'Program',
        profileMap.get(s.member_id)?.full_name || 'Member',
        `${s.follow_up_status.replace(/_/g, ' ')} (${s.contact_attempts})`,
        s.notes || '—',
      ]),
    });
    y = getFinalY(doc, y);
  }

  // Section 4: Registrations Logged Today (Individual + Bulk)
  const combinedRegRows: string[][] = [
    ...todaysRegistrations.map((r) => [
      'Individual',
      r.student_name,
      r.college || r.student_email,
      eventMap.get(r.event_id)?.name || 'Program',
      profileMap.get(r.member_id)?.full_name || 'Member',
      r.registration_source,
      r.status,
    ]),
    ...todaysCounts.map((c) => [
      'Bulk Count',
      `${c.reported_count} reported / ${c.verified_count} verified`,
      c.notes || 'Daily bulk entry',
      eventMap.get(c.event_id)?.name || 'Program',
      profileMap.get(c.member_id)?.full_name || 'Member',
      'Bulk Log',
      c.approval_status,
    ]),
  ];

  y = addSectionHeading(doc, `4. Registrations Logged Today (${combinedRegRows.length})`, y);
  if (combinedRegRows.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text('No student registrations or bulk counts logged today.', 14, y + 3);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      theme: 'striped',
      headStyles: { fillColor: NAVY, textColor: [254, 254, 254], fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: ABYSS },
      alternateRowStyles: { fillColor: LIGHT_BG },
      margin: { left: 14, right: 14 },
      head: [['Type', 'Student / Count', 'College / Details', 'Program', 'Member', 'Source', 'Status']],
      body: combinedRegRows,
    });
    y = getFinalY(doc, y);
  }

  // Section 5: Tasks Due / Completed / Updated Today
  y = addSectionHeading(doc, `5. Tasks Activity Today (${todaysTasks.length})`, y);
  if (todaysTasks.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text('No tasks due, created, or completed today.', 14, y + 3);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      theme: 'striped',
      headStyles: { fillColor: NAVY, textColor: [254, 254, 254], fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: ABYSS },
      alternateRowStyles: { fillColor: LIGHT_BG },
      margin: { left: 14, right: 14 },
      head: [['Task Title', 'Program', 'Priority', 'Status', 'Deadline']],
      body: todaysTasks.map((t) => {
        const assign = !isManagement ? myTaskAssignMap.get(t.id) : undefined;
        const st = assign?.member_status || t.status;
        return [
          t.title,
          t.event_id ? eventMap.get(t.event_id)?.name || 'Program' : 'General',
          t.priority,
          st.replace('_', ' '),
          formatDateIST(t.deadline),
        ];
      }),
    });
    y = getFinalY(doc, y);
  }

  // Section 6: Student Data Bank Calls Logged Today
  const todaysLeadCalls = (data.studentLeads || []).filter(
    (l) =>
      toISTDate(l.last_called_at) === today &&
      (isManagement || l.assigned_to === profile.id || l.last_called_by === profile.id)
  );
  y = addSectionHeading(doc, `6. Student Data Bank Calls Today (${todaysLeadCalls.length})`, y);
  if (todaysLeadCalls.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text('No Student Data Bank calls logged today.', 14, y + 3);
  } else {
    autoTable(doc, {
      startY: y,
      theme: 'striped',
      headStyles: { fillColor: NAVY, textColor: [254, 254, 254], fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: ABYSS },
      alternateRowStyles: { fillColor: LIGHT_BG },
      margin: { left: 14, right: 14 },
      head: [['Student', 'College', 'Contact', 'Called By', 'Calls / WA', 'Status']],
      body: todaysLeadCalls.map((l) => [
        l.student_name,
        l.college_name,
        l.contact_number,
        l.last_called_by ? profileMap.get(l.last_called_by)?.full_name || 'Member' : '—',
        `${l.call_count} / ${l.whatsapp_count}`,
        l.call_status.replace(/_/g, ' '),
      ]),
    });
  }

  // Page Footers
  const pageCount = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, pageHeight - 13, pageWidth - 14, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(`${FOOTER_ATTRIBUTION}  •  ${formatDateIST(today)} (IST)`, 14, pageHeight - 8);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
  }

  const slug = (profile.employee_id || profile.full_name.split(' ')[0] || 'member')
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-');
  const filename = isManagement
    ? `worksphere-todays-report-${today}.pdf`
    : `worksphere-todays-report-${slug}-${today}.pdf`;

  doc.save(filename);
  return filename;
}
