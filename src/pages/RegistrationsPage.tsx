import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import * as XLSX from 'xlsx';
import { CheckCircle2, Download, FileSpreadsheet, Plus, Trash2, Upload, UserPlus, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/services/worksphere';
import { exportToExcel } from '@/utils/export';
import { REGISTRATION_SOURCES } from '@/constants/app';
import type { Registration, RegistrationCount, RegistrationStatus } from '@/types/database';
import { formatDateIST, getTodayIST } from '@/utils/ist';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, getStatusBadgeTone } from '@/components/ui/Badge';
import { Input, Label, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { TableSkeleton } from '@/components/ui/LoadingState';

const studentSchema = z.object({
  event_id: z.string().min(1, 'Select a program'),
  student_name: z.string().min(2, 'Student name required'),
  student_email: z.string().email('Valid email required'),
  phone_number: z.string().optional(),
  college: z.string().optional(),
  registration_date: z.string().min(1),
  registration_source: z.string().min(1),
});

const bulkCountSchema = z.object({
  event_id: z.string().min(1, 'Select a program'),
  report_date: z.string().min(1),
  reported_count: z.coerce.number().int().min(1, 'Count must be at least 1'),
  notes: z.string().optional(),
});

export function RegistrationsPage() {
  const { profile, isManagement } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<'individual' | 'daily_counts'>('individual');
  const [eventFilter, setEventFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [addStudentOpen, setAddStudentOpen] = useState(false);
  const [addCountOpen, setAddCountOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadEventId, setUploadEventId] = useState('');
  const [uploadMemberId, setUploadMemberId] = useState('');
  const [uploadDate, setUploadDate] = useState(getTodayIST());
  const [uploadSource, setUploadSource] = useState('Sheet Upload');
  const [uploadFileName, setUploadFileName] = useState('');
  const [parsedRows, setParsedRows] = useState<
    Array<{ student_name: string; student_email: string; phone_number: string | null; college: string | null }>
  >([]);
  const [uploading, setUploading] = useState(false);
  const [verifyingAll, setVerifyingAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedRegIds, setSelectedRegIds] = useState<string[]>([]);
  const [selectedCountIds, setSelectedCountIds] = useState<string[]>([]);
  const [bulkDeleteState, setBulkDeleteState] = useState<{
    mode: 'individual' | 'daily_counts';
    ids: string[];
  } | null>(null);
  const [deletingBulk, setDeletingBulk] = useState(false);

  const studentForm = useForm<z.infer<typeof studentSchema>>({
    resolver: zodResolver(studentSchema),
    defaultValues: {
      event_id: '',
      student_name: '',
      student_email: '',
      phone_number: '',
      college: '',
      registration_date: getTodayIST(),
      registration_source: 'Direct Outreach',
    },
  });

  const countForm = useForm<z.infer<typeof bulkCountSchema>>({
    resolver: zodResolver(bulkCountSchema) as never,
    defaultValues: {
      event_id: '',
      report_date: getTodayIST(),
      reported_count: 1,
      notes: '',
    },
  });

  useEffect(() => {
    const action = searchParams.get('action');
    if (action === 'add') {
      setAddStudentOpen(true);
      setSearchParams({}, { replace: true });
    } else if (action === 'upload') {
      setUploadOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const visibleRegistrations = useMemo(() => {
    if (!data) return [];
    return data.registrations.filter((r) => {
      if (!isManagement && profile && r.member_id !== profile.id) return false;
      if (eventFilter !== 'all' && r.event_id !== eventFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      return true;
    });
  }, [data, isManagement, profile, eventFilter, statusFilter]);

  const visibleCounts = useMemo(() => {
    if (!data) return [];
    return data.registrationCounts.filter((c) => {
      if (!isManagement && profile && c.member_id !== profile.id) return false;
      if (eventFilter !== 'all' && c.event_id !== eventFilter) return false;
      return true;
    });
  }, [data, isManagement, profile, eventFilter]);

  const handleAddStudent = async (values: z.infer<typeof studentSchema>) => {
    if (!profile) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('registrations').insert({
        ...values,
        student_email: values.student_email.trim().toLowerCase(),
        member_id: profile.id,
        status: 'pending',
      });
      if (error) {
        if (error.message.toLowerCase().includes('unique')) {
          throw new Error('This student email is already registered for the selected program.');
        }
        throw error;
      }
      toast.success('Student registration recorded');
      setAddStudentOpen(false);
      studentForm.reset({ ...studentForm.getValues(), student_name: '', student_email: '', phone_number: '' });
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add registration');
    } finally {
      setSaving(false);
    }
  };

  const handleAddBulkCount = async (values: z.infer<typeof bulkCountSchema>) => {
    if (!profile) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('registration_counts').insert({
        member_id: profile.id,
        event_id: values.event_id,
        report_date: values.report_date,
        reported_count: values.reported_count,
        verified_count: 0,
        approval_status: 'pending',
        notes: values.notes || null,
      });
      if (error) {
        if (error.message.toLowerCase().includes('unique')) {
          throw new Error('You already submitted a daily count for this program and date.');
        }
        throw error;
      }
      toast.success('Daily registration count logged');
      setAddCountOpen(false);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to log count');
    } finally {
      setSaving(false);
    }
  };

  const verifyRegistration = async (reg: Registration, nextStatus: RegistrationStatus) => {
    const { error } = await supabase
      .from('registrations')
      .update({
        status: nextStatus,
        verified_by: profile?.id,
        verified_at: new Date().toISOString(),
      })
      .eq('id', reg.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    if (reg.member_id) {
      await supabase.from('notifications').insert({
        user_id: reg.member_id,
        type: 'target_updated',
        title: nextStatus === 'verified' ? 'Registration Approved — Target Updated' : `Registration ${nextStatus}`,
        message:
          nextStatus === 'verified'
            ? `Admin approved student registration for ${reg.student_name}. Your remaining target count has been reduced by 1.`
            : `Registration for ${reg.student_name} was marked as ${nextStatus}.`,
        link: '/',
      });
    }
    toast.success(`Registration ${nextStatus}`);
    invalidate();
  };

  const approveCount = async (cnt: RegistrationCount, approved: boolean) => {
    const { error } = await supabase
      .from('registration_counts')
      .update({
        approval_status: approved ? 'approved' : 'rejected',
        verified_count: approved ? cnt.reported_count : 0,
        reviewed_by: profile?.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', cnt.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    if (cnt.member_id) {
      await supabase.from('notifications').insert({
        user_id: cnt.member_id,
        type: 'target_updated',
        title: approved ? 'Daily Count Approved — Target Updated' : 'Daily Registration Count Rejected',
        message: approved
          ? `Admin approved ${cnt.reported_count} registration(s) from ${cnt.report_date}. Your remaining target count has been reduced accordingly.`
          : `Your daily registration count (${cnt.reported_count}) for ${cnt.report_date} was rejected.`,
        link: '/',
      });
    }
    toast.success(approved ? 'Count verified & approved — target updated' : 'Count rejected');
    invalidate();
  };

  const handleDownloadSample = () => {
    exportToExcel(
      [
        {
          'Student Name': 'Aarav Sharma',
          'Student Email': 'aarav.sharma@example.edu',
          'Phone Number': '9876543210',
          College: 'CBIT Hyderabad',
        },
        {
          'Student Name': 'Priya Nair',
          'Student Email': 'priya.nair@example.edu',
          'Phone Number': '9123456789',
          College: 'VNR VJIET',
        },
      ],
      'WorkSphere_Registration_Upload_Template',
      'Registrations'
    );
    toast.success('Sample Excel template downloaded');
  };

  const handleSheetFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

      const seenEmails = new Set<string>();
      const normalized: Array<{
        student_name: string;
        student_email: string;
        phone_number: string | null;
        college: string | null;
      }> = [];

      rawRows.forEach((row, idx) => {
        const lowerMap = new Map<string, string>();
        Object.entries(row).forEach(([k, v]) => {
          lowerMap.set(k.trim().toLowerCase(), String(v ?? '').trim());
        });

        const studentName =
          lowerMap.get('student name') ||
          lowerMap.get('student_name') ||
          lowerMap.get('name') ||
          lowerMap.get('full name') ||
          '';

        const rawEmail =
          lowerMap.get('student email') ||
          lowerMap.get('student_email') ||
          lowerMap.get('email') ||
          lowerMap.get('mail') ||
          '';

        const phone =
          lowerMap.get('phone number') ||
          lowerMap.get('phone_number') ||
          lowerMap.get('phone') ||
          lowerMap.get('contact number') ||
          lowerMap.get('contact') ||
          lowerMap.get('mobile') ||
          '';

        const college =
          lowerMap.get('college') ||
          lowerMap.get('college name') ||
          lowerMap.get('campus') ||
          lowerMap.get('institution') ||
          '';

        if (!studentName && !rawEmail && !phone) return;

        const cleanName = studentName || `Student ${idx + 1}`;
        const slug = `${cleanName}_${phone || idx + 1}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '.')
          .replace(/^\.+|\.+$/g, '');
        const email = (rawEmail || `${slug || `row.${idx + 1}`}@sheet.studentforge.local`).toLowerCase();

        if (seenEmails.has(email)) return;
        seenEmails.add(email);

        normalized.push({
          student_name: cleanName,
          student_email: email,
          phone_number: phone || null,
          college: college || null,
        });
      });

      if (normalized.length === 0) {
        toast.error('No valid student registration rows found. Check the column structure below.');
      }
      setParsedRows(normalized);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to parse spreadsheet');
      setParsedRows([]);
    }
  };

  const handleImportSheet = async () => {
    if (!profile || !data) return;
    if (!uploadEventId) {
      toast.error('Please select a program');
      return;
    }
    if (parsedRows.length === 0) {
      toast.error('Please choose a spreadsheet with valid rows');
      return;
    }

    const ownerMemberId = isManagement && uploadMemberId ? uploadMemberId : profile.id;
    const existingEmails = new Set(
      data.registrations
        .filter((r) => r.event_id === uploadEventId)
        .map((r) => r.student_email.trim().toLowerCase())
    );
    const freshRows = parsedRows.filter((r) => !existingEmails.has(r.student_email));
    const skippedCount = parsedRows.length - freshRows.length;

    if (freshRows.length === 0) {
      toast.error('All students in this sheet are already recorded for the selected program.');
      return;
    }

    setUploading(true);
    try {
      const payloadRows = freshRows.map((row) => ({
        event_id: uploadEventId,
        member_id: ownerMemberId,
        student_name: row.student_name,
        student_email: row.student_email,
        phone_number: row.phone_number,
        college: row.college,
        registration_date: uploadDate,
        registration_source: uploadSource || 'Sheet Upload',
        status: 'pending' as const,
      }));

      for (let i = 0; i < payloadRows.length; i += 200) {
        const chunk = payloadRows.slice(i, i + 200);
        const { error } = await supabase.from('registrations').insert(chunk);
        if (error) throw error;
      }

      await logActivity('registrations_sheet_uploaded', 'registration', null, {
        event_id: uploadEventId,
        member_id: ownerMemberId,
        inserted: payloadRows.length,
        skipped: skippedCount,
      });

      toast.success(
        `Uploaded ${payloadRows.length} registration(s) as Pending Approval${
          skippedCount > 0 ? ` (${skippedCount} duplicates skipped)` : ''
        }. Once approved by Admin, your remaining target decreases automatically.`
      );
      setUploadOpen(false);
      setParsedRows([]);
      setUploadFileName('');
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to upload registration sheet');
    } finally {
      setUploading(false);
    }
  };

  const handleBulkVerifyPending = async () => {
    if (!profile || !isManagement) return;
    setVerifyingAll(true);
    try {
      if (tab === 'individual') {
        const pendingRegs = visibleRegistrations.filter((r) => r.status === 'pending');
        const pendingIds = pendingRegs.map((r) => r.id);
        if (pendingIds.length === 0) return;
        for (let i = 0; i < pendingIds.length; i += 200) {
          const chunk = pendingIds.slice(i, i + 200);
          const { error } = await supabase
            .from('registrations')
            .update({
              status: 'verified',
              verified_by: profile.id,
              verified_at: new Date().toISOString(),
            })
            .in('id', chunk);
          if (error) throw error;
        }
        const byMember = new Map<string, number>();
        pendingRegs.forEach((r) => {
          if (r.member_id) byMember.set(r.member_id, (byMember.get(r.member_id) || 0) + 1);
        });
        if (byMember.size > 0) {
          await supabase.from('notifications').insert(
            Array.from(byMember.entries()).map(([user_id, count]) => ({
              user_id,
              type: 'target_updated' as const,
              title: `${count} Registration(s) Approved`,
              message: `Admin verified ${count} student registration(s). Your remaining registration target has been reduced by ${count}.`,
              link: '/',
            }))
          );
        }
        await logActivity('registrations_bulk_verified', 'registration', null, { count: pendingIds.length });
        toast.success(`Verified ${pendingIds.length} registration(s) — deducted from member targets!`);
      } else {
        const pendingCounts = visibleCounts.filter((c) => c.approval_status === 'pending');
        if (pendingCounts.length === 0) return;
        for (const cnt of pendingCounts) {
          const { error } = await supabase
            .from('registration_counts')
            .update({
              approval_status: 'approved',
              verified_count: cnt.reported_count,
              reviewed_by: profile.id,
              reviewed_at: new Date().toISOString(),
            })
            .eq('id', cnt.id);
          if (error) throw error;
        }
        const byMember = new Map<string, number>();
        pendingCounts.forEach((c) => {
          if (c.member_id) byMember.set(c.member_id, (byMember.get(c.member_id) || 0) + c.reported_count);
        });
        if (byMember.size > 0) {
          await supabase.from('notifications').insert(
            Array.from(byMember.entries()).map(([user_id, count]) => ({
              user_id,
              type: 'target_updated' as const,
              title: `${count} Registration(s) Approved`,
              message: `Admin approved ${count} bulk registration count(s). Your remaining registration target has been reduced by ${count}.`,
              link: '/',
            }))
          );
        }
        await logActivity('registration_counts_bulk_approved', 'registration_count', null, {
          count: pendingCounts.length,
        });
        toast.success(`Approved ${pendingCounts.length} daily count log(s) — deducted from member targets!`);
      }
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bulk verification failed');
    } finally {
      setVerifyingAll(false);
    }
  };

  const activeVisibleIds =
    tab === 'individual' ? visibleRegistrations.map((r) => r.id) : visibleCounts.map((c) => c.id);
  const currentSelectedIds = tab === 'individual' ? selectedRegIds : selectedCountIds;
  const visibleSelectedIds = activeVisibleIds.filter((id) => currentSelectedIds.includes(id));
  const allCurrentSelected =
    activeVisibleIds.length > 0 && visibleSelectedIds.length === activeVisibleIds.length;

  const toggleSelectItem = (id: string) => {
    if (tab === 'individual') {
      setSelectedRegIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    } else {
      setSelectedCountIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    }
  };

  const toggleSelectAllCurrent = () => {
    const visibleSet = new Set(activeVisibleIds);
    if (tab === 'individual') {
      setSelectedRegIds((prev) =>
        allCurrentSelected
          ? prev.filter((id) => !visibleSet.has(id))
          : Array.from(new Set([...prev, ...activeVisibleIds]))
      );
    } else {
      setSelectedCountIds((prev) =>
        allCurrentSelected
          ? prev.filter((id) => !visibleSet.has(id))
          : Array.from(new Set([...prev, ...activeVisibleIds]))
      );
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (!bulkDeleteState || bulkDeleteState.ids.length === 0) return;
    setDeletingBulk(true);
    try {
      const table = bulkDeleteState.mode === 'individual' ? 'registrations' : 'registration_counts';
      for (let i = 0; i < bulkDeleteState.ids.length; i += 200) {
        const chunk = bulkDeleteState.ids.slice(i, i + 200);
        const { error } = await supabase.from(table).delete().in('id', chunk);
        if (error) throw error;
      }
      await logActivity(
        bulkDeleteState.mode === 'individual' ? 'registrations_bulk_deleted' : 'registration_counts_bulk_deleted',
        table,
        null,
        { count: bulkDeleteState.ids.length }
      );
      const deletedSet = new Set(bulkDeleteState.ids);
      if (bulkDeleteState.mode === 'individual') {
        setSelectedRegIds((prev) => prev.filter((id) => !deletedSet.has(id)));
      } else {
        setSelectedCountIds((prev) => prev.filter((id) => !deletedSet.has(id)));
      }
      toast.success(`Deleted ${bulkDeleteState.ids.length} record(s)`);
      setBulkDeleteState(null);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete selected records');
    } finally {
      setDeletingBulk(false);
    }
  };

  if (isLoading || !data) return <TableSkeleton rows={6} />;

  const individualCols: ColumnDef<Registration>[] = [
    ...(isManagement
      ? [
          {
            key: 'select',
            header: 'Select',
            render: (r: Registration) => (
              <input
                type="checkbox"
                aria-label={`Select ${r.student_name}`}
                checked={selectedRegIds.includes(r.id)}
                onChange={() => toggleSelectItem(r.id)}
                className="h-4 w-4 rounded border-slate-300 text-[#011E39] cursor-pointer"
              />
            ),
          },
        ]
      : []),
    {
      key: 'student',
      header: 'Student',
      sortable: true,
      sortValue: (r) => r.student_name,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#172033]">{r.student_name}</p>
          <p className="text-xs text-[#64748B]">{r.student_email}</p>
        </div>
      ),
    },
    {
      key: 'college',
      header: 'College / Phone',
      render: (r) => (
        <div className="text-xs">
          <p className="text-[#172033]">{r.college || '—'}</p>
          <p className="text-[#64748B]">{r.phone_number || ''}</p>
        </div>
      ),
    },
    {
      key: 'program',
      header: 'Program',
      render: (r) => (
        <span className="text-xs font-medium text-[#172033]">
          {data.events.find((e) => e.id === r.event_id)?.name || 'Program'}
        </span>
      ),
    },
    {
      key: 'member',
      header: 'Marketing Member',
      render: (r) => (
        <span className="text-xs text-[#64748B]">
          {data.profiles.find((p) => p.id === r.member_id)?.full_name || 'Member'}
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      sortable: true,
      sortValue: (r) => r.registration_date,
      render: (r) => <span className="text-xs">{formatDateIST(r.registration_date)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (r) => r.status,
      render: (r) => (
        <Badge tone={getStatusBadgeTone(r.status)} dot>
          {r.status}
        </Badge>
      ),
    },
    ...(isManagement
      ? [
          {
            key: 'actions',
            header: 'Verify',
            render: (r: Registration) => (
              <div className="flex items-center gap-1">
                {r.status !== 'verified' && (
                  <button
                    type="button"
                    title="Verify Registration"
                    onClick={() => verifyRegistration(r, 'verified')}
                    className="rounded-lg p-1.5 text-[#16A36A] hover:bg-emerald-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                  </button>
                )}
                {r.status !== 'rejected' && (
                  <button
                    type="button"
                    title="Reject"
                    onClick={() => verifyRegistration(r, 'rejected')}
                    className="rounded-lg p-1.5 text-[#EF4444] hover:bg-red-50 cursor-pointer"
                  >
                    <XCircle className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  title="Delete registration"
                  onClick={() => setBulkDeleteState({ mode: 'individual', ids: [r.id] })}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-[#EF4444] cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  const countCols: ColumnDef<RegistrationCount>[] = [
    ...(isManagement
      ? [
          {
            key: 'select',
            header: 'Select',
            render: (c: RegistrationCount) => (
              <input
                type="checkbox"
                aria-label={`Select count log ${c.id}`}
                checked={selectedCountIds.includes(c.id)}
                onChange={() => toggleSelectItem(c.id)}
                className="h-4 w-4 rounded border-slate-300 text-[#011E39] cursor-pointer"
              />
            ),
          },
        ]
      : []),
    {
      key: 'date',
      header: 'Date',
      sortable: true,
      sortValue: (c) => c.report_date,
      render: (c) => <span className="text-xs font-medium">{formatDateIST(c.report_date)}</span>,
    },
    {
      key: 'member',
      header: 'Member',
      render: (c) => (
        <span className="text-xs font-semibold text-[#172033]">
          {data.profiles.find((p) => p.id === c.member_id)?.full_name || 'Member'}
        </span>
      ),
    },
    {
      key: 'program',
      header: 'Program',
      render: (c) => (
        <span className="text-xs">{data.events.find((e) => e.id === c.event_id)?.name || 'Program'}</span>
      ),
    },
    {
      key: 'reported',
      header: 'Reported Count',
      render: (c) => <Badge tone="warning">{c.reported_count} reported</Badge>,
    },
    {
      key: 'verified',
      header: 'Verified Count',
      render: (c) => <Badge tone="success">{c.verified_count} verified</Badge>,
    },
    {
      key: 'individual_match',
      header: 'Individual Records (Same Day)',
      render: (c) => {
        const indCount = data.registrations.filter(
          (r) => r.member_id === c.member_id && r.event_id === c.event_id && r.registration_date === c.report_date
        ).length;
        return <span className="text-xs text-[#64748B]">{indCount} named records</span>;
      },
    },
    {
      key: 'approval',
      header: 'Status',
      render: (c) => (
        <Badge tone={getStatusBadgeTone(c.approval_status)} dot>
          {c.approval_status}
        </Badge>
      ),
    },
    ...(isManagement
      ? [
          {
            key: 'actions',
            header: 'Verify',
            render: (c: RegistrationCount) => (
              <div className="flex gap-1">
                <Button size="xs" variant="success" onClick={() => approveCount(c, true)}>
                  Approve
                </Button>
                <Button size="xs" variant="outline" onClick={() => approveCount(c, false)}>
                  Reject
                </Button>
                <button
                  type="button"
                  title="Delete count log"
                  onClick={() => setBulkDeleteState({ mode: 'daily_counts', ids: [c.id] })}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-[#EF4444] cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  const verifiedTotal =
    visibleRegistrations.filter((r) => r.status === 'verified').length +
    visibleCounts
      .filter((c) => c.approval_status === 'approved')
      .reduce((s, c) => s + c.verified_count, 0);
  const pendingTotal =
    visibleRegistrations.filter((r) => r.status === 'pending').length +
    visibleCounts
      .filter((c) => c.approval_status === 'pending')
      .reduce((s, c) => s + c.reported_count, 0);
  const reportedTotal =
    visibleRegistrations.filter((r) => r.status !== 'rejected' && r.status !== 'cancelled').length +
    visibleCounts
      .filter((c) => c.approval_status !== 'rejected')
      .reduce((s, c) => s + c.reported_count, 0);
  const pendingInCurrentTab =
    tab === 'individual'
      ? visibleRegistrations.filter((r) => r.status === 'pending').length
      : visibleCounts.filter((c) => c.approval_status === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">Student Registrations</h1>
          <p className="text-xs text-[#64748B]">
            Approved (Target Deducted): <strong className="text-[#16A36A]">{verifiedTotal}</strong> • Pending Admin
            Approval: <strong className="text-[#E9982F]">{pendingTotal}</strong> • Reported Total:{' '}
            <strong className="text-[#172033]">{reportedTotal}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isManagement && pendingInCurrentTab > 0 && (
            <Button
              variant="success"
              loading={verifyingAll}
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
              onClick={handleBulkVerifyPending}
            >
              Verify All Pending ({pendingInCurrentTab})
            </Button>
          )}
          <Button variant="accent" leftIcon={<Upload className="h-4 w-4" />} onClick={() => setUploadOpen(true)}>
            Upload Data Sheet
          </Button>
          <Button variant="outline" onClick={() => setAddCountOpen(true)}>
            + Log Daily Count
          </Button>
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAddStudentOpen(true)}>
            Add Student Record
          </Button>
        </div>
      </div>

      {/* Method Switcher */}
      <Card>
        <CardContent className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 py-3">
          <div className="grid grid-cols-2 sm:inline-flex rounded-xl bg-slate-100 p-1 text-xs w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setTab('individual')}
              className={`rounded-lg px-2.5 sm:px-3 py-1.5 font-medium cursor-pointer truncate ${
                tab === 'individual' ? 'bg-[#011E39] text-[#FEFEFE] shadow-2xs font-semibold' : 'text-[#64748B]'
              }`}
            >
              <span className="hidden sm:inline">Method A: Individual Student Records</span>
              <span className="sm:hidden">Students</span> ({visibleRegistrations.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('daily_counts')}
              className={`rounded-lg px-2.5 sm:px-3 py-1.5 font-medium cursor-pointer truncate ${
                tab === 'daily_counts' ? 'bg-[#011E39] text-[#FEFEFE] shadow-2xs font-semibold' : 'text-[#64748B]'
              }`}
            >
              <span className="hidden sm:inline">Method B: Daily Bulk Counts</span>
              <span className="sm:hidden">Bulk Counts</span> ({visibleCounts.length})
            </button>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
            <Select className="w-full sm:w-44 h-9 text-xs" value={eventFilter} onChange={(e) => setEventFilter(e.target.value)}>
              <option value="all">All Programs</option>
              {data.events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </Select>
            {tab === 'individual' && (
              <Select className="w-full sm:w-36 h-9 text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All Status</option>
                <option value="pending">Pending</option>
                <option value="verified">Verified</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Management Multi-Select & Select-All Delete Toolbar */}
      {isManagement && activeVisibleIds.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-2 font-semibold text-[#010B1C] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allCurrentSelected}
                onChange={toggleSelectAllCurrent}
                className="h-4 w-4 rounded border-slate-300 text-[#011E39] cursor-pointer"
              />
              <span>
                {allCurrentSelected
                  ? `All ${activeVisibleIds.length} Selected`
                  : `Select All (${activeVisibleIds.length})`}
              </span>
            </label>

            {visibleSelectedIds.length > 0 && (
              <>
                <Badge tone="primary">{visibleSelectedIds.length} selected</Badge>
                <button
                  type="button"
                  onClick={() => (tab === 'individual' ? setSelectedRegIds([]) : setSelectedCountIds([]))}
                  className="text-xs font-medium text-[#64748B] hover:text-[#010B1C] cursor-pointer"
                >
                  Clear selection
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {visibleSelectedIds.length > 0 && (
              <Button
                size="xs"
                variant="danger"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() => setBulkDeleteState({ mode: tab, ids: visibleSelectedIds })}
              >
                Delete Selected ({visibleSelectedIds.length})
              </Button>
            )}
            <Button
              size="xs"
              variant="outline"
              className="border-red-200 text-[#EF4444] hover:bg-red-50 hover:text-[#DC2626]"
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={() => {
                if (tab === 'individual') {
                  setSelectedRegIds(activeVisibleIds);
                } else {
                  setSelectedCountIds(activeVisibleIds);
                }
                setBulkDeleteState({ mode: tab, ids: activeVisibleIds });
              }}
            >
              Select All &amp; Delete ({activeVisibleIds.length})
            </Button>
          </div>
        </div>
      )}

      {tab === 'individual' ? (
        <DataTable
          data={visibleRegistrations}
          columns={individualCols}
          rowKey={(r) => r.id}
          searchPlaceholder="Search student name, email, or college..."
          searchFilter={(r, q) =>
            r.student_name.toLowerCase().includes(q) ||
            r.student_email.toLowerCase().includes(q) ||
            (r.college || '').toLowerCase().includes(q)
          }
          mobileRender={(r) => {
            const eventName = data.events.find((e) => e.id === r.event_id)?.name || 'Program';
            const memberName = data.profiles.find((p) => p.id === r.member_id)?.full_name || 'Member';
            const isSelected = selectedRegIds.includes(r.id);
            return (
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {isManagement && (
                      <input
                        type="checkbox"
                        aria-label={`Select ${r.student_name}`}
                        checked={isSelected}
                        onChange={() => toggleSelectItem(r.id)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#011E39] cursor-pointer shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#172033]">{r.student_name}</p>
                      <p className="truncate text-xs text-[#64748B]">{r.student_email}</p>
                    </div>
                  </div>
                  <Badge tone={getStatusBadgeTone(r.status)} dot>
                    {r.status}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#64748B]">
                  <span className="font-medium text-[#172033]">{eventName}</span>
                  {r.college && <span>{r.college}</span>}
                  {r.phone_number && <span className="font-mono">{r.phone_number}</span>}
                  <span>By {memberName}</span>
                  <span>{formatDateIST(r.registration_date)}</span>
                </div>
                {isManagement && (
                  <div className="flex items-center gap-2 pt-1">
                    {r.status !== 'verified' && (
                      <Button size="xs" variant="success" onClick={() => verifyRegistration(r, 'verified')}>
                        Verify
                      </Button>
                    )}
                    {r.status !== 'rejected' && (
                      <Button size="xs" variant="outline" onClick={() => verifyRegistration(r, 'rejected')}>
                        Reject
                      </Button>
                    )}
                    <Button
                      size="xs"
                      variant="ghost"
                      className="ml-auto text-[#EF4444] hover:bg-red-50"
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => setBulkDeleteState({ mode: 'individual', ids: [r.id] })}
                    >
                      Delete
                    </Button>
                  </div>
                )}
              </div>
            );
          }}
          emptyState={
            <EmptyState
              icon={<UserPlus className="h-6 w-6" />}
              title="No student registration records yet"
              description="Record individual student registrations with college and source details."
              action={<Button size="sm" onClick={() => setAddStudentOpen(true)}>Add Student Record</Button>}
            />
          }
        />
      ) : (
        <DataTable
          data={visibleCounts}
          columns={countCols}
          rowKey={(c) => c.id}
          mobileRender={(c) => {
            const eventName = data.events.find((e) => e.id === c.event_id)?.name || 'Program';
            const memberName = data.profiles.find((p) => p.id === c.member_id)?.full_name || 'Member';
            const isSelected = selectedCountIds.includes(c.id);
            return (
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {isManagement && (
                      <input
                        type="checkbox"
                        aria-label={`Select count log ${c.id}`}
                        checked={isSelected}
                        onChange={() => toggleSelectItem(c.id)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#011E39] cursor-pointer shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#172033]">{memberName}</p>
                      <p className="truncate text-xs text-[#64748B]">
                        {eventName} • {formatDateIST(c.report_date)}
                      </p>
                    </div>
                  </div>
                  <Badge tone={getStatusBadgeTone(c.approval_status)} dot>
                    {c.approval_status}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="warning">{c.reported_count} reported</Badge>
                  <Badge tone="success">{c.verified_count} verified</Badge>
                </div>
                {isManagement && (
                  <div className="flex items-center gap-2 pt-1">
                    <Button size="xs" variant="success" onClick={() => approveCount(c, true)}>
                      Approve
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => approveCount(c, false)}>
                      Reject
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      className="ml-auto text-[#EF4444] hover:bg-red-50"
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => setBulkDeleteState({ mode: 'daily_counts', ids: [c.id] })}
                    >
                      Delete
                    </Button>
                  </div>
                )}
              </div>
            );
          }}
          emptyState={
            <EmptyState
              icon={<UserPlus className="h-6 w-6" />}
              title="No daily count logs yet"
              description="Log daily registration totals when individual student details are unavailable."
              action={<Button size="sm" onClick={() => setAddCountOpen(true)}>Log Daily Count</Button>}
            />
          }
        />
      )}

      {/* Add Student Record Modal */}
      <Modal open={addStudentOpen} onClose={() => setAddStudentOpen(false)} title="Record Student Registration" size="md">
        <form onSubmit={studentForm.handleSubmit(handleAddStudent)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Program *</Label>
              <Select {...studentForm.register('event_id')}>
                <option value="">Select program...</option>
                {data.events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Student Name *</Label>
              <Input placeholder="Full name" {...studentForm.register('student_name')} />
            </div>
            <div>
              <Label>Student Email *</Label>
              <Input type="email" placeholder="student@college.edu" {...studentForm.register('student_email')} />
            </div>
            <div>
              <Label>Phone Number</Label>
              <Input placeholder="+91 ..." {...studentForm.register('phone_number')} />
            </div>
            <div>
              <Label>College</Label>
              <Input placeholder="Institution name" {...studentForm.register('college')} />
            </div>
            <div>
              <Label>Registration Date</Label>
              <Input type="date" {...studentForm.register('registration_date')} />
            </div>
            <div>
              <Label>Registration Source</Label>
              <Select {...studentForm.register('registration_source')}>
                {REGISTRATION_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAddStudentOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Registration
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Daily Count Modal */}
      <Modal open={addCountOpen} onClose={() => setAddCountOpen(false)} title="Log Daily Registration Count" size="sm">
        <form onSubmit={countForm.handleSubmit(handleAddBulkCount)} className="space-y-4">
          <div>
            <Label>Program *</Label>
            <Select {...countForm.register('event_id')}>
              <option value="">Select program...</option>
              {data.events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Date *</Label>
            <Input type="date" {...countForm.register('report_date')} />
          </div>
          <div>
            <Label>Reported Registration Count *</Label>
            <Input type="number" min={1} {...countForm.register('reported_count')} />
          </div>
          <div>
            <Label>Notes</Label>
            <Input placeholder="Optional source / campus note" {...countForm.register('notes')} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAddCountOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Submit Count
            </Button>
          </div>
        </form>
      </Modal>

      {/* Upload Registration Data Sheet Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          setParsedRows([]);
          setUploadFileName('');
        }}
        title="Upload Registration Data Sheet (.xlsx / .csv)"
        description="Uploaded student registrations stay Pending until Admin approves them. Upon approval, the count is deducted from the member's remaining target."
        size="lg"
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-[#FCA622]/40 bg-[#FCA622]/8 p-3.5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-[#011E39]">
                <FileSpreadsheet className="h-4 w-4 text-[#E9982F]" />
                <span>Expected Spreadsheet Columns</span>
              </div>
              <Button size="xs" variant="outline" leftIcon={<Download className="h-3.5 w-3.5" />} onClick={handleDownloadSample}>
                Download Sample (.xlsx)
              </Button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-lg bg-white px-2.5 py-1.5 border border-slate-200">
                <p className="font-semibold text-[#172033]">Student Name</p>
                <p className="text-[10px] text-[#64748B]">Required</p>
              </div>
              <div className="rounded-lg bg-white px-2.5 py-1.5 border border-slate-200">
                <p className="font-semibold text-[#172033]">Student Email</p>
                <p className="text-[10px] text-[#64748B]">Recommended (unique)</p>
              </div>
              <div className="rounded-lg bg-white px-2.5 py-1.5 border border-slate-200">
                <p className="font-semibold text-[#172033]">Phone Number</p>
                <p className="text-[10px] text-[#64748B]">Optional / Contact</p>
              </div>
              <div className="rounded-lg bg-white px-2.5 py-1.5 border border-slate-200">
                <p className="font-semibold text-[#172033]">College</p>
                <p className="text-[10px] text-[#64748B]">Optional campus</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Program *</Label>
              <Select value={uploadEventId} onChange={(e) => setUploadEventId(e.target.value)}>
                <option value="">Select program...</option>
                {data.events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Registration Date *</Label>
              <Input type="date" value={uploadDate} onChange={(e) => setUploadDate(e.target.value)} />
            </div>
            {isManagement && (
              <div>
                <Label>Attribute to Member (Optional)</Label>
                <Select value={uploadMemberId} onChange={(e) => setUploadMemberId(e.target.value)}>
                  <option value="">Myself ({profile?.full_name})</option>
                  {data.profiles
                    .filter((p) => p.role === 'member' && p.status === 'active')
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name} ({m.employee_id || m.department})
                      </option>
                    ))}
                </Select>
              </div>
            )}
            <div>
              <Label>Source</Label>
              <Select value={uploadSource} onChange={(e) => setUploadSource(e.target.value)}>
                <option value="Sheet Upload">Sheet Upload</option>
                {REGISTRATION_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label>Select Excel (.xlsx / .xls) or CSV File *</Label>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleSheetFileChange}
              className="mt-1 block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-[#172033] file:mr-3 file:rounded-lg file:border-0 file:bg-[#011E39] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#182A3A] cursor-pointer"
            />
            {uploadFileName && (
              <p className="mt-1 text-xs text-[#64748B]">
                Loaded <strong>{uploadFileName}</strong> — <strong>{parsedRows.length}</strong> valid student row(s) ready
              </p>
            )}
          </div>

          {parsedRows.length > 0 && (
            <div className="max-h-44 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-100 text-[#172033]">
                  <tr>
                    <th className="px-3 py-2">Student Name</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">Phone</th>
                    <th className="px-3 py-2">College</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parsedRows.slice(0, 8).map((row, idx) => (
                    <tr key={`${row.student_email}-${idx}`}>
                      <td className="px-3 py-1.5 font-medium text-[#172033]">{row.student_name}</td>
                      <td className="px-3 py-1.5 text-[#64748B]">{row.student_email}</td>
                      <td className="px-3 py-1.5 font-mono text-[#64748B]">{row.phone_number || '—'}</td>
                      <td className="px-3 py-1.5 text-[#64748B]">{row.college || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {parsedRows.length > 8 && (
                <p className="border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] text-[#64748B]">
                  Showing first 8 of {parsedRows.length} rows
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setUploadOpen(false);
                setParsedRows([]);
                setUploadFileName('');
              }}
            >
              Cancel
            </Button>
            <Button variant="accent" loading={uploading} onClick={handleImportSheet}>
              Upload {parsedRows.length > 0 ? `${parsedRows.length} Registrations` : 'Sheet'}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(bulkDeleteState && bulkDeleteState.ids.length > 0)}
        onClose={() => setBulkDeleteState(null)}
        onConfirm={handleConfirmBulkDelete}
        loading={deletingBulk}
        title={`Delete ${bulkDeleteState?.ids.length || 0} ${
          bulkDeleteState?.mode === 'individual' ? 'Registration(s)' : 'Daily Count Log(s)'
        }`}
        description={`Permanently remove ${bulkDeleteState?.ids.length || 0} selected ${
          bulkDeleteState?.mode === 'individual' ? 'student registration record(s)' : 'daily count log(s)'
        }? This action cannot be undone.`}
        confirmLabel={`Delete ${bulkDeleteState?.ids.length || 0} Record(s)`}
      />
    </div>
  );
}
