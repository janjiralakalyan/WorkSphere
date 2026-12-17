import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  CalendarClock,
  CheckCircle2,
  Download,
  History,
  MessageCircle,
  Phone,
  PhoneCall,
  Plus,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/services/worksphere';
import { REGISTRATION_SOURCES } from '@/constants/app';
import type { FollowUpLogEntry, FollowUpStatus, StudentContacted } from '@/types/database';
import { formatDateIST, formatDateTimeIST, getTodayIST } from '@/utils/ist';
import { exportToCSV } from '@/utils/export';
import { Card, CardContent } from '@/components/ui/Card';
import { StatCard } from '@/components/ui/StatCard';
import { Button } from '@/components/ui/Button';
import { Badge, getStatusBadgeTone } from '@/components/ui/Badge';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListSkeleton } from '@/components/ui/LoadingState';

const STATUS_LABELS: Record<FollowUpStatus, string> = {
  contacted: 'Contacted',
  interested: 'Interested',
  follow_up_needed: 'Follow-up Needed',
  callback_scheduled: 'Callback Scheduled',
  not_interested: 'Not Interested',
  registered: 'Registration Success',
};

const addStudentSchema = z.object({
  event_id: z.string().min(1, 'Select a program'),
  student_name: z.string().min(2, 'Student name is required'),
  phone_number: z.string().min(7, 'Valid contact number is required'),
  college: z.string().optional(),
  student_email: z.string().email('Enter a valid email').optional().or(z.literal('')),
  contacted_date: z.string().min(1),
  follow_up_status: z.enum([
    'contacted',
    'interested',
    'follow_up_needed',
    'callback_scheduled',
    'not_interested',
  ]),
  next_follow_up_date: z.string().optional(),
  notes: z.string().optional(),
});

type AddStudentValues = z.infer<typeof addStudentSchema>;

function cleanPhoneDigits(phone: string) {
  return phone.replace(/[^\d]/g, '');
}

function formatWhatsAppPhone(phone: string) {
  const digits = cleanPhoneDigits(phone);
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function buildWhatsAppUrl(studentName: string, phone: string, programName: string) {
  const waPhone = formatWhatsAppPhone(phone);
  const text = `Hi ${studentName}, following up from our team regarding your registration confirmation for ${programName}. Please let us know if you need any help completing your registration!`;
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
}

export function StudentsContactedPage() {
  const { profile, isManagement } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const [query, setQuery] = useState('');
  const [filterEvent, setFilterEvent] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterMember, setFilterMember] = useState('all');
  const [filterTeam, setFilterTeam] = useState('all');
  const [filterDate, setFilterDate] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [followUpTarget, setFollowUpTarget] = useState<StudentContacted | null>(null);
  const [followUpChannel, setFollowUpChannel] = useState<'call' | 'whatsapp' | 'note'>('call');
  const [followUpStatus, setFollowUpStatus] = useState<FollowUpStatus>('follow_up_needed');
  const [followUpNextDate, setFollowUpNextDate] = useState('');
  const [followUpNote, setFollowUpNote] = useState('');

  const [confirmTarget, setConfirmTarget] = useState<StudentContacted | null>(null);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [confirmSource, setConfirmSource] = useState<string>('Direct Outreach');
  const [confirmNotes, setConfirmNotes] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<StudentContacted | null>(null);
  const [saving, setSaving] = useState(false);

  const today = getTodayIST();

  const addForm = useForm<AddStudentValues>({
    resolver: zodResolver(addStudentSchema),
    defaultValues: {
      event_id: '',
      student_name: '',
      phone_number: '',
      college: '',
      student_email: '',
      contacted_date: today,
      follow_up_status: 'contacted',
      next_follow_up_date: '',
      notes: '',
    },
  });

  useEffect(() => {
    if (searchParams.get('action') === 'add') {
      setAddOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const availableEvents = useMemo(() => {
    if (!data) return [];
    if (isManagement || !profile) return data.events;
    const myTeamIds = new Set(
      data.teamMembers.filter((tm) => tm.member_id === profile.id).map((tm) => tm.team_id)
    );
    const assigned = data.events.filter((ev) =>
      data.eventAssignments.some(
        (ea) =>
          ea.event_id === ev.id &&
          (ea.member_id === profile.id || (ea.team_id && myTeamIds.has(ea.team_id)))
      )
    );
    return assigned.length > 0 ? assigned : data.events;
  }, [data, isManagement, profile]);

  useEffect(() => {
    if (addOpen && availableEvents.length > 0 && !addForm.getValues('event_id')) {
      const activeEv = availableEvents.find((e) => e.status === 'active') || availableEvents[0];
      if (activeEv) addForm.setValue('event_id', activeEv.id);
    }
  }, [addOpen, availableEvents, addForm]);

  const visibleLeads = useMemo(() => {
    if (!data) return [];
    let list = data.studentsContacted;
    if (!isManagement && profile) {
      list = list.filter((s) => s.member_id === profile.id);
    }
    return list.filter((s) => {
      if (filterEvent !== 'all' && s.event_id !== filterEvent) return false;
      if (filterStatus !== 'all' && s.follow_up_status !== filterStatus) return false;
      if (filterMember !== 'all' && s.member_id !== filterMember) return false;
      if (filterDate && s.contacted_date !== filterDate) return false;
      if (filterTeam !== 'all') {
        const inTeam = data.teamMembers.some(
          (tm) => tm.team_id === filterTeam && tm.member_id === s.member_id
        );
        if (!inTeam) return false;
      }
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          s.student_name.toLowerCase().includes(q) ||
          s.phone_number.toLowerCase().includes(q) ||
          (s.college || '').toLowerCase().includes(q) ||
          (s.student_email || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, isManagement, profile, filterEvent, filterStatus, filterMember, filterTeam, filterDate, query]);

  const stats = useMemo(() => {
    const total = visibleLeads.length;
    const contactedToday = visibleLeads.filter((s) => s.contacted_date === today).length;
    const pendingFollowUp = visibleLeads.filter(
      (s) => s.follow_up_status !== 'registered' && s.follow_up_status !== 'not_interested'
    ).length;
    const registered = visibleLeads.filter((s) => s.follow_up_status === 'registered').length;
    const conversion = total > 0 ? Math.round((registered / total) * 100) : 0;
    return { total, contactedToday, pendingFollowUp, registered, conversion };
  }, [visibleLeads, today]);

  const handleAddStudent = async (values: AddStudentValues) => {
    if (!profile) return;
    setSaving(true);
    try {
      const firstHistory: FollowUpLogEntry = {
        timestamp: new Date().toISOString(),
        channel: 'call',
        status: values.follow_up_status,
        note: values.notes?.trim() || 'Initial student outreach logged',
        by: profile.full_name,
      };

      const { error } = await supabase.from('students_contacted').insert({
        member_id: profile.id,
        event_id: values.event_id,
        student_name: values.student_name.trim(),
        phone_number: values.phone_number.trim(),
        college: values.college?.trim() || null,
        student_email: values.student_email?.trim().toLowerCase() || null,
        contacted_date: values.contacted_date,
        follow_up_status: values.follow_up_status,
        contact_attempts: 1,
        next_follow_up_date: values.next_follow_up_date || null,
        notes: values.notes?.trim() || null,
        follow_up_history: [firstHistory],
      });
      if (error) throw error;

      toast.success(`Added ${values.student_name} to Students Contacted`);
      setAddOpen(false);
      addForm.reset({
        event_id: values.event_id,
        student_name: '',
        phone_number: '',
        college: '',
        student_email: '',
        contacted_date: today,
        follow_up_status: 'contacted',
        next_follow_up_date: '',
        notes: '',
      });
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save contacted student');
    } finally {
      setSaving(false);
    }
  };

  const openFollowUpModal = (
    student: StudentContacted,
    channel: 'call' | 'whatsapp' | 'note' = 'call'
  ) => {
    setFollowUpTarget(student);
    setFollowUpChannel(channel);
    setFollowUpStatus(
      student.follow_up_status === 'registered' ? 'interested' : student.follow_up_status
    );
    setFollowUpNextDate(student.next_follow_up_date || '');
    setFollowUpNote('');
  };

  const handleSaveFollowUp = async () => {
    if (!followUpTarget || !profile) return;
    setSaving(true);
    try {
      const entry: FollowUpLogEntry = {
        timestamp: new Date().toISOString(),
        channel: followUpChannel,
        status: followUpStatus,
        note:
          followUpNote.trim() ||
          `Contacted via ${followUpChannel === 'whatsapp' ? 'WhatsApp' : followUpChannel} — status: ${STATUS_LABELS[followUpStatus]}`,
        by: profile.full_name,
      };

      const nextHistory = [entry, ...(followUpTarget.follow_up_history || [])];

      const { error } = await supabase
        .from('students_contacted')
        .update({
          follow_up_status: followUpStatus,
          contact_attempts: (followUpTarget.contact_attempts || 1) + 1,
          last_contacted_at: new Date().toISOString(),
          next_follow_up_date: followUpNextDate || null,
          notes: followUpNote.trim() || followUpTarget.notes,
          follow_up_history: nextHistory,
        })
        .eq('id', followUpTarget.id);

      if (error) throw error;

      toast.success(`Follow-up updated for ${followUpTarget.student_name}`);
      setFollowUpTarget(null);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update follow-up');
    } finally {
      setSaving(false);
    }
  };

  const openRegistrationSuccessModal = (student: StudentContacted) => {
    setConfirmTarget(student);
    setConfirmEmail(student.student_email || '');
    setConfirmSource('Direct Outreach');
    setConfirmNotes(student.notes || '');
  };

  const handleConfirmRegistration = async () => {
    if (!confirmTarget || !profile) return;
    const cleanEmail = confirmEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.error('Enter the student’s valid email address to confirm registration');
      return;
    }

    setSaving(true);
    try {
      // Create registration record (or link existing if already recorded for this event + email)
      let regId = confirmTarget.registration_id;
      if (!regId) {
        const regPayload: Record<string, unknown> = {
          event_id: confirmTarget.event_id,
          member_id: confirmTarget.member_id,
          student_name: confirmTarget.student_name,
          student_email: cleanEmail,
          phone_number: confirmTarget.phone_number,
          college: confirmTarget.college || null,
          registration_date: today,
          registration_source: confirmSource,
          status: isManagement ? 'verified' : 'pending',
          notes: confirmNotes.trim() || 'Confirmed from Students Contacted outreach',
        };
        if (isManagement) {
          regPayload.verified_by = profile.id;
          regPayload.verified_at = new Date().toISOString();
        }

        const { data: createdReg, error: regErr } = await supabase
          .from('registrations')
          .insert(regPayload)
          .select('id')
          .single();

        if (regErr) {
          if (regErr.message.toLowerCase().includes('unique')) {
            throw new Error('This student email is already registered for this program.');
          }
          throw regErr;
        }
        regId = createdReg.id;
      }

      const entry: FollowUpLogEntry = {
        timestamp: new Date().toISOString(),
        channel: 'registration',
        status: 'registered',
        note: `Registration confirmed (${cleanEmail})`,
        by: profile.full_name,
      };

      const { error: updErr } = await supabase
        .from('students_contacted')
        .update({
          student_email: cleanEmail,
          follow_up_status: 'registered',
          registration_id: regId,
          last_contacted_at: new Date().toISOString(),
          follow_up_history: [entry, ...(confirmTarget.follow_up_history || [])],
        })
        .eq('id', confirmTarget.id);

      if (updErr) throw updErr;

      await logActivity('student_registration_confirmed', 'students_contacted', confirmTarget.id, {
        student_name: confirmTarget.student_name,
        registration_id: regId,
      });

      toast.success(`${confirmTarget.student_name} moved to Confirmed Registrations!`);
      setConfirmTarget(null);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to confirm registration');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from('students_contacted').delete().eq('id', deleteTarget.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Contact record removed');
    setDeleteTarget(null);
    invalidate();
  };

  const handleExport = () => {
    if (!data) return;
    const rows = visibleLeads.map((s) => ({
      ContactedDate: s.contacted_date,
      StudentName: s.student_name,
      Phone: s.phone_number,
      Email: s.student_email || '—',
      College: s.college || '—',
      Program: data.events.find((e) => e.id === s.event_id)?.name || 'Program',
      MarketingMember: data.profiles.find((p) => p.id === s.member_id)?.full_name || 'Member',
      Status: STATUS_LABELS[s.follow_up_status],
      ContactAttempts: s.contact_attempts,
      NextFollowUp: s.next_follow_up_date || '—',
      Notes: s.notes || '',
    }));
    exportToCSV(rows, `worksphere-students-contacted-${today}.csv`);
  };

  if (isLoading || !data) return <ListSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">
            {isManagement ? 'Students Contacted & Outreach Pipeline' : 'Students Contacted & Follow-Ups'}
          </h1>
          <p className="text-xs text-[#64748B]">
            Log students contacted today, reach out directly via Call or WhatsApp, update follow-up results, and confirm registrations.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {visibleLeads.length > 0 && (
            <Button variant="outline" leftIcon={<Download className="h-4 w-4" />} onClick={handleExport}>
              Export CSV
            </Button>
          )}
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAddOpen(true)}>
            Add Contacted Student
          </Button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label="Total Contacted"
          value={stats.total}
          sublabel={`${stats.contactedToday} logged today`}
          icon={<PhoneCall className="h-5 w-5" />}
          tone="primary"
        />
        <StatCard
          label="Pending Follow-Ups"
          value={stats.pendingFollowUp}
          sublabel="Active leads in pipeline"
          icon={<CalendarClock className="h-5 w-5" />}
          tone="warning"
        />
        <StatCard
          label="Registration Success"
          value={stats.registered}
          sublabel="Confirmed from outreach"
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="Conversion Rate"
          value={`${stats.conversion}%`}
          sublabel="Contacted → Registered"
          icon={<UserCheck className="h-5 w-5" />}
          tone="neutral"
        />
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3 py-3.5">
          <div className="relative col-span-2 w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, phone, college..."
              className="pl-9 h-9 text-xs"
            />
          </div>

          <Select className="w-full sm:w-40 h-9 text-xs" value={filterEvent} onChange={(e) => setFilterEvent(e.target.value)}>
            <option value="all">All Programs</option>
            {data.events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name}
              </option>
            ))}
          </Select>

          <Select className="w-full sm:w-40 h-9 text-xs" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="all">All Statuses</option>
            {(Object.keys(STATUS_LABELS) as FollowUpStatus[]).map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st]}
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

          <Input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="w-full sm:w-38 h-9 text-xs"
          />

          {(query || filterEvent !== 'all' || filterStatus !== 'all' || filterMember !== 'all' || filterTeam !== 'all' || filterDate) && (
            <Button
              size="xs"
              variant="ghost"
              className="col-span-2 sm:col-span-1 justify-center"
              onClick={() => {
                setQuery('');
                setFilterEvent('all');
                setFilterStatus('all');
                setFilterMember('all');
                setFilterTeam('all');
                setFilterDate('');
              }}
            >
              Reset
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Contacted Students List */}
      {visibleLeads.length === 0 ? (
        <EmptyState
          icon={<PhoneCall className="h-6 w-6" />}
          title="No contacted students logged yet"
          description="Add details of students you contacted today so you can follow up via Call or WhatsApp and convert them to confirmed registrations."
          action={
            <Button size="sm" onClick={() => setAddOpen(true)}>
              + Add Contacted Student
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {visibleLeads.map((student) => {
            const ev = data.events.find((e) => e.id === student.event_id);
            const owner = data.profiles.find((p) => p.id === student.member_id);
            const isRegistered = student.follow_up_status === 'registered';
            const cleanTel = cleanPhoneDigits(student.phone_number);
            const waUrl = buildWhatsAppUrl(
              student.student_name,
              student.phone_number,
              ev?.name || 'our program'
            );

            return (
              <Card key={student.id} className="hover:border-[#E9982F]/50 transition-colors">
                <CardContent className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 py-4">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#172033]">{student.student_name}</span>
                      <Badge tone={getStatusBadgeTone(student.follow_up_status)} dot>
                        {STATUS_LABELS[student.follow_up_status]}
                      </Badge>
                      <Badge tone="purple">{ev?.name || 'Program'}</Badge>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {student.contact_attempts} {student.contact_attempts === 1 ? 'contact' : 'contacts'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64748B]">
                      <span className="font-mono font-medium text-[#172033]">{student.phone_number}</span>
                      {student.college && <span>College: <strong className="text-[#172033]">{student.college}</strong></span>}
                      {student.student_email && <span>Email: {student.student_email}</span>}
                      {isManagement && (
                        <span>
                          By: <strong className="text-[#011E39]">{owner?.full_name || 'Member'}</strong>
                          {owner?.employee_id ? ` (${owner.employee_id})` : ''}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#64748B]">
                      <span>Contacted: {formatDateIST(student.contacted_date)}</span>
                      <span>Last outreach: {formatDateTimeIST(student.last_contacted_at)}</span>
                      {student.next_follow_up_date && !isRegistered && (
                        <span className="font-medium text-amber-700">
                          Next Follow-up: {formatDateIST(student.next_follow_up_date)}
                        </span>
                      )}
                    </div>

                    {student.notes && (
                      <p className="text-xs text-slate-700 bg-slate-50 rounded-lg px-3 py-1.5 mt-1">
                        {student.notes}
                      </p>
                    )}
                  </div>

                  {/* Direct Call, WhatsApp, Follow-Up & Registration Success Actions */}
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                    <a
                      href={`tel:${cleanTel}`}
                      onClick={() => openFollowUpModal(student, 'call')}
                      className="inline-flex h-8.5 sm:h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#010B1C] hover:border-[#E9982F] hover:text-[#011E39] transition-colors"
                      title="Call student & log result"
                    >
                      <Phone className="h-3.5 w-3.5 text-[#E9982F]" />
                      Call
                    </a>

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => openFollowUpModal(student, 'whatsapp')}
                      className="inline-flex h-8.5 sm:h-8 items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-medium text-emerald-700 hover:bg-emerald-100 transition-colors"
                      title="Send WhatsApp confirmation message & log result"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp
                    </a>

                    <Button
                      size="sm"
                      variant="outline"
                      leftIcon={<History className="h-3.5 w-3.5" />}
                      onClick={() => openFollowUpModal(student, 'note')}
                      className="justify-center"
                    >
                      Update Result
                    </Button>

                    {!isRegistered ? (
                      <Button
                        size="sm"
                        variant="success"
                        leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                        onClick={() => openRegistrationSuccessModal(student)}
                        className="justify-center"
                      >
                        Registered
                      </Button>
                    ) : (
                      <div className="flex items-center justify-center sm:justify-start">
                        <Badge tone="success">Confirmed</Badge>
                      </div>
                    )}

                    {(isManagement || student.member_id === profile?.id) && (
                      <button
                        type="button"
                        title="Delete record"
                        onClick={() => setDeleteTarget(student)}
                        className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 rounded-lg p-1.5 text-xs text-slate-400 hover:bg-red-50 hover:text-[#EF4444] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span className="sm:hidden">Delete</span>
                      </button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add Contacted Student Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Contacted Student"
        description="Log student details from today's outreach so you can follow up and confirm their registration."
        size="md"
      >
        <form onSubmit={addForm.handleSubmit(handleAddStudent)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Program *</Label>
              <Select {...addForm.register('event_id')}>
                <option value="">Select program...</option>
                {availableEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </Select>
              {addForm.formState.errors.event_id && (
                <p className="mt-1 text-xs text-[#EF4444]">{addForm.formState.errors.event_id.message}</p>
              )}
            </div>

            <div>
              <Label>Student Name *</Label>
              <Input placeholder="Full name" {...addForm.register('student_name')} />
              {addForm.formState.errors.student_name && (
                <p className="mt-1 text-xs text-[#EF4444]">{addForm.formState.errors.student_name.message}</p>
              )}
            </div>

            <div>
              <Label>Contact Number *</Label>
              <Input placeholder="+91 98765 43210" {...addForm.register('phone_number')} />
              {addForm.formState.errors.phone_number && (
                <p className="mt-1 text-xs text-[#EF4444]">{addForm.formState.errors.phone_number.message}</p>
              )}
            </div>

            <div>
              <Label>College Name</Label>
              <Input placeholder="e.g. JNTU Hyderabad" {...addForm.register('college')} />
            </div>

            <div>
              <Label>Student Email (Optional)</Label>
              <Input type="email" placeholder="student@college.edu" {...addForm.register('student_email')} />
            </div>

            <div>
              <Label>Contacted Date</Label>
              <Input type="date" {...addForm.register('contacted_date')} />
            </div>

            <div>
              <Label>Initial Response / Status</Label>
              <Select {...addForm.register('follow_up_status')}>
                <option value="contacted">Contacted</option>
                <option value="interested">Interested</option>
                <option value="follow_up_needed">Follow-up Needed</option>
                <option value="callback_scheduled">Callback Scheduled</option>
                <option value="not_interested">Not Interested</option>
              </Select>
            </div>

            <div className="sm:col-span-2">
              <Label>Next Follow-Up Date (Optional)</Label>
              <Input type="date" {...addForm.register('next_follow_up_date')} />
            </div>

            <div className="sm:col-span-2">
              <Label>Call / Outreach Notes</Label>
              <Textarea
                rows={2}
                placeholder="Student asked for brochure on WhatsApp, call back tomorrow evening..."
                {...addForm.register('notes')}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Student Contact
            </Button>
          </div>
        </form>
      </Modal>

      {/* Follow-Up / Repeated Contact Update Modal */}
      <Modal
        open={Boolean(followUpTarget)}
        onClose={() => setFollowUpTarget(null)}
        title={`Follow-Up & History — ${followUpTarget?.student_name}`}
        description={
          followUpTarget
            ? `${followUpTarget.phone_number} • ${followUpTarget.college || 'No college'} • ${followUpTarget.contact_attempts} attempt(s)`
            : undefined
        }
        size="lg"
      >
        {followUpTarget && (
          <div className="space-y-5">
            {/* Quick Call / WhatsApp Bar inside modal */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3 border border-slate-200">
              <span className="text-xs font-medium text-[#64748B] mr-auto">Quick Reach Out:</span>
              <a
                href={`tel:${cleanPhoneDigits(followUpTarget.phone_number)}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#010B1C] hover:border-[#E9982F]"
              >
                <Phone className="h-3.5 w-3.5 text-[#E9982F]" /> Call Now
              </a>
              <a
                href={buildWhatsAppUrl(
                  followUpTarget.student_name,
                  followUpTarget.phone_number,
                  data.events.find((e) => e.id === followUpTarget.event_id)?.name || 'our program'
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp Message
              </a>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <Label>Contact Channel</Label>
                <Select
                  value={followUpChannel}
                  onChange={(e) => setFollowUpChannel(e.target.value as 'call' | 'whatsapp' | 'note')}
                >
                  <option value="call">Phone Call</option>
                  <option value="whatsapp">WhatsApp Message</option>
                  <option value="note">Follow-Up Note</option>
                </Select>
              </div>
              <div>
                <Label>Updated Result / Status</Label>
                <Select
                  value={followUpStatus}
                  onChange={(e) => setFollowUpStatus(e.target.value as FollowUpStatus)}
                >
                  <option value="contacted">Contacted</option>
                  <option value="interested">Interested</option>
                  <option value="follow_up_needed">Follow-up Needed</option>
                  <option value="callback_scheduled">Callback Scheduled</option>
                  <option value="not_interested">Not Interested</option>
                </Select>
              </div>
              <div>
                <Label>Next Follow-Up Date</Label>
                <Input
                  type="date"
                  value={followUpNextDate}
                  onChange={(e) => setFollowUpNextDate(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label>Outcome / Conversation Notes</Label>
              <Textarea
                rows={2}
                placeholder="e.g. Sent registration link on WhatsApp, student confirmed they will pay/register tonight."
                value={followUpNote}
                onChange={(e) => setFollowUpNote(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-slate-100">
              {followUpTarget.follow_up_status !== 'registered' ? (
                <Button
                  variant="success"
                  size="sm"
                  leftIcon={<CheckCircle2 className="h-4 w-4" />}
                  onClick={() => {
                    const target = followUpTarget;
                    setFollowUpTarget(null);
                    openRegistrationSuccessModal(target);
                  }}
                >
                  Mark Registration Success
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setFollowUpTarget(null)}>
                  Cancel
                </Button>
                <Button onClick={handleSaveFollowUp} loading={saving}>
                  Save Follow-Up Result
                </Button>
              </div>
            </div>

            {/* Chronological Outreach History */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <p className="text-xs font-semibold text-[#172033]">
                Contact History ({(followUpTarget.follow_up_history || []).length})
              </p>
              <div className="max-h-48 overflow-y-auto space-y-2">
                {(followUpTarget.follow_up_history || []).length === 0 ? (
                  <p className="text-xs text-[#64748B]">No outreach history logged yet.</p>
                ) : (
                  (followUpTarget.follow_up_history || []).map((entry, idx) => (
                    <div key={idx} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                        <div className="flex items-center gap-1.5">
                          <Badge tone={getStatusBadgeTone(entry.status)}>
                            {entry.channel.toUpperCase()} • {STATUS_LABELS[entry.status] || entry.status}
                          </Badge>
                          <span className="font-medium text-[#172033]">{entry.by}</span>
                        </div>
                        <span>{formatDateTimeIST(entry.timestamp)}</span>
                      </div>
                      <p className="mt-1 text-slate-700">{entry.note}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Registration Success Confirmation Modal */}
      <Modal
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        title="Confirm Registration Success"
        description="Move this student into official Program Registrations."
        size="sm"
      >
        {confirmTarget && (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs space-y-1">
              <p className="font-bold text-[#172033]">{confirmTarget.student_name}</p>
              <p className="text-[#64748B]">
                {confirmTarget.phone_number} • {confirmTarget.college || 'College not specified'}
              </p>
              <p className="text-emerald-700 font-medium">
                Program: {data.events.find((e) => e.id === confirmTarget.event_id)?.name}
              </p>
            </div>

            <div>
              <Label>Student Email Address *</Label>
              <Input
                type="email"
                placeholder="student@college.edu"
                value={confirmEmail}
                onChange={(e) => setConfirmEmail(e.target.value)}
              />
            </div>

            <div>
              <Label>Registration Source</Label>
              <Select value={confirmSource} onChange={(e) => setConfirmSource(e.target.value)}>
                {REGISTRATION_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Confirmation Note (Optional)</Label>
              <Input
                placeholder="Payment / form confirmation details..."
                value={confirmNotes}
                onChange={(e) => setConfirmNotes(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmTarget(null)}>
                Cancel
              </Button>
              <Button variant="success" onClick={handleConfirmRegistration} loading={saving}>
                Confirm Registration
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Contacted Student"
        description={`Remove "${deleteTarget?.student_name}" from Students Contacted?`}
        confirmLabel="Delete"
      />
    </div>
  );
}
