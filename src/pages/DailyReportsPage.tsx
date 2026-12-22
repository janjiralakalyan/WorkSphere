import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileUp,
  MessageSquare,
  Plus,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { fetchReportComments, getSignedFileUrl, logActivity, uploadPrivateFile } from '@/services/worksphere';
import { STORAGE_BUCKETS } from '@/constants/app';
import type { DailyReport, DailyReportStatus, ReportComment } from '@/types/database';
import { formatDateIST, formatDateTimeIST, getTodayIST } from '@/utils/ist';
import { downloadTodaysReportPDF } from '@/utils/dailyPdfReport';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, getStatusBadgeTone } from '@/components/ui/Badge';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListSkeleton } from '@/components/ui/LoadingState';

export function DailyReportsPage() {
  const { profile, settings, isManagement } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const [filterDate, setFilterDate] = useState('');
  const [filterEvent, setFilterEvent] = useState('all');
  const [filterTeam, setFilterTeam] = useState('all');
  const [filterMember, setFilterMember] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [editingReport, setEditingReport] = useState<DailyReport | null>(null);
  const [reviewReport, setReviewReport] = useState<DailyReport | null>(null);
  const [comments, setComments] = useState<ReportComment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // Fast 1-minute daily report form state
  const [formState, setFormState] = useState({
    report_date: getTodayIST(),
    event_id: '',
    tasks_completed: [] as string[],
    calls_made: 0,
    students_contacted: 0,
    followups_completed: 0,
    new_registrations: 0,
    work_description: '',
    challenges_faced: '',
    next_day_plan: '',
    proof_urls: [] as string[],
  });
  const [uploadingProof, setUploadingProof] = useState(false);

  const openNewReportModal = () => {
    setEditingReport(null);
    const defaultEventId = data?.events.find((e) => e.status === 'active')?.id || data?.events[0]?.id || '';
    setFormState({
      report_date: getTodayIST(),
      event_id: defaultEventId,
      tasks_completed: [],
      calls_made: 0,
      students_contacted: 0,
      followups_completed: 0,
      new_registrations: 0,
      work_description: '',
      challenges_faced: '',
      next_day_plan: '',
      proof_urls: [],
    });
    setSubmitModalOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('action') === 'submit') {
      openNewReportModal();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams]);

  const openEditReportModal = (rep: DailyReport) => {
    setEditingReport(rep);
    setFormState({
      report_date: rep.report_date,
      event_id: rep.event_id,
      tasks_completed: rep.tasks_completed || [],
      calls_made: rep.calls_made,
      students_contacted: rep.students_contacted,
      followups_completed: rep.followups_completed,
      new_registrations: rep.new_registrations,
      work_description: rep.work_description,
      challenges_faced: rep.challenges_faced || '',
      next_day_plan: rep.next_day_plan || '',
      proof_urls: rep.proof_urls || [],
    });
    setSubmitModalOpen(true);
  };

  const openReviewModal = async (rep: DailyReport) => {
    setReviewReport(rep);
    setRejectionReason(rep.rejection_reason || '');
    const list = await fetchReportComments(rep.id);
    setComments(list);
  };

  const filteredReports = useMemo(() => {
    if (!data) return [];
    let list = data.dailyReports;
    if (!isManagement && profile) {
      list = list.filter((r) => r.member_id === profile.id);
    }
    return list.filter((r) => {
      if (filterDate && r.report_date !== filterDate) return false;
      if (filterEvent !== 'all' && r.event_id !== filterEvent) return false;
      if (filterMember !== 'all' && r.member_id !== filterMember) return false;
      if (filterStatus !== 'all' && r.status !== filterStatus) return false;
      if (filterTeam !== 'all') {
        const inTeam = data.teamMembers.some(
          (tm) => tm.team_id === filterTeam && tm.member_id === r.member_id
        );
        if (!inTeam) return false;
      }
      return true;
    });
  }, [data, isManagement, profile, filterDate, filterEvent, filterTeam, filterMember, filterStatus]);

  const handleProofUpload = async (files: FileList | null) => {
    if (!files || !profile) return;
    setUploadingProof(true);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files)) {
        const path = await uploadPrivateFile(STORAGE_BUCKETS.DAILY_WORK_PROOFS, profile.id, file);
        uploaded.push(path);
      }
      setFormState((s) => ({ ...s, proof_urls: [...s.proof_urls, ...uploaded] }));
      toast.success(`${uploaded.length} proof file(s) uploaded securely`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingProof(false);
    }
  };

  const saveReport = async (targetStatus: 'draft' | 'submitted') => {
    if (!profile) return;
    if (!formState.event_id) {
      toast.error('Select a program first');
      return;
    }
    if (targetStatus === 'submitted' && !formState.work_description.trim()) {
      toast.error('Please enter a brief work description before submitting');
      return;
    }

    setSaving(true);
    try {
      if (!editingReport) {
        // Prevent duplicate daily submission for same member + program + date unless authorized revision
        const existing = (data?.dailyReports || []).find(
          (r) =>
            r.member_id === profile.id &&
            r.event_id === formState.event_id &&
            r.report_date === formState.report_date
        );
        if (existing && !existing.allow_revision && existing.status !== 'draft') {
          throw new Error(
            'A report for this program and date already exists. Request revision access from management to update it.'
          );
        }
      }

      const payload = {
        member_id: profile.id,
        event_id: formState.event_id,
        report_date: formState.report_date,
        tasks_completed: formState.tasks_completed,
        calls_made: Number(formState.calls_made),
        students_contacted: Number(formState.students_contacted),
        followups_completed: Number(formState.followups_completed),
        new_registrations: Number(formState.new_registrations),
        work_description: formState.work_description.trim(),
        challenges_faced: formState.challenges_faced || null,
        next_day_plan: formState.next_day_plan || null,
        proof_urls: formState.proof_urls,
        status: targetStatus,
      };

      if (editingReport) {
        const { error } = await supabase.from('daily_reports').update(payload).eq('id', editingReport.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('daily_reports').insert(payload);
        if (error) throw error;
      }

      // Sync daily count to registration_counts if new_registrations > 0 and submitted
      if (targetStatus === 'submitted' && Number(formState.new_registrations) > 0) {
        const existingCount = data?.registrationCounts.find(
          (c) =>
            c.member_id === profile.id &&
            c.event_id === formState.event_id &&
            c.report_date === formState.report_date
        );
        if (!existingCount) {
          await supabase.from('registration_counts').insert({
            member_id: profile.id,
            event_id: formState.event_id,
            report_date: formState.report_date,
            reported_count: Number(formState.new_registrations),
            verified_count: 0,
            approval_status: 'pending',
          });
        } else if (existingCount.approval_status === 'pending') {
          await supabase
            .from('registration_counts')
            .update({ reported_count: Number(formState.new_registrations) })
            .eq('id', existingCount.id);
        }
      }

      toast.success(targetStatus === 'draft' ? 'Draft saved' : 'Daily report submitted!');
      setSubmitModalOpen(false);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save report');
    } finally {
      setSaving(false);
    }
  };

  const handleReviewAction = async (
    rep: DailyReport,
    status: Extract<DailyReportStatus, 'approved' | 'rejected' | 'revision_required'>
  ) => {
    if ((status === 'rejected' || status === 'revision_required') && !rejectionReason.trim()) {
      toast.error('Please enter a reason or instructions for the member');
      return;
    }

    const { error } = await supabase
      .from('daily_reports')
      .update({
        status,
        allow_revision: status === 'revision_required',
        reviewed_by: profile?.id,
        reviewed_at: new Date().toISOString(),
        rejection_reason: status === 'approved' ? null : rejectionReason.trim(),
      })
      .eq('id', rep.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    // Sync linked daily registration count so Admin approval decreases the member's remaining target
    if (status === 'approved' || status === 'rejected') {
      const existingCount = data?.registrationCounts.find(
        (c) =>
          c.member_id === rep.member_id &&
          c.event_id === rep.event_id &&
          c.report_date === rep.report_date
      );
      if (status === 'approved') {
        if (existingCount && existingCount.approval_status === 'pending') {
          await supabase
            .from('registration_counts')
            .update({
              approval_status: 'approved',
              verified_count: existingCount.reported_count,
              reviewed_by: profile?.id,
              reviewed_at: new Date().toISOString(),
            })
            .eq('id', existingCount.id);
        } else if (!existingCount && rep.new_registrations > 0) {
          await supabase.from('registration_counts').insert({
            member_id: rep.member_id,
            event_id: rep.event_id,
            report_date: rep.report_date,
            reported_count: rep.new_registrations,
            verified_count: rep.new_registrations,
            approval_status: 'approved',
            reviewed_by: profile?.id,
            reviewed_at: new Date().toISOString(),
          });
        }
      } else if (existingCount && existingCount.approval_status === 'pending') {
        await supabase
          .from('registration_counts')
          .update({
            approval_status: 'rejected',
            verified_count: 0,
            reviewed_by: profile?.id,
            reviewed_at: new Date().toISOString(),
          })
          .eq('id', existingCount.id);
      }
    }

    await logActivity(`report_${status}`, 'daily_report', rep.id, { member_id: rep.member_id });
    toast.success(`Report marked as ${status.replace('_', ' ')}`);
    setReviewReport(null);
    invalidate();
  };

  const handleBulkApprove = async () => {
    if (selectedIds.length === 0) return;
    const { error } = await supabase
      .from('daily_reports')
      .update({
        status: 'approved',
        reviewed_by: profile?.id,
        reviewed_at: new Date().toISOString(),
      })
      .in('id', selectedIds);
    if (error) {
      toast.error(error.message);
      return;
    }

    const selectedReports = (data?.dailyReports || []).filter((r) => selectedIds.includes(r.id));
    for (const rep of selectedReports) {
      const existingCount = data?.registrationCounts.find(
        (c) =>
          c.member_id === rep.member_id &&
          c.event_id === rep.event_id &&
          c.report_date === rep.report_date
      );
      if (existingCount && existingCount.approval_status === 'pending') {
        await supabase
          .from('registration_counts')
          .update({
            approval_status: 'approved',
            verified_count: existingCount.reported_count,
            reviewed_by: profile?.id,
            reviewed_at: new Date().toISOString(),
          })
          .eq('id', existingCount.id);
      } else if (!existingCount && rep.new_registrations > 0) {
        await supabase.from('registration_counts').insert({
          member_id: rep.member_id,
          event_id: rep.event_id,
          report_date: rep.report_date,
          reported_count: rep.new_registrations,
          verified_count: rep.new_registrations,
          approval_status: 'approved',
          reviewed_by: profile?.id,
          reviewed_at: new Date().toISOString(),
        });
      }
    }

    toast.success(`Approved ${selectedIds.length} daily report(s)`);
    setSelectedIds([]);
    invalidate();
  };

  const handleAddComment = async () => {
    if (!reviewReport || !profile || !newComment.trim()) return;
    const { error } = await supabase.from('report_comments').insert({
      report_id: reviewReport.id,
      author_id: profile.id,
      comment: newComment.trim(),
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    setNewComment('');
    const list = await fetchReportComments(reviewReport.id);
    setComments(list);
  };

  const openSignedProof = async (path: string) => {
    const url = await getSignedFileUrl(STORAGE_BUCKETS.DAILY_WORK_PROOFS, path);
    if (!url) {
      toast.error('Could not generate secure proof link');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (isLoading || !data) return <ListSkeleton rows={5} />;

  const availableEvents = isManagement
    ? data.events
    : data.events.filter((ev) => {
        const myTeamIds = new Set(
          data.teamMembers.filter((tm) => tm.member_id === profile?.id).map((tm) => tm.team_id)
        );
        return data.eventAssignments.some(
          (ea) =>
            ea.event_id === ev.id &&
            (ea.member_id === profile?.id || (ea.team_id && myTeamIds.has(ea.team_id)))
        );
      });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">
            {isManagement ? 'Daily Activity Tracker & Approvals' : 'Daily Work Report'}
          </h1>
          <p className="text-xs text-[#64748B]">
            {isManagement
              ? 'Review team daily submissions, inspect uploaded evidence, and approve or request revisions.'
              : 'Submit your daily calls, outreach, registrations, and supporting proofs in ~1 minute.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            leftIcon={<Download className="h-4 w-4" />}
            onClick={() => {
              if (!profile) return;
              const filename = downloadTodaysReportPDF({ data, profile, settings });
              toast.success(`Downloaded ${filename}`);
            }}
          >
            Download Today&apos;s PDF
          </Button>
          {isManagement && selectedIds.length > 0 && (
            <Button variant="success" leftIcon={<CheckCircle2 className="h-4 w-4" />} onClick={handleBulkApprove}>
              Bulk Approve ({selectedIds.length})
            </Button>
          )}
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openNewReportModal}>
            Submit Daily Work
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3 py-3.5">
          <Input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="w-full sm:w-40 h-9 text-xs"
          />
          <Select className="w-full sm:w-44 h-9 text-xs" value={filterEvent} onChange={(e) => setFilterEvent(e.target.value)}>
            <option value="all">All Programs</option>
            {data.events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name}
              </option>
            ))}
          </Select>
          {isManagement && (
            <>
              <Select className="w-full sm:w-36 h-9 text-xs" value={filterTeam} onChange={(e) => setFilterTeam(e.target.value)}>
                <option value="all">All Teams</option>
                {data.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
              <Select
                className="w-full sm:w-40 h-9 text-xs"
                value={filterMember}
                onChange={(e) => setFilterMember(e.target.value)}
              >
                <option value="all">All Members</option>
                {data.profiles.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </Select>
            </>
          )}
          <Select className="w-full sm:w-36 h-9 text-xs" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="all">All Status</option>
            <option value="draft">Draft</option>
            <option value="submitted">Submitted</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="revision_required">Revision Required</option>
          </Select>
          {(filterDate || filterEvent !== 'all' || filterTeam !== 'all' || filterMember !== 'all' || filterStatus !== 'all') && (
            <Button
              size="xs"
              variant="ghost"
              className="col-span-2 sm:col-span-1 justify-center"
              onClick={() => {
                setFilterDate('');
                setFilterEvent('all');
                setFilterTeam('all');
                setFilterMember('all');
                setFilterStatus('all');
              }}
            >
              Reset
            </Button>
          )}
        </CardContent>
      </Card>

      {filteredReports.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" />}
          title="No daily reports found"
          description="Submitted daily reports and drafts will appear here."
          action={
            <Button size="sm" onClick={openNewReportModal}>
              Submit Today&apos;s Work
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredReports.map((rep) => {
            const m = data.profiles.find((p) => p.id === rep.member_id);
            const ev = data.events.find((e) => e.id === rep.event_id);
            const canEdit =
              rep.member_id === profile?.id &&
              (rep.status === 'draft' || rep.status === 'rejected' || rep.status === 'revision_required' || rep.allow_revision);

            return (
              <Card key={rep.id} className="hover:border-[#E9982F]/50 transition-colors">
                <CardContent className="flex flex-col md:flex-row md:items-center justify-between gap-4 py-4">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {isManagement && rep.status === 'submitted' && (
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={selectedIds.includes(rep.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, rep.id] : prev.filter((id) => id !== rep.id)
                          )
                        }
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#172033]">
                          {m?.full_name || 'Member'}
                        </span>
                        <Badge tone="purple">{ev?.name || 'Program'}</Badge>
                        <Badge tone={getStatusBadgeTone(rep.status)} dot>
                          {rep.status.replace('_', ' ')}
                        </Badge>
                        <span className="text-xs text-[#64748B]">{formatDateIST(rep.report_date)}</span>
                      </div>
                      <p className="text-xs text-slate-700 line-clamp-2">{rep.work_description || 'Draft in progress'}</p>
                      <div className="flex flex-wrap gap-4 text-[11px] text-[#64748B] pt-1">
                        <span>Calls: <strong className="text-[#172033]">{rep.calls_made}</strong></span>
                        <span>Contacted: <strong className="text-[#172033]">{rep.students_contacted}</strong></span>
                        <span>Follow-ups: <strong className="text-[#172033]">{rep.followups_completed}</strong></span>
                        <span>New Regs: <strong className="text-[#16A36A]">{rep.new_registrations}</strong></span>
                        <span>Proofs: <strong>{rep.proof_urls.length}</strong></span>
                      </div>
                      {rep.rejection_reason && (
                        <p className="text-xs text-[#EF4444] mt-1">
                          Feedback: {rep.rejection_reason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canEdit && (
                      <Button size="xs" variant="outline" onClick={() => openEditReportModal(rep)}>
                        Edit / Submit
                      </Button>
                    )}
                    <Button size="xs" variant="secondary" onClick={() => openReviewModal(rep)}>
                      {isManagement ? 'Review & Comment' : 'Details & Comments'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Fast 1-Minute Daily Report Modal */}
      <Modal
        open={submitModalOpen}
        onClose={() => setSubmitModalOpen(false)}
        title={editingReport ? 'Update Daily Work Report' : "Submit Today's Work"}
        description="Complete and submit your daily outreach metrics in under a minute."
        size="lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Reporting Date (IST)</Label>
              <Input
                type="date"
                value={formState.report_date}
                onChange={(e) => setFormState((s) => ({ ...s, report_date: e.target.value }))}
              />
            </div>
            <div>
              <Label>Assigned Program *</Label>
              <Select
                value={formState.event_id}
                onChange={(e) => setFormState((s) => ({ ...s, event_id: e.target.value }))}
              >
                <option value="">Select program...</option>
                {availableEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <Label>Calls Made</Label>
              <Input
                type="number"
                min={0}
                value={formState.calls_made}
                onChange={(e) => setFormState((s) => ({ ...s, calls_made: Number(e.target.value) }))}
              />
            </div>
            <div>
              <Label>Students Contacted</Label>
              <Input
                type="number"
                min={0}
                value={formState.students_contacted}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, students_contacted: Number(e.target.value) }))
                }
              />
            </div>
            <div>
              <Label>Follow-ups Done</Label>
              <Input
                type="number"
                min={0}
                value={formState.followups_completed}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, followups_completed: Number(e.target.value) }))
                }
              />
            </div>
            <div>
              <Label>New Registrations</Label>
              <Input
                type="number"
                min={0}
                value={formState.new_registrations}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, new_registrations: Number(e.target.value) }))
                }
              />
            </div>
          </div>

          <div>
            <Label>Work Description *</Label>
            <Textarea
              rows={3}
              placeholder="Summarize outreach completed today, colleges covered, campaigns pushed..."
              value={formState.work_description}
              onChange={(e) => setFormState((s) => ({ ...s, work_description: e.target.value }))}
            />
          </div>

          {data.tasks.filter((t) => !formState.event_id || !t.event_id || t.event_id === formState.event_id).length > 0 && (
            <div>
              <Label>Tasks Completed Today (Optional)</Label>
              <div className="max-h-28 overflow-y-auto rounded-lg border border-slate-200 p-2 space-y-1">
                {data.tasks
                  .filter((t) => !formState.event_id || !t.event_id || t.event_id === formState.event_id)
                  .map((t) => (
                    <label key={t.id} className="flex items-center gap-2 text-xs px-1.5 py-0.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formState.tasks_completed.includes(t.title)}
                        onChange={(e) =>
                          setFormState((s) => ({
                            ...s,
                            tasks_completed: e.target.checked
                              ? [...s.tasks_completed, t.title]
                              : s.tasks_completed.filter((item) => item !== t.title),
                          }))
                        }
                      />
                      <span>{t.title}</span>
                    </label>
                  ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Challenges Faced</Label>
              <Textarea
                rows={2}
                placeholder="Any blockers or student objections..."
                value={formState.challenges_faced}
                onChange={(e) => setFormState((s) => ({ ...s, challenges_faced: e.target.value }))}
              />
            </div>
            <div>
              <Label>Next Day Plan</Label>
              <Textarea
                rows={2}
                placeholder="Priority targets for tomorrow..."
                value={formState.next_day_plan}
                onChange={(e) => setFormState((s) => ({ ...s, next_day_plan: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <Label>Screenshot / Proof Upload (Private Bucket)</Label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs text-[#64748B] hover:border-[#E9982F] hover:text-[#011E39]">
              <FileUp className="h-4 w-4" />
              <span>{uploadingProof ? 'Uploading...' : 'Upload PNG, JPG, WEBP or PDF proofs'}</span>
              <input
                type="file"
                multiple
                accept="image/*,.pdf"
                className="hidden"
                onChange={(e) => handleProofUpload(e.target.files)}
              />
            </label>
            {formState.proof_urls.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {formState.proof_urls.map((p, idx) => (
                  <Badge key={p} tone="primary">
                    Proof #{idx + 1}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
            <Button variant="outline" onClick={() => saveReport('draft')} loading={saving}>
              Save Draft
            </Button>
            <Button onClick={() => saveReport('submitted')} loading={saving}>
              Submit Daily Report
            </Button>
          </div>
        </div>
      </Modal>

      {/* Review & Comments Modal */}
      <Modal
        open={Boolean(reviewReport)}
        onClose={() => setReviewReport(null)}
        title="Daily Report Review & Comments"
        size="lg"
      >
        {reviewReport && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-[#172033]">
                  {data.profiles.find((p) => p.id === reviewReport.member_id)?.full_name} —{' '}
                  {formatDateIST(reviewReport.report_date)}
                </span>
                <Badge tone={getStatusBadgeTone(reviewReport.status)}>{reviewReport.status}</Badge>
              </div>
              <p className="text-slate-700 leading-relaxed">{reviewReport.work_description}</p>
              {reviewReport.challenges_faced && (
                <p className="text-[#64748B]">
                  <strong>Challenges:</strong> {reviewReport.challenges_faced}
                </p>
              )}
              {reviewReport.next_day_plan && (
                <p className="text-[#64748B]">
                  <strong>Next Day Plan:</strong> {reviewReport.next_day_plan}
                </p>
              )}
              {reviewReport.proof_urls.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {reviewReport.proof_urls.map((path, i) => (
                    <Button
                      key={path}
                      size="xs"
                      variant="outline"
                      rightIcon={<ExternalLink className="h-3 w-3" />}
                      onClick={() => openSignedProof(path)}
                    >
                      View Proof #{i + 1}
                    </Button>
                  ))}
                </div>
              )}
            </div>

            {isManagement && (
              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <Label>Management Decision & Feedback</Label>
                <Textarea
                  rows={2}
                  placeholder="Optional note for approval, or required reason for rejection / revision..."
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="success"
                    leftIcon={<CheckCircle2 className="h-4 w-4" />}
                    onClick={() => handleReviewAction(reviewReport, 'approved')}
                  >
                    Approve Report
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<RotateCcw className="h-4 w-4" />}
                    onClick={() => handleReviewAction(reviewReport, 'revision_required')}
                  >
                    Request Revision
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    leftIcon={<XCircle className="h-4 w-4" />}
                    onClick={() => handleReviewAction(reviewReport, 'rejected')}
                  >
                    Reject
                  </Button>
                </div>
              </div>
            )}

            {/* Report Comments Thread */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#172033]">
                <MessageSquare className="h-3.5 w-3.5" /> Comments ({comments.length})
              </div>
              <div className="max-h-44 overflow-y-auto space-y-2">
                {comments.map((c) => {
                  const author = data.profiles.find((p) => p.id === c.author_id);
                  return (
                    <div key={c.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                      <div className="flex justify-between text-[11px] text-[#64748B]">
                        <span className="font-semibold text-[#172033]">{author?.full_name || 'User'}</span>
                        <span>{formatDateTimeIST(c.created_at)}</span>
                      </div>
                      <p className="mt-1 text-slate-700">{c.comment}</p>
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <Input
                  placeholder="Add comment..."
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                />
                <Button size="sm" onClick={handleAddComment}>
                  Post
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
