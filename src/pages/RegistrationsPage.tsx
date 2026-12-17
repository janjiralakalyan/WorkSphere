import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2, Plus, UserPlus, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { REGISTRATION_SOURCES } from '@/constants/app';
import type { Registration, RegistrationCount, RegistrationStatus } from '@/types/database';
import { formatDateIST, getTodayIST } from '@/utils/ist';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, getStatusBadgeTone } from '@/components/ui/Badge';
import { Input, Label, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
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
  const [saving, setSaving] = useState(false);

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
    if (searchParams.get('action') === 'add') {
      setAddStudentOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams]);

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
    toast.success(approved ? 'Count verified & approved' : 'Count rejected');
    invalidate();
  };

  if (isLoading || !data) return <TableSkeleton rows={6} />;

  const individualCols: ColumnDef<Registration>[] = [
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
              </div>
            ),
          },
        ]
      : []),
  ];

  const countCols: ColumnDef<RegistrationCount>[] = [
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
  const reportedTotal =
    visibleRegistrations.filter((r) => r.status !== 'rejected' && r.status !== 'cancelled').length +
    visibleCounts
      .filter((c) => c.approval_status !== 'rejected')
      .reduce((s, c) => s + c.reported_count, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">Student Registrations</h1>
          <p className="text-xs text-[#64748B]">
            Verified: <strong className="text-[#16A36A]">{verifiedTotal}</strong> • Reported Total:{' '}
            <strong className="text-[#172033]">{reportedTotal}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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
            return (
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#172033]">{r.student_name}</p>
                    <p className="truncate text-xs text-[#64748B]">{r.student_email}</p>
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
            return (
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#172033]">{memberName}</p>
                    <p className="truncate text-xs text-[#64748B]">
                      {eventName} • {formatDateIST(c.report_date)}
                    </p>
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
    </div>
  );
}
