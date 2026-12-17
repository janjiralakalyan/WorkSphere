import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { getDateRangeForPreset, getTodayIST, type DatePreset } from '@/utils/ist';
import {
  getEventRegistrationStats,
  getMemberEffectiveTarget,
  getMemberReportedRegistrations,
  getMemberVerifiedRegistrations,
  getTeamEffectiveTarget,
} from '@/utils/metrics';
import { calculateTargetMetrics, extractThresholds } from '@/utils/targets';
import { exportToCSV, exportToExcel } from '@/utils/export';
import { downloadTodaysReportPDF } from '@/utils/dailyPdfReport';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/Input';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { TableSkeleton } from '@/components/ui/LoadingState';

type ReportType =
  | 'daily_activity'
  | 'weekly_performance'
  | 'monthly_performance'
  | 'individual_member'
  | 'team_performance'
  | 'program_performance'
  | 'registrations'
  | 'students_contacted'
  | 'task_completion';

export function ReportsCenterPage() {
  const { profile, settings } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();

  const [reportType, setReportType] = useState<ReportType>('daily_activity');
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [customStart, setCustomStart] = useState(getTodayIST());
  const [customEnd, setCustomEnd] = useState(getTodayIST());
  const [eventFilter, setEventFilter] = useState('all');

  const thresholds = extractThresholds(settings);
  const range = useMemo(
    () => getDateRangeForPreset(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const reportRows = useMemo((): Array<Record<string, unknown>> => {
    if (!data) return [];

    if (reportType === 'daily_activity') {
      return data.dailyReports
        .filter(
          (r) =>
            r.report_date >= range.start &&
            r.report_date <= range.end &&
            (eventFilter === 'all' || r.event_id === eventFilter)
        )
        .map((r) => ({
          Date: r.report_date,
          Member: data.profiles.find((p) => p.id === r.member_id)?.full_name || 'Member',
          Program: data.events.find((e) => e.id === r.event_id)?.name || 'Program',
          CallsMade: r.calls_made,
          StudentsContacted: r.students_contacted,
          Followups: r.followups_completed,
          NewRegistrations: r.new_registrations,
          Status: r.status,
        }));
    }

    if (
      reportType === 'weekly_performance' ||
      reportType === 'monthly_performance' ||
      reportType === 'individual_member'
    ) {
      const effRange =
        reportType === 'weekly_performance'
          ? getDateRangeForPreset('this_week')
          : reportType === 'monthly_performance'
          ? getDateRangeForPreset('this_month')
          : range;

      return data.profiles
        .filter((p) => p.role === 'member')
        .map((m) => {
          const verified = getMemberVerifiedRegistrations(
            m.id,
            data.registrations,
            data.registrationCounts,
            eventFilter === 'all' ? undefined : eventFilter,
            effRange.start,
            effRange.end
          );
          const reported = getMemberReportedRegistrations(
            m.id,
            data.registrations,
            data.registrationCounts,
            eventFilter === 'all' ? undefined : eventFilter,
            effRange.start,
            effRange.end
          );
          const target = getMemberEffectiveTarget(
            m.id,
            data.targets,
            eventFilter === 'all' ? undefined : eventFilter
          );
          const metrics = calculateTargetMetrics(verified, target, thresholds);
          return {
            EmployeeID: m.employee_id || '—',
            Member: m.full_name,
            Email: m.email,
            VerifiedRegistrations: verified,
            ReportedRegistrations: reported,
            Target: target,
            AchievementPercent: `${metrics.percentage}%`,
            Status: metrics.statusLabel,
          };
        });
    }

    if (reportType === 'team_performance') {
      return data.teams.map((t) => {
        const mIds = data.teamMembers.filter((tm) => tm.team_id === t.id).map((tm) => tm.member_id);
        const verified = mIds.reduce(
          (s, mid) =>
            s +
            getMemberVerifiedRegistrations(
              mid,
              data.registrations,
              data.registrationCounts,
              eventFilter === 'all' ? undefined : eventFilter,
              range.start,
              range.end
            ),
          0
        );
        const target = getTeamEffectiveTarget(
          t.id,
          data.targets,
          eventFilter === 'all' ? undefined : eventFilter
        );
        const metrics = calculateTargetMetrics(verified, target, thresholds);
        return {
          Team: t.name,
          Leader: data.profiles.find((p) => p.id === t.leader_id)?.full_name || 'Unassigned',
          MembersCount: mIds.length,
          VerifiedRegistrations: verified,
          TeamTarget: target,
          AchievementPercent: `${metrics.percentage}%`,
          Status: metrics.statusLabel,
        };
      });
    }

    if (reportType === 'program_performance') {
      return data.events
        .filter((e) => eventFilter === 'all' || e.id === eventFilter)
        .map((ev) => {
          const st = getEventRegistrationStats(
            ev.id,
            data.registrations,
            data.registrationCounts,
            range.start,
            range.end
          );
          const metrics = calculateTargetMetrics(st.verified, ev.total_target, thresholds);
          return {
            Program: ev.name,
            Category: ev.category,
            Mode: ev.mode,
            Status: ev.status,
            VerifiedRegistrations: st.verified,
            ReportedRegistrations: st.reported,
            Target: ev.total_target,
            Remaining: metrics.remaining,
            AchievementPercent: `${metrics.percentage}%`,
          };
        });
    }

    if (reportType === 'registrations') {
      return data.registrations
        .filter(
          (r) =>
            r.registration_date >= range.start &&
            r.registration_date <= range.end &&
            (eventFilter === 'all' || r.event_id === eventFilter)
        )
        .map((r) => ({
          Date: r.registration_date,
          StudentName: r.student_name,
          StudentEmail: r.student_email,
          Phone: r.phone_number || '—',
          College: r.college || '—',
          Program: data.events.find((e) => e.id === r.event_id)?.name || 'Program',
          Source: r.registration_source,
          Member: data.profiles.find((p) => p.id === r.member_id)?.full_name || 'Member',
          Status: r.status,
        }));
    }

    if (reportType === 'students_contacted') {
      return data.studentsContacted
        .filter(
          (s) =>
            s.contacted_date >= range.start &&
            s.contacted_date <= range.end &&
            (eventFilter === 'all' || s.event_id === eventFilter)
        )
        .map((s) => ({
          ContactedDate: s.contacted_date,
          StudentName: s.student_name,
          Phone: s.phone_number,
          College: s.college || '—',
          Email: s.student_email || '—',
          Program: data.events.find((e) => e.id === s.event_id)?.name || 'Program',
          Member: data.profiles.find((p) => p.id === s.member_id)?.full_name || 'Member',
          Status: s.follow_up_status.replace('_', ' '),
          Attempts: s.contact_attempts,
        }));
    }

    // task_completion
    return data.tasks
      .filter((t) => eventFilter === 'all' || t.event_id === eventFilter)
      .map((t) => ({
        Task: t.title,
        Program: data.events.find((e) => e.id === t.event_id)?.name || 'General',
        Priority: t.priority,
        Deadline: t.deadline || '—',
        ExpectedRegistrations: t.expected_registrations,
        Status: t.status,
      }));
  }, [data, reportType, range, eventFilter, thresholds]);

  if (isLoading || !data) return <TableSkeleton rows={6} />;

  const keys = reportRows.length > 0 ? Object.keys(reportRows[0]) : [];
  const columns: ColumnDef<Record<string, unknown>>[] = keys.map((k) => ({
    key: k,
    header: k.replace(/([A-Z])/g, ' $1').trim(),
    render: (row) => <span className="text-xs text-[#172033]">{String(row[k] ?? '—')}</span>,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">Reporting & Export Center</h1>
          <p className="text-xs text-[#64748B]">
            Generate real-time organization reports and export to CSV or Excel-compatible spreadsheets.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="accent"
            leftIcon={<FileText className="h-4 w-4" />}
            onClick={() => {
              if (!profile) return;
              const filename = downloadTodaysReportPDF({ data, profile, settings });
              toast.success(`Downloaded ${filename}`);
            }}
          >
            Download Today&apos;s PDF
          </Button>
          <Button
            variant="outline"
            leftIcon={<Download className="h-4 w-4" />}
            disabled={reportRows.length === 0}
            onClick={() => exportToCSV(reportRows, `worksphere-${reportType}.csv`)}
          >
            Export CSV
          </Button>
          <Button
            leftIcon={<FileSpreadsheet className="h-4 w-4" />}
            disabled={reportRows.length === 0}
            onClick={() => exportToExcel(reportRows, `worksphere-${reportType}.xlsx`, reportType)}
          >
            Export Excel (.xlsx)
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Report Filters</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label>Report Type</Label>
            <Select value={reportType} onChange={(e) => setReportType(e.target.value as ReportType)}>
              <option value="daily_activity">Daily Activity Report</option>
              <option value="weekly_performance">Weekly Performance Report</option>
              <option value="monthly_performance">Monthly Performance Report</option>
              <option value="individual_member">Individual Member Report</option>
              <option value="team_performance">Team Performance Report</option>
              <option value="program_performance">Program Performance Report</option>
              <option value="registrations">Registration Report</option>
              <option value="students_contacted">Students Contacted Report</option>
              <option value="task_completion">Task Completion Report</option>
            </Select>
          </div>
          <div>
            <Label>Program Filter</Label>
            <Select value={eventFilter} onChange={(e) => setEventFilter(e.target.value)}>
              <option value="all">All Programs</option>
              {data.events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Date Range</Label>
            <Select value={preset} onChange={(e) => setPreset(e.target.value as DatePreset)}>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="this_week">This Week</option>
              <option value="this_month">This Month</option>
              <option value="custom">Custom Range</option>
            </Select>
          </div>
          {preset === 'custom' && (
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Label>From</Label>
                <Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
              </div>
              <div className="flex-1">
                <Label>To</Label>
                <Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {reportRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-[#64748B]">
          No records match the selected report type and filters. Try expanding the date range or selecting &ldquo;All Programs&rdquo;.
        </div>
      ) : (
        <DataTable
          data={reportRows}
          columns={columns}
          rowKey={(_row, idx) => String(idx)}
          pageSize={15}
        />
      )}
    </div>
  );
}
