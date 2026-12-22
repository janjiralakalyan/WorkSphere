import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Building2,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  History,
  MessageCircle,
  Phone,
  PhoneCall,
  Plus,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/services/worksphere';
import type { LeadCallLogEntry, LeadCallStatus, StudentLead } from '@/types/database';
import { formatDateIST, formatDateTimeIST, getISTParts, getTodayIST } from '@/utils/ist';
import { exportToCSV, exportToExcel } from '@/utils/export';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { StatCard } from '@/components/ui/StatCard';
import { Button } from '@/components/ui/Button';
import { Badge, getStatusBadgeTone } from '@/components/ui/Badge';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListSkeleton } from '@/components/ui/LoadingState';

const CALL_STATUS_LABELS: Record<LeadCallStatus, string> = {
  not_called: 'Not Called',
  called: 'Called',
  interested: 'Interested',
  follow_up: 'Follow-up Needed',
  callback_scheduled: 'Callback Scheduled',
  not_interested: 'Not Interested',
  registered: 'Registered',
  unreachable: 'Unreachable',
};

const QUICK_STATUS_OPTIONS: LeadCallStatus[] = [
  'called',
  'interested',
  'follow_up',
  'callback_scheduled',
  'registered',
  'not_interested',
  'unreachable',
];

interface ParsedLeadRow {
  college_name: string;
  student_name: string;
  contact_number: string;
}

function cleanPhoneDigits(phone: string) {
  return phone.replace(/[^\d]/g, '');
}

function formatTelHref(phone: string) {
  const trimmed = phone.trim();
  const digits = cleanPhoneDigits(trimmed);
  if (trimmed.startsWith('+')) return `tel:+${digits}`;
  if (digits.length === 10) return `tel:+91${digits}`;
  return `tel:${digits}`;
}

function formatWhatsAppPhone(phone: string) {
  const digits = cleanPhoneDigits(phone);
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function buildWhatsAppUrl(lead: StudentLead, programName?: string) {
  const waPhone = formatWhatsAppPhone(lead.contact_number);
  const progText = programName ? ` regarding ${programName}` : '';
  const text = `Hi ${lead.student_name} (${lead.college_name}), reaching out from Student Forge${progText}. Let us know a good time to connect!`;
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
}

function normalizeHeaderKey(key: string) {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pickField(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const [k, v] of entries) {
    const norm = normalizeHeaderKey(k);
    if (candidates.includes(norm)) {
      return String(v ?? '').trim();
    }
  }
  return '';
}

export function StudentDataPage() {
  const { profile, isManagement } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [collegeFilter, setCollegeFilter] = useState<string>('all');
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');
  const [showTractionPanel, setShowTractionPanel] = useState(false);

  // Upload Excel Modal state (Admin / PL)
  const [uploadOpen, setUploadOpen] = useState(false);
  const [batchName, setBatchName] = useState('');
  const [uploadEventId, setUploadEventId] = useState('');
  const [assignMode, setAssignMode] = useState<'pool' | 'round_robin' | 'single'>('pool');
  const [assignSingleId, setAssignSingleId] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedLeadRow[]>([]);
  const [skippedCount, setSkippedCount] = useState(0);
  const [fileName, setFileName] = useState('');
  const [uploading, setUploading] = useState(false);

  // Single Lead Add Modal (Admin / PL)
  const [addOpen, setAddOpen] = useState(false);
  const [newCollege, setNewCollege] = useState('');
  const [newStudent, setNewStudent] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newBatch, setNewBatch] = useState('Manual Entry');
  const [newAssignTo, setNewAssignTo] = useState('');

  // Detail & Calling Modal (Click any student card/row)
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [detailStatus, setDetailStatus] = useState<LeadCallStatus>('called');
  const [detailNextDate, setDetailNextDate] = useState('');
  const [detailNote, setDetailNote] = useState('');
  const [savingDetail, setSavingDetail] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<StudentLead | null>(null);
  const [deleteBatchName, setDeleteBatchName] = useState<string | null>(null);

  const today = getTodayIST();

  const leads = useMemo(() => {
    if (!data) return [];
    let list = data.studentLeads;
    if (!isManagement && profile) {
      list = list.filter(
        (l) => l.assigned_to === null || l.assigned_to === profile.id || l.last_called_by === profile.id
      );
    }
    return list;
  }, [data, isManagement, profile]);

  const selectedLead = useMemo(
    () => (selectedLeadId ? leads.find((l) => l.id === selectedLeadId) || null : null),
    [leads, selectedLeadId]
  );

  const uniqueBatches = useMemo(
    () => Array.from(new Set(leads.map((l) => l.batch_name).filter(Boolean))).sort(),
    [leads]
  );

  const uniqueColleges = useMemo(
    () => Array.from(new Set(leads.map((l) => l.college_name).filter(Boolean))).sort(),
    [leads]
  );

  const filteredLeads = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leads.filter((l) => {
      if (statusFilter !== 'all' && l.call_status !== statusFilter) return false;
      if (batchFilter !== 'all' && l.batch_name !== batchFilter) return false;
      if (collegeFilter !== 'all' && l.college_name !== collegeFilter) return false;
      if (isManagement && employeeFilter !== 'all') {
        if (l.assigned_to !== employeeFilter && l.last_called_by !== employeeFilter) return false;
      }
      if (!q) return true;
      return (
        l.student_name.toLowerCase().includes(q) ||
        l.college_name.toLowerCase().includes(q) ||
        l.contact_number.toLowerCase().includes(q) ||
        l.batch_name.toLowerCase().includes(q)
      );
    });
  }, [leads, statusFilter, batchFilter, collegeFilter, employeeFilter, isManagement, query]);

  // Traction metrics
  const traction = useMemo(() => {
    if (!data || !profile) {
      return {
        totalLeads: 0,
        calledStudents: 0,
        totalCallsMade: 0,
        totalWhatsApp: 0,
        interestedOrReg: 0,
        calledToday: 0,
        byEmployee: [] as Array<{
          memberId: string;
          name: string;
          employeeId: string | null;
          totalCalls: number;
          studentsCalled: number;
          whatsappSent: number;
          interested: number;
          registered: number;
          assignedCount: number;
        }>,
      };
    }

    const totalLeads = leads.length;
    const calledStudents = leads.filter((l) => l.call_count > 0).length;
    const totalCallsMade = leads.reduce((s, l) => s + l.call_count, 0);
    const totalWhatsApp = leads.reduce((s, l) => s + l.whatsapp_count, 0);
    const interestedOrReg = leads.filter(
      (l) => l.call_status === 'interested' || l.call_status === 'registered'
    ).length;

    const calledToday = leads.filter((l) => {
      if (!l.last_called_at) return false;
      const d = new Date(l.last_called_at);
      return !Number.isNaN(d.getTime()) && getISTParts(d).isoDate === today;
    }).length;

    // Per-employee calling traction computed from call_logs + assigned_to
    const members = data.profiles.filter((p) => p.role === 'member' || p.role === 'program_lead' || p.role === 'admin');
    const byEmployee = members
      .map((m) => {
        let totalCalls = 0;
        let whatsappSent = 0;
        const touchedLeadIds = new Set<string>();

        for (const l of data.studentLeads) {
          const logs = Array.isArray(l.call_logs) ? l.call_logs : [];
          let countedForLead = false;
          for (const entry of logs) {
            const matchesActor = entry.by_id ? entry.by_id === m.id : entry.by === m.full_name;
            if (!matchesActor) continue;
            if (entry.channel === 'call') {
              totalCalls += 1;
              countedForLead = true;
            } else if (entry.channel === 'whatsapp') {
              whatsappSent += 1;
              countedForLead = true;
            }
          }
          if (!countedForLead && l.last_called_by === m.id && l.call_count > 0) {
            totalCalls += l.call_count;
            whatsappSent += l.whatsapp_count;
            countedForLead = true;
          }
          if (countedForLead) touchedLeadIds.add(l.id);
        }

        const assignedLeads = data.studentLeads.filter(
          (l) => l.assigned_to === m.id || l.last_called_by === m.id || touchedLeadIds.has(l.id)
        );
        const interested = assignedLeads.filter(
          (l) => l.call_status === 'interested' && (l.last_called_by === m.id || l.assigned_to === m.id)
        ).length;
        const registered = assignedLeads.filter(
          (l) => l.call_status === 'registered' && (l.last_called_by === m.id || l.assigned_to === m.id)
        ).length;

        return {
          memberId: m.id,
          name: m.full_name,
          employeeId: m.employee_id,
          totalCalls,
          studentsCalled: touchedLeadIds.size,
          whatsappSent,
          interested,
          registered,
          assignedCount: data.studentLeads.filter((l) => l.assigned_to === m.id).length,
        };
      })
      .filter((row) => row.totalCalls > 0 || row.whatsappSent > 0 || row.assignedCount > 0)
      .sort((a, b) => b.totalCalls - a.totalCalls || b.studentsCalled - a.studentsCalled);

    return {
      totalLeads,
      calledStudents,
      totalCallsMade,
      totalWhatsApp,
      interestedOrReg,
      calledToday,
      byEmployee,
    };
  }, [data, profile, leads, today]);

  if (isLoading || !data) return <ListSkeleton rows={6} />;

  const activeMembers = data.profiles.filter((p) => p.role === 'member' && p.status === 'active');

  const openLeadDetail = (lead: StudentLead) => {
    setSelectedLeadId(lead.id);
    setDetailStatus(lead.call_status === 'not_called' ? 'called' : lead.call_status);
    setDetailNextDate(lead.next_follow_up_date || '');
    setDetailNote(lead.notes || '');
  };

  const recordOutreachAction = async (
    lead: StudentLead,
    channel: 'call' | 'whatsapp',
    e?: React.MouseEvent
  ) => {
    if (e) e.stopPropagation();
    if (!profile) return;

    const nextStatus: LeadCallStatus = lead.call_status === 'not_called' ? 'called' : lead.call_status;
    const entry: LeadCallLogEntry = {
      timestamp: new Date().toISOString(),
      channel,
      status: nextStatus,
      note: channel === 'call' ? 'Initiated phone call' : 'Opened WhatsApp chat',
      by: profile.full_name,
      by_id: profile.id,
    };
    const nextLogs = [entry, ...(Array.isArray(lead.call_logs) ? lead.call_logs : [])];

    const { error } = await supabase
      .from('student_leads')
      .update({
        call_count: channel === 'call' ? lead.call_count + 1 : lead.call_count,
        whatsapp_count: channel === 'whatsapp' ? lead.whatsapp_count + 1 : lead.whatsapp_count,
        call_status: nextStatus,
        last_called_at: new Date().toISOString(),
        last_called_by: profile.id,
        last_channel: channel,
        call_logs: nextLogs,
      })
      .eq('id', lead.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success(
      channel === 'call'
        ? `Call #${lead.call_count + 1} logged for ${lead.student_name}`
        : `WhatsApp #${lead.whatsapp_count + 1} logged for ${lead.student_name}`
    );
    invalidate();
  };

  const handleSaveDetailOutcome = async () => {
    if (!selectedLead || !profile) return;
    setSavingDetail(true);
    try {
      const entry: LeadCallLogEntry = {
        timestamp: new Date().toISOString(),
        channel: 'note',
        status: detailStatus,
        note: detailNote.trim() || `Status updated to ${CALL_STATUS_LABELS[detailStatus]}`,
        by: profile.full_name,
        by_id: profile.id,
      };
      const nextLogs = [entry, ...(Array.isArray(selectedLead.call_logs) ? selectedLead.call_logs : [])];
      const incrementIfNeverCalled =
        selectedLead.call_count === 0 && detailStatus !== 'not_called' ? 1 : selectedLead.call_count;

      const { error } = await supabase
        .from('student_leads')
        .update({
          call_status: detailStatus,
          call_count: incrementIfNeverCalled,
          next_follow_up_date: detailNextDate || null,
          notes: detailNote.trim() || null,
          last_called_at: new Date().toISOString(),
          last_called_by: profile.id,
          last_channel: 'note',
          call_logs: nextLogs,
        })
        .eq('id', selectedLead.id);

      if (error) throw error;
      toast.success('Student call traction & status saved');
      setSelectedLeadId(null);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save update');
    } finally {
      setSavingDetail(false);
    }
  };

  const handleDownloadSampleSheet = () => {
    const sampleRows = [
      {
        'College Name': 'JNTU Hyderabad',
        'Student Name': 'Ananya Reddy',
        'Contact Number': '9876543210',
      },
      {
        'College Name': 'Osmania University',
        'Student Name': 'Karthik Sharma',
        'Contact Number': '+91 91234 56789',
      },
      {
        'College Name': 'CBIT Hyderabad',
        'Student Name': 'Sneha Patel',
        'Contact Number': '9988776655',
      },
    ];
    exportToExcel(sampleRows, 'student-data-sample-template.xlsx', 'StudentData');
    toast.success('Downloaded sample Excel template');
  };

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    if (!batchName.trim()) {
      setBatchName(file.name.replace(/\.(xlsx|xls|csv)$/i, ''));
    }

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        toast.error('No worksheet found inside this Excel file.');
        return;
      }
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet], {
        defval: '',
      });

      const valid: ParsedLeadRow[] = [];
      let skipped = 0;

      for (const r of rawRows) {
        const college = pickField(r, ['collegename', 'college', 'institution', 'university', 'campus']);
        const student = pickField(r, ['studentname', 'name', 'fullname', 'student']);
        const phone = pickField(r, [
          'contactnumber',
          'contact',
          'phone',
          'phonenumber',
          'mobile',
          'mobilenumber',
          'whatsapp',
        ]);

        if (!student || !phone || cleanPhoneDigits(phone).length < 7) {
          skipped += 1;
          continue;
        }
        valid.push({
          college_name: college || 'Not Specified',
          student_name: student,
          contact_number: phone,
        });
      }

      setParsedRows(valid);
      setSkippedCount(skipped);
      if (valid.length === 0) {
        toast.error('No valid rows found. Check that columns are named College Name, Student Name, and Contact Number.');
      } else {
        toast.success(`Parsed ${valid.length} student record(s) ready to upload`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to read Excel file');
    }
  };

  const handleUploadSubmit = async () => {
    if (!profile || parsedRows.length === 0) return;
    if (assignMode === 'single' && !assignSingleId) {
      toast.error('Select a marketing member to assign these records');
      return;
    }

    setUploading(true);
    try {
      const effectiveBatch = batchName.trim() || `Upload ${today}`;
      const rowsToInsert = parsedRows.map((r, idx) => {
        let assignedTo: string | null = null;
        if (assignMode === 'single') {
          assignedTo = assignSingleId;
        } else if (assignMode === 'round_robin' && activeMembers.length > 0) {
          assignedTo = activeMembers[idx % activeMembers.length].id;
        }

        return {
          batch_name: effectiveBatch,
          event_id: uploadEventId || null,
          assigned_to: assignedTo,
          college_name: r.college_name,
          student_name: r.student_name,
          contact_number: r.contact_number,
          call_status: 'not_called' as const,
          uploaded_by: profile.id,
        };
      });

      // Insert in chunks of 200 for reliability on large sheets
      for (let i = 0; i < rowsToInsert.length; i += 200) {
        const chunk = rowsToInsert.slice(i, i + 200);
        const { error } = await supabase.from('student_leads').insert(chunk);
        if (error) throw error;
      }

      await logActivity('student_leads_uploaded', 'student_leads', null, {
        batch: effectiveBatch,
        count: rowsToInsert.length,
        assign_mode: assignMode,
      });

      toast.success(`Uploaded ${rowsToInsert.length} student records to ${effectiveBatch}!`);
      setUploadOpen(false);
      setParsedRows([]);
      setSkippedCount(0);
      setFileName('');
      setBatchName('');
      setUploadEventId('');
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to upload student sheet');
    } finally {
      setUploading(false);
    }
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!newStudent.trim() || !newPhone.trim()) {
      toast.error('Student Name and Contact Number are required');
      return;
    }
    setUploading(true);
    try {
      const { error } = await supabase.from('student_leads').insert({
        batch_name: newBatch.trim() || 'Manual Entry',
        college_name: newCollege.trim() || 'Not Specified',
        student_name: newStudent.trim(),
        contact_number: newPhone.trim(),
        assigned_to: newAssignTo || null,
        call_status: 'not_called',
        uploaded_by: profile.id,
      });
      if (error) throw error;
      toast.success('Student record added');
      setAddOpen(false);
      setNewCollege('');
      setNewStudent('');
      setNewPhone('');
      setNewAssignTo('');
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add student');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteLead = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from('student_leads').delete().eq('id', deleteTarget.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Student record removed');
    setDeleteTarget(null);
    if (selectedLeadId === deleteTarget.id) setSelectedLeadId(null);
    invalidate();
  };

  const handleDeleteBatch = async () => {
    if (!deleteBatchName) return;
    const { error } = await supabase.from('student_leads').delete().eq('batch_name', deleteBatchName);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Deleted batch "${deleteBatchName}"`);
    setDeleteBatchName(null);
    setBatchFilter('all');
    invalidate();
  };

  const handleExportTraction = () => {
    const rows = filteredLeads.map((l) => ({
      Batch: l.batch_name,
      CollegeName: l.college_name,
      StudentName: l.student_name,
      ContactNumber: l.contact_number,
      CallStatus: CALL_STATUS_LABELS[l.call_status],
      CallsMade: l.call_count,
      WhatsAppSent: l.whatsapp_count,
      LastCalledBy: l.last_called_by
        ? data.profiles.find((p) => p.id === l.last_called_by)?.full_name || 'Member'
        : '—',
      LastCalledAt: l.last_called_at ? formatDateTimeIST(l.last_called_at) : 'Never',
      Notes: l.notes || '',
    }));
    exportToCSV(rows, `worksphere-student-data-traction-${today}.csv`);
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#010B1C]">
            {isManagement ? 'Student Data Bank & Calling Traction' : 'Student Calling List & Traction'}
          </h1>
          <p className="text-xs text-[#64748B]">
            {isManagement
              ? 'Upload Excel sheets (College Name, Student Name, Contact Number) and monitor employee calling & WhatsApp traction.'
              : 'Tap any student to inspect details, place a direct Call, send a WhatsApp message, and track your daily calling traction.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {filteredLeads.length > 0 && (
            <Button variant="outline" size="sm" leftIcon={<Download className="h-4 w-4" />} onClick={handleExportTraction}>
              Export CSV
            </Button>
          )}
          {isManagement && (
            <>
              <Button variant="outline" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAddOpen(true)}>
                Add Student
              </Button>
              <Button variant="accent" size="sm" leftIcon={<Upload className="h-4 w-4" />} onClick={() => setUploadOpen(true)}>
                Upload Excel Sheet
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Traction KPIs (All Devices: 2-col Mobile, 4-col Desktop) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label="Total Calls Made"
          value={traction.totalCallsMade}
          sublabel={`${traction.calledToday} reached today`}
          icon={<PhoneCall className="h-5 w-5" />}
          tone="primary"
        />
        <StatCard
          label="Students Called"
          value={`${traction.calledStudents} / ${traction.totalLeads}`}
          sublabel={`${traction.totalLeads - traction.calledStudents} pending call`}
          icon={<Users className="h-5 w-5" />}
          tone="warning"
        />
        <StatCard
          label="WhatsApp Messages"
          value={traction.totalWhatsApp}
          sublabel="Direct outreach sent"
          icon={<MessageCircle className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="Interested & Registered"
          value={traction.interestedOrReg}
          sublabel="Positive calling traction"
          icon={<UserCheck className="h-5 w-5" />}
          tone="neutral"
        />
      </div>

      {/* Employee Calling Traction Breakdown (Management + Toggleable on Mobile) */}
      {traction.byEmployee.length > 0 && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Employee Calling Traction</CardTitle>
              <CardDescription>
                Live count of how many students &amp; total calls each team member has made
              </CardDescription>
            </div>
            <Button size="xs" variant="outline" onClick={() => setShowTractionPanel((v) => !v)}>
              {showTractionPanel ? 'Hide Breakdown' : `View Traction (${traction.byEmployee.length})`}
            </Button>
          </CardHeader>
          {showTractionPanel && (
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {traction.byEmployee.map((emp) => (
                <div
                  key={emp.memberId}
                  className="rounded-xl border border-slate-200/80 bg-[#F4F5F7]/70 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#010B1C]">{emp.name}</p>
                      <p className="text-[11px] text-[#64748B]">
                        {emp.employeeId || 'Team Member'}
                        {emp.assignedCount > 0 ? ` • ${emp.assignedCount} assigned` : ''}
                      </p>
                    </div>
                    <Badge tone="primary">{emp.totalCalls} calls</Badge>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
                    <div className="rounded-lg bg-white p-1.5 border border-slate-100">
                      <p className="font-bold text-[#011E39]">{emp.studentsCalled}</p>
                      <p className="text-[10px] text-[#64748B]">Reached</p>
                    </div>
                    <div className="rounded-lg bg-white p-1.5 border border-slate-100">
                      <p className="font-bold text-[#16A36A]">{emp.whatsappSent}</p>
                      <p className="text-[10px] text-[#64748B]">WhatsApp</p>
                    </div>
                    <div className="rounded-lg bg-white p-1.5 border border-slate-100">
                      <p className="font-bold text-[#925400]">{emp.interested}</p>
                      <p className="text-[10px] text-[#64748B]">Interested</p>
                    </div>
                    <div className="rounded-lg bg-white p-1.5 border border-slate-100">
                      <p className="font-bold text-[#16A36A]">{emp.registered}</p>
                      <p className="text-[10px] text-[#64748B]">Regd</p>
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          )}
        </Card>
      )}

      {/* Search & Filters */}
      <Card>
        <CardContent className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3 py-3.5">
          <div className="relative col-span-2 w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search student, college, or phone..."
              className="pl-9 h-9 text-xs"
            />
          </div>

          <Select className="w-full sm:w-40 h-9 text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            {(Object.keys(CALL_STATUS_LABELS) as LeadCallStatus[]).map((st) => (
              <option key={st} value={st}>
                {CALL_STATUS_LABELS[st]}
              </option>
            ))}
          </Select>

          <Select className="w-full sm:w-40 h-9 text-xs" value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
            <option value="all">All Sheets / Batches</option>
            {uniqueBatches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>

          <Select className="w-full sm:w-40 h-9 text-xs" value={collegeFilter} onChange={(e) => setCollegeFilter(e.target.value)}>
            <option value="all">All Colleges</option>
            {uniqueColleges.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          {isManagement && (
            <Select className="w-full sm:w-40 h-9 text-xs" value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)}>
              <option value="all">All Employees</option>
              {data.profiles.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name}
                </option>
              ))}
            </Select>
          )}

          {isManagement && batchFilter !== 'all' && (
            <Button
              size="xs"
              variant="danger"
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={() => setDeleteBatchName(batchFilter)}
              className="col-span-2 sm:col-span-1 justify-center"
            >
              Delete Batch
            </Button>
          )}

          {(query || statusFilter !== 'all' || batchFilter !== 'all' || collegeFilter !== 'all' || employeeFilter !== 'all') && (
            <Button
              size="xs"
              variant="ghost"
              className="col-span-2 sm:col-span-1 justify-center"
              onClick={() => {
                setQuery('');
                setStatusFilter('all');
                setBatchFilter('all');
                setCollegeFilter('all');
                setEmployeeFilter('all');
              }}
            >
              Reset
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Student List */}
      {filteredLeads.length === 0 ? (
        <EmptyState
          icon={<Database className="h-6 w-6" />}
          title="No student data uploaded yet"
          description={
            isManagement
              ? 'Upload your Excel sheet with College Name, Student Name, and Contact Number so your marketing team can call and message students directly.'
              : 'No student records match your current filters or assignments yet.'
          }
          action={
            isManagement ? (
              <Button size="sm" variant="accent" leftIcon={<Upload className="h-4 w-4" />} onClick={() => setUploadOpen(true)}>
                Upload Excel Sheet
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-2.5">
          {filteredLeads.map((lead) => {
            const linkedEvent = lead.event_id ? data.events.find((e) => e.id === lead.event_id) : null;
            const assignedUser = lead.assigned_to ? data.profiles.find((p) => p.id === lead.assigned_to) : null;
            const lastCaller = lead.last_called_by ? data.profiles.find((p) => p.id === lead.last_called_by) : null;
            const telHref = formatTelHref(lead.contact_number);
            const waHref = buildWhatsAppUrl(lead, linkedEvent?.name);

            return (
              <Card
                key={lead.id}
                onClick={() => openLeadDetail(lead)}
                className="cursor-pointer hover:border-[#E9982F]/60 hover:shadow-md transition-all active:scale-[0.995]"
              >
                <CardContent className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 py-3.5 sm:py-4">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm sm:text-base font-bold text-[#010B1C]">{lead.student_name}</span>
                      <Badge tone={getStatusBadgeTone(lead.call_status)} dot>
                        {CALL_STATUS_LABELS[lead.call_status]}
                      </Badge>
                      <Badge tone="purple">{lead.batch_name}</Badge>
                      {linkedEvent && <Badge tone="primary">{linkedEvent.name}</Badge>}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64748B]">
                      <span className="inline-flex items-center gap-1 font-medium text-[#011E39]">
                        <Building2 className="h-3.5 w-3.5 text-[#E9982F]" />
                        {lead.college_name}
                      </span>
                      <span className="font-mono font-semibold text-[#010B1C]">{lead.contact_number}</span>
                      {assignedUser && (
                        <span>
                          Assigned: <strong className="text-[#011E39]">{assignedUser.full_name}</strong>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#011E39]/8 px-2 py-0.5 font-semibold text-[#011E39]">
                        <Phone className="h-3 w-3 text-[#E9982F]" />
                        {lead.call_count} {lead.call_count === 1 ? 'call' : 'calls'}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                        <MessageCircle className="h-3 w-3" />
                        {lead.whatsapp_count} WhatsApp
                      </span>
                      {lead.last_called_at && (
                        <span>
                          Last: {formatDateTimeIST(lead.last_called_at)}
                          {lastCaller ? ` by ${lastCaller.full_name.split(' ')[0]}` : ''}
                        </span>
                      )}
                      {lead.next_follow_up_date && (
                        <span className="font-medium text-[#925400]">
                          Follow-up: {formatDateIST(lead.next_follow_up_date)}
                        </span>
                      )}
                    </div>

                    {lead.notes && (
                      <p className="text-xs text-slate-700 bg-[#F4F5F7] rounded-lg px-3 py-1.5 line-clamp-1">
                        {lead.notes}
                      </p>
                    )}
                  </div>

                  {/* Direct Call + WhatsApp + Details Actions */}
                  <div
                    className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <a
                      href={telHref}
                      onClick={(e) => recordOutreachAction(lead, 'call', e)}
                      className="inline-flex h-9 sm:h-8.5 items-center justify-center gap-1.5 rounded-xl bg-[#011E39] px-3.5 text-xs font-semibold text-[#FEFEFE] hover:bg-[#182A3A] shadow-sm transition-colors"
                    >
                      <Phone className="h-3.5 w-3.5 text-[#FCA622]" />
                      Call
                    </a>

                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => recordOutreachAction(lead, 'whatsapp', e)}
                      className="inline-flex h-9 sm:h-8.5 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp
                    </a>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openLeadDetail(lead)}
                      className="col-span-2 sm:col-span-1 justify-center"
                    >
                      Details &amp; Traction
                    </Button>

                    {isManagement && (
                      <button
                        type="button"
                        title="Delete student"
                        onClick={() => setDeleteTarget(lead)}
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

      {/* Upload Excel Sheet Modal (Admin / PL) */}
      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload Student Data Excel Sheet"
        description="Import student records from .xlsx, .xls, or .csv files for your marketing team."
        size="lg"
      >
        <div className="space-y-4">
          {/* Required Excel Structure Guide */}
          <div className="rounded-xl border border-[#FCA622]/45 bg-[#FDDE81]/20 p-3.5 sm:p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#010B1C]">
                <FileSpreadsheet className="h-4 w-4 text-[#E9982F]" />
                Required Excel Sheet Structure (3 Columns)
              </div>
              <Button
                size="xs"
                variant="outline"
                leftIcon={<Download className="h-3.5 w-3.5" />}
                onClick={handleDownloadSampleSheet}
              >
                Download Sample (.xlsx)
              </Button>
            </div>
            <p className="text-[11px] text-[#011E39]/85 leading-relaxed">
              Your Excel sheet&apos;s first row must have these column headers (extra columns are ignored automatically):
            </p>
            <div className="overflow-x-auto rounded-lg border border-[#FCA622]/35 bg-white">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-[#011E39] text-[#FEFEFE]">
                  <tr>
                    <th className="px-3 py-1.5 font-semibold">College Name</th>
                    <th className="px-3 py-1.5 font-semibold">Student Name</th>
                    <th className="px-3 py-1.5 font-semibold">Contact Number</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[#010B1C]">
                  <tr>
                    <td className="px-3 py-1.5">JNTU Hyderabad</td>
                    <td className="px-3 py-1.5">Ananya Reddy</td>
                    <td className="px-3 py-1.5 font-mono">9876543210</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5">Osmania University</td>
                    <td className="px-3 py-1.5">Karthik Sharma</td>
                    <td className="px-3 py-1.5 font-mono">+91 91234 56789</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* File Dropzone */}
          <div>
            <Label>Select Excel / CSV File *</Label>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-[#F4F5F7] px-4 py-5 text-center text-xs text-[#64748B] hover:border-[#E9982F] hover:text-[#011E39] transition-colors">
              <Upload className="h-5 w-5 text-[#E9982F]" />
              <span className="font-semibold text-[#010B1C]">
                {fileName ? fileName : 'Tap to choose .xlsx, .xls, or .csv file'}
              </span>
              <span className="text-[11px]">
                Accepted headers: College Name (or College), Student Name (or Name), Contact Number (or Phone/Mobile)
              </span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={handleExcelFileChange}
              />
            </label>
          </div>

          {/* Options */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Batch / Sheet Name</Label>
              <Input
                placeholder="e.g. JNTU Campus List Dec"
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
              />
            </div>

            <div>
              <Label>Link Program (Optional)</Label>
              <Select value={uploadEventId} onChange={(e) => setUploadEventId(e.target.value)}>
                <option value="">General Outreach</option>
                {data.events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Assignment Mode</Label>
              <Select
                value={assignMode}
                onChange={(e) => setAssignMode(e.target.value as 'pool' | 'round_robin' | 'single')}
              >
                <option value="pool">Shared Pool (Visible to All Marketing Members)</option>
                <option value="round_robin">Auto-Distribute Equally (Round-Robin)</option>
                <option value="single">Assign All to Specific Member</option>
              </Select>
            </div>

            {assignMode === 'single' && (
              <div>
                <Label>Select Marketing Member *</Label>
                <Select value={assignSingleId} onChange={(e) => setAssignSingleId(e.target.value)}>
                  <option value="">Choose member...</option>
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} {m.employee_id ? `(${m.employee_id})` : ''}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>

          {/* Parsed Preview */}
          {parsedRows.length > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
                  {parsedRows.length} valid student row(s) ready
                </span>
                {skippedCount > 0 && (
                  <span className="text-[11px] text-amber-700">{skippedCount} incomplete row(s) skipped</span>
                )}
              </div>
              <div className="max-h-36 overflow-y-auto rounded-lg border border-emerald-200 bg-white divide-y divide-slate-100 text-[11px]">
                {parsedRows.slice(0, 6).map((r, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 px-3 py-1.5">
                    <span className="font-semibold text-[#010B1C] truncate">{r.student_name}</span>
                    <span className="text-[#64748B] truncate">{r.college_name}</span>
                    <span className="font-mono text-[#011E39] shrink-0">{r.contact_number}</span>
                  </div>
                ))}
                {parsedRows.length > 6 && (
                  <div className="px-3 py-1.5 text-center text-[#64748B]">
                    + {parsedRows.length - 6} more row(s)
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-100">
            <Button variant="outline" onClick={() => setUploadOpen(false)} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button
              variant="accent"
              loading={uploading}
              disabled={parsedRows.length === 0}
              leftIcon={<Upload className="h-4 w-4" />}
              onClick={handleUploadSubmit}
              className="w-full sm:w-auto"
            >
              Upload {parsedRows.length > 0 ? `${parsedRows.length} Students` : 'Data'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Manual Add Single Student Modal (Admin / PL) */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Student Lead" size="md">
        <form onSubmit={handleManualAdd} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>College Name *</Label>
              <Input
                placeholder="e.g. JNTU Hyderabad"
                value={newCollege}
                onChange={(e) => setNewCollege(e.target.value)}
              />
            </div>
            <div>
              <Label>Student Name *</Label>
              <Input
                placeholder="Full name"
                value={newStudent}
                onChange={(e) => setNewStudent(e.target.value)}
              />
            </div>
            <div>
              <Label>Contact Number *</Label>
              <Input
                placeholder="+91 98765 43210"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
              />
            </div>
            <div>
              <Label>Batch Name</Label>
              <Input value={newBatch} onChange={(e) => setNewBatch(e.target.value)} />
            </div>
            <div>
              <Label>Assign To (Optional)</Label>
              <Select value={newAssignTo} onChange={(e) => setNewAssignTo(e.target.value)}>
                <option value="">Shared Pool (All Members)</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-100">
            <Button variant="outline" onClick={() => setAddOpen(false)} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button type="submit" loading={uploading} className="w-full sm:w-auto">
              Save Student
            </Button>
          </div>
        </form>
      </Modal>

      {/* Student Detail, Call Redirect, WhatsApp & Traction Modal */}
      <Modal
        open={Boolean(selectedLead)}
        onClose={() => setSelectedLeadId(null)}
        title={selectedLead?.student_name || 'Student Details'}
        description={
          selectedLead
            ? `${selectedLead.college_name} • ${selectedLead.contact_number}`
            : undefined
        }
        size="lg"
      >
        {selectedLead && (
          <div className="space-y-4">
            {/* Student Summary Card */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-xl bg-[#F4F5F7] p-3 border border-slate-200 text-xs">
              <div>
                <p className="text-[10px] uppercase text-[#64748B]">College</p>
                <p className="font-semibold text-[#010B1C] truncate">{selectedLead.college_name}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-[#64748B]">Contact Number</p>
                <p className="font-mono font-bold text-[#011E39]">{selectedLead.contact_number}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-[#64748B]">Total Calls</p>
                <p className="font-bold text-[#011E39]">{selectedLead.call_count} call(s)</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-[#64748B]">WhatsApp Sent</p>
                <p className="font-bold text-[#16A36A]">{selectedLead.whatsapp_count} msg(s)</p>
              </div>
            </div>

            {/* Instant Call Redirect & WhatsApp Bar */}
            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={formatTelHref(selectedLead.contact_number)}
                onClick={() => recordOutreachAction(selectedLead, 'call')}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#011E39] px-4 text-sm font-semibold text-[#FEFEFE] hover:bg-[#182A3A] shadow-sm transition-all"
              >
                <Phone className="h-4 w-4 text-[#FCA622]" />
                Call Now
              </a>
              <a
                href={buildWhatsAppUrl(
                  selectedLead,
                  selectedLead.event_id ? data.events.find((e) => e.id === selectedLead.event_id)?.name : undefined
                )}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => recordOutreachAction(selectedLead, 'whatsapp')}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 transition-all"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </a>
            </div>

            {/* Quick Status Pills */}
            <div className="space-y-1.5">
              <Label>Update Call Outcome / Traction Status</Label>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_STATUS_OPTIONS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setDetailStatus(st)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      detailStatus === st
                        ? 'bg-[#011E39] text-[#FEFEFE] shadow-2xs'
                        : 'bg-[#F4F5F7] text-[#010B1C] hover:bg-slate-200/70'
                    }`}
                  >
                    {CALL_STATUS_LABELS[st]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label>Next Follow-Up Date (Optional)</Label>
                <Input
                  type="date"
                  value={detailNextDate}
                  onChange={(e) => setDetailNextDate(e.target.value)}
                />
              </div>
              <div>
                <Label>Batch / Sheet</Label>
                <Input value={selectedLead.batch_name} disabled />
              </div>
            </div>

            <div>
              <Label>Call / Outreach Notes</Label>
              <Textarea
                rows={2}
                placeholder="Student asked for details on WhatsApp, interested in workshop..."
                value={detailNote}
                onChange={(e) => setDetailNote(e.target.value)}
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-100">
              <Button variant="outline" onClick={() => setSelectedLeadId(null)} className="w-full sm:w-auto">
                Close
              </Button>
              <Button
                variant="accent"
                loading={savingDetail}
                onClick={handleSaveDetailOutcome}
                className="w-full sm:w-auto"
              >
                Save Call Outcome
              </Button>
            </div>

            {/* Call & WhatsApp History */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#010B1C]">
                <History className="h-3.5 w-3.5 text-[#E9982F]" />
                Calling &amp; Outreach Traction History ({selectedLead.call_logs?.length || 0})
              </div>
              {!selectedLead.call_logs || selectedLead.call_logs.length === 0 ? (
                <p className="text-xs text-[#64748B]">No calls or WhatsApp messages logged yet.</p>
              ) : (
                <div className="max-h-44 overflow-y-auto space-y-2">
                  {selectedLead.call_logs.map((entry, idx) => (
                    <div key={idx} className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge tone={entry.channel === 'whatsapp' ? 'success' : 'primary'}>
                            {entry.channel}
                          </Badge>
                          <Badge tone={getStatusBadgeTone(entry.status)}>
                            {CALL_STATUS_LABELS[entry.status] || entry.status}
                          </Badge>
                          <span className="font-medium text-[#010B1C]">{entry.by}</span>
                        </div>
                        <span className="text-[11px] text-[#64748B]">{formatDateTimeIST(entry.timestamp)}</span>
                      </div>
                      {entry.note && <p className="mt-1 text-slate-600">{entry.note}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Delete Single Student */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteLead}
        title="Delete Student Record"
        description={`Remove "${deleteTarget?.student_name}" (${deleteTarget?.contact_number}) from the Student Data Bank?`}
        confirmLabel="Delete"
      />

      {/* Confirm Delete Entire Batch */}
      <ConfirmDialog
        open={Boolean(deleteBatchName)}
        onClose={() => setDeleteBatchName(null)}
        onConfirm={handleDeleteBatch}
        title="Delete Uploaded Batch"
        description={`Remove all student records in batch "${deleteBatchName}"? This cannot be undone.`}
        confirmLabel="Delete Batch"
      />
    </div>
  );
}
