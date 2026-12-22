import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Activity,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Shield,
  Target,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import {
  logActivity,
  previewNextEmployeeId,
  provisionMembersViaEdge,
  resetMemberPasswordViaEdge,
  type ProvisionedMemberResult,
} from '@/services/worksphere';
import { DEPARTMENTS, ROLE_LABELS } from '@/constants/app';
import type { Profile, UserRole } from '@/types/database';
import { formatDateIST } from '@/utils/ist';
import { getMemberEffectiveTarget, getMemberVerifiedRegistrations } from '@/utils/metrics';
import { calculateTargetMetrics, extractThresholds } from '@/utils/targets';
import { DataTable, type ColumnDef } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Badge, getStatusBadgeTone } from '@/components/ui/Badge';
import { Avatar } from '@/components/ui/Avatar';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { TableSkeleton } from '@/components/ui/LoadingState';
import { EmptyState } from '@/components/ui/EmptyState';

const createMemberSchema = z.object({
  full_name: z.string().min(2, 'Full name is required'),
  email: z.string().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  department: z.string().min(1, 'Department is required'),
  phone: z.string().optional(),
  role: z.enum(['admin', 'program_lead', 'member']),
  team_id: z.string().optional(),
});

function generateTempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#';
  let out = 'Ws@';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function MembersPage() {
  const { profile: currentUser, settings, isAdmin, isManagement } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();
  const thresholds = extractThresholds(settings);

  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [showCreatePass, setShowCreatePass] = useState(true);
  const [previewEmpId, setPreviewEmpId] = useState('MD-001');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkDepartment, setBulkDepartment] = useState('Marketing');
  const [bulkDefaultPassword, setBulkDefaultPassword] = useState('Ws@12345');
  const [bulkTeamId, setBulkTeamId] = useState('');

  const [createdCredentials, setCreatedCredentials] = useState<
    Array<ProvisionedMemberResult & { password: string }>
  >([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [editingMember, setEditingMember] = useState<Profile | null>(null);
  const [editTeamIds, setEditTeamIds] = useState<string[]>([]);
  const [passwordTarget, setPasswordTarget] = useState<Profile | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [historyMember, setHistoryMember] = useState<Profile | null>(null);
  const [toggleTarget, setToggleTarget] = useState<Profile | null>(null);
  const [targetMember, setTargetMember] = useState<Profile | null>(null);
  const [targetCountInput, setTargetCountInput] = useState<number>(25);
  const [targetEventId, setTargetEventId] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const createForm = useForm<z.infer<typeof createMemberSchema>>({
    resolver: zodResolver(createMemberSchema),
    defaultValues: {
      full_name: '',
      email: '',
      password: '',
      department: 'Marketing',
      phone: '',
      role: 'member',
      team_id: '',
    },
  });

  const watchedDept = createForm.watch('department');

  useEffect(() => {
    if (!createOpen) return;
    previewNextEmployeeId(watchedDept || 'Marketing').then(setPreviewEmpId);
  }, [createOpen, watchedDept]);

  const [editState, setEditState] = useState({
    full_name: '',
    phone: '',
    employee_id: '',
    department: 'Marketing',
    role: 'member' as UserRole,
    can_view_team_performance: false,
  });

  useEffect(() => {
    const action = searchParams.get('action');
    if ((action === 'invite' || action === 'create') && isManagement) {
      setCreateOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, isManagement, setSearchParams]);

  const filteredProfiles = useMemo(() => {
    if (!data) return [];
    return data.profiles.filter((p) => {
      if (roleFilter !== 'all' && p.role !== roleFilter) return false;
      if (deptFilter !== 'all' && (p.department || 'Marketing') !== deptFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      return true;
    });
  }, [data, roleFilter, deptFilter, statusFilter]);

  const onCreateSubmit = async (values: z.infer<typeof createMemberSchema>) => {
    setSaving(true);
    try {
      const roleToAssign = isAdmin ? values.role : 'member';
      const created = await provisionMembersViaEdge([
        {
          full_name: values.full_name.trim(),
          email: values.email.trim().toLowerCase(),
          password: values.password,
          department: values.department,
          role: roleToAssign,
          phone: values.phone || null,
          team_id: values.team_id || null,
        },
      ]);

      toast.success(
        `Member created with Employee ID ${created[0]?.employee_id || previewEmpId}!`
      );
      setCreateOpen(false);
      createForm.reset({
        full_name: '',
        email: '',
        password: '',
        department: 'Marketing',
        phone: '',
        role: 'member',
        team_id: '',
      });
      setCreatedCredentials(created.map((c) => ({ ...c, password: values.password })));
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create member');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkCreate = async () => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      toast.error('Paste at least one line (Full Name, email@company.com[, optional_password])');
      return;
    }
    if (bulkDefaultPassword.length < 6) {
      toast.error('Default password must be at least 6 characters');
      return;
    }

    setSaving(true);
    try {
      const parsed = lines
        .map((line) => {
          const parts = line.split(/[,\t]+/).map((p) => p.trim());
          const email = parts.find((p) => p.includes('@')) || '';
          const nonEmailParts = parts.filter((p) => !p.includes('@'));
          const fullName = nonEmailParts[0] || email.split('@')[0];
          const password = nonEmailParts[1] && nonEmailParts[1].length >= 6 ? nonEmailParts[1] : bulkDefaultPassword;
          return {
            full_name: fullName,
            email: email.toLowerCase(),
            password,
            department: bulkDepartment,
            role: 'member' as const,
            team_id: bulkTeamId || null,
          };
        })
        .filter((r) => r.email);

      if (parsed.length === 0) throw new Error('No valid email addresses detected');

      const created = await provisionMembersViaEdge(parsed);
      toast.success(`${created.length} member accounts created with incremental IDs!`);
      setBulkOpen(false);
      setBulkText('');
      setCreatedCredentials(
        created.map((c, idx) => ({ ...c, password: parsed[idx]?.password || bulkDefaultPassword }))
      );
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bulk creation failed');
    } finally {
      setSaving(false);
    }
  };

  const openEditMember = (m: Profile) => {
    setEditingMember(m);
    setEditState({
      full_name: m.full_name,
      phone: m.phone || '',
      employee_id: m.employee_id || '',
      department: m.department || 'Marketing',
      role: m.role,
      can_view_team_performance: m.can_view_team_performance,
    });
    const tIds = (data?.teamMembers || [])
      .filter((tm) => tm.member_id === m.id)
      .map((tm) => tm.team_id);
    setEditTeamIds(tIds);
  };

  const handleSaveEdit = async () => {
    if (!editingMember) return;
    setSaving(true);
    try {
      const patch: Record<string, unknown> = {
        full_name: editState.full_name.trim(),
        phone: editState.phone || null,
        employee_id: editState.employee_id.trim().toUpperCase() || null,
        department: editState.department,
        can_view_team_performance: editState.can_view_team_performance,
      };
      if (isAdmin) patch.role = editState.role;

      const { error } = await supabase.from('profiles').update(patch).eq('id', editingMember.id);
      if (error) throw error;

      await supabase.from('team_members').delete().eq('member_id', editingMember.id);
      if (editTeamIds.length > 0) {
        await supabase.from('team_members').insert(
          editTeamIds.map((team_id) => ({
            team_id,
            member_id: editingMember.id,
            role_in_team: 'member',
          }))
        );
      }

      await logActivity('member_updated', 'profile', editingMember.id, patch);
      toast.success('Member details updated');
      setEditingMember(null);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (!passwordTarget || newPasswordInput.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    setSaving(true);
    try {
      await resetMemberPasswordViaEdge(passwordTarget.id, newPasswordInput);
      toast.success(`Password updated for ${passwordTarget.full_name} (${passwordTarget.employee_id || passwordTarget.email})`);
      setPasswordTarget(null);
      setNewPasswordInput('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Password update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!toggleTarget) return;
    const nextStatus = toggleTarget.status === 'active' ? 'inactive' : 'active';
    const { error } = await supabase
      .from('profiles')
      .update({ status: nextStatus })
      .eq('id', toggleTarget.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await logActivity(
      nextStatus === 'active' ? 'member_reactivated' : 'member_deactivated',
      'profile',
      toggleTarget.id
    );
    toast.success(`Account ${nextStatus === 'active' ? 'reactivated' : 'deactivated'}`);
    setToggleTarget(null);
    invalidate();
  };

  const copyCredentialText = (item: ProvisionedMemberResult & { password: string }) => {
    const text = `WorkSphere Login Credentials\nName: ${item.full_name}\nDepartment: ${item.department}\nEmployee ID: ${item.employee_id}\nEmail: ${item.email}\nPassword: ${item.password}\nLogin URL: ${window.location.origin}/login`;
    navigator.clipboard.writeText(text);
    setCopiedId(item.id);
    toast.success('Credentials copied to clipboard');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const openSetTargetModal = (member: Profile) => {
    const existingOverall = data?.targets.find(
      (t) => t.member_id === member.id && t.scope === 'member' && !t.event_id
    );
    const effective = data ? getMemberEffectiveTarget(member.id, data.targets) : 0;
    setTargetMember(member);
    setTargetEventId('');
    setTargetCountInput(existingOverall?.target_count ?? (effective || 25));
  };

  const handleSaveQuickTarget = async () => {
    if (!targetMember || !data) return;
    if (Number.isNaN(targetCountInput) || targetCountInput < 0) {
      toast.error('Please enter a valid target number');
      return;
    }
    setSaving(true);
    try {
      const eventVal = targetEventId || null;
      const existing = data.targets.find(
        (t) =>
          t.member_id === targetMember.id &&
          t.scope === 'member' &&
          (t.event_id || null) === eventVal
      );

      if (existing) {
        const { error } = await supabase
          .from('targets')
          .update({ target_count: Number(targetCountInput) })
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('targets').insert({
          scope: 'member',
          member_id: targetMember.id,
          event_id: eventVal,
          target_count: Number(targetCountInput),
          created_by: currentUser?.id,
        });
        if (error) throw error;
      }

      await logActivity('member_target_set', 'target', targetMember.id, {
        member_id: targetMember.id,
        event_id: eventVal,
        target_count: Number(targetCountInput),
      });
      toast.success(`Registration target set to ${targetCountInput} for ${targetMember.full_name}`);
      setTargetMember(null);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save target');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || !data) return <TableSkeleton rows={6} />;

  const columns: ColumnDef<Profile>[] = [
    {
      key: 'emp_id',
      header: 'Employee ID',
      sortable: true,
      sortValue: (r) => r.employee_id || '',
      render: (r) => (
        <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-[#172033]">
          {r.employee_id || '—'}
        </span>
      ),
    },
    {
      key: 'member',
      header: 'Member',
      sortable: true,
      sortValue: (r) => r.full_name,
      render: (r) => (
        <div className="flex items-center gap-3">
          <Avatar name={r.full_name} avatarPath={r.avatar_url} size="sm" />
          <div>
            <p className="font-semibold text-[#172033]">{r.full_name}</p>
            <p className="text-xs text-[#64748B]">{r.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'department',
      header: 'Department',
      sortable: true,
      sortValue: (r) => r.department || 'Marketing',
      render: (r) => <Badge tone="primary">{r.department || 'Marketing'}</Badge>,
    },
    {
      key: 'role',
      header: 'Role',
      sortable: true,
      sortValue: (r) => r.role,
      render: (r) => (
        <Badge tone={r.role === 'admin' ? 'purple' : r.role === 'program_lead' ? 'primary' : 'default'}>
          {ROLE_LABELS[r.role]}
        </Badge>
      ),
    },
    {
      key: 'teams',
      header: 'Teams',
      render: (r) => {
        const names = data.teamMembers
          .filter((tm) => tm.member_id === r.id)
          .map((tm) => data.teams.find((t) => t.id === tm.team_id)?.name)
          .filter(Boolean);
        return names.length ? (
          <span className="text-xs text-[#172033]">{names.join(', ')}</span>
        ) : (
          <span className="text-xs text-slate-400">Unassigned</span>
        );
      },
    },
    {
      key: 'reg_target',
      header: 'Reg. Target',
      render: (r) => {
        if (r.role !== 'member') return <span className="text-xs text-slate-400">—</span>;
        const targetVal = getMemberEffectiveTarget(r.id, data.targets);
        const verifiedVal = getMemberVerifiedRegistrations(r.id, data.registrations, data.registrationCounts);
        if (targetVal <= 0) {
          return (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openSetTargetModal(r);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-dashed border-[#FCA622]/60 bg-[#FCA622]/10 px-2 py-0.5 text-[11px] font-semibold text-[#011E39] hover:bg-[#FCA622]/20 cursor-pointer"
            >
              <Target className="h-3 w-3 text-[#E9982F]" />
              Set Target
            </button>
          );
        }
        const m = calculateTargetMetrics(verifiedVal, targetVal, thresholds);
        return (
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-bold text-[#172033]">
                {m.completed}/{m.target}
              </span>
              <Badge
                tone={
                  m.tone === 'success'
                    ? 'success'
                    : m.tone === 'primary'
                    ? 'primary'
                    : m.tone === 'warning'
                    ? 'warning'
                    : 'danger'
                }
              >
                {m.remaining} left
              </Badge>
            </div>
          </div>
        );
      },
    },
    {
      key: 'joined',
      header: 'Joining Date',
      sortable: true,
      sortValue: (r) => r.joining_date,
      render: (r) => <span className="text-xs text-[#64748B]">{formatDateIST(r.joining_date)}</span>,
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
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            title="Activity Timeline"
            onClick={() => setHistoryMember(r)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#011E39] cursor-pointer"
          >
            <Activity className="h-3.5 w-3.5" />
          </button>
          {(isAdmin || r.role === 'member') && (
            <>
              {isManagement && r.role === 'member' && (
                <button
                  type="button"
                  title="Set Individual Registration Target"
                  onClick={() => openSetTargetModal(r)}
                  className="rounded-lg p-1.5 text-[#E9982F] hover:bg-[#FCA622]/15 hover:text-[#011E39] cursor-pointer"
                >
                  <Target className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                title="Edit Member"
                onClick={() => openEditMember(r)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#172033] cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Set / Reset Password"
                onClick={() => {
                  setPasswordTarget(r);
                  setNewPasswordInput(generateTempPassword());
                }}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-amber-600 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              {r.id !== currentUser?.id && (
                <button
                  type="button"
                  title={r.status === 'active' ? 'Deactivate' : 'Reactivate'}
                  onClick={() => setToggleTarget(r)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-[#EF4444] cursor-pointer"
                >
                  {r.status === 'active' ? (
                    <UserX className="h-3.5 w-3.5" />
                  ) : (
                    <UserCheck className="h-3.5 w-3.5 text-[#16A36A]" />
                  )}
                </button>
              )}
            </>
          )}
        </div>
      ),
    },
  ];

  const memberReports = historyMember
    ? data.dailyReports.filter((dr) => dr.member_id === historyMember.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">Team Members & Credentials</h1>
          <p className="text-xs text-[#64748B]">
            Add employees by department with auto-incrementing IDs (e.g. Marketing → <span className="font-mono font-semibold text-[#172033]">MD-001</span>) and assigned login passwords.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" leftIcon={<Users className="h-4 w-4" />} onClick={() => setBulkOpen(true)}>
            Bulk Add Members
          </Button>
          <Button leftIcon={<UserPlus className="h-4 w-4" />} onClick={() => setCreateOpen(true)}>
            Add Member
          </Button>
        </div>
      </div>

      <DataTable
        data={filteredProfiles}
        columns={columns}
        rowKey={(r) => r.id}
        searchPlaceholder="Search by name, email, department, or Employee ID (MD-001)..."
        searchFilter={(r, q) =>
          r.full_name.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          (r.department || '').toLowerCase().includes(q) ||
          (r.employee_id || '').toLowerCase().includes(q)
        }
        toolbarExtra={
          <>
            <Select className="col-span-2 sm:col-span-1 w-full sm:w-40 h-9 text-xs" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
              <option value="all">All Departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name} ({d.prefix})
                </option>
              ))}
            </Select>
            <Select className="w-full sm:w-36 h-9 text-xs" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="all">All Roles</option>
              <option value="admin">Admin</option>
              <option value="program_lead">Program Lead</option>
              <option value="member">Marketing Member</option>
            </Select>
            <Select className="w-full sm:w-32 h-9 text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </>
        }
        mobileRender={(r) => {
          const teamNames = data.teamMembers
            .filter((tm) => tm.member_id === r.id)
            .map((tm) => data.teams.find((t) => t.id === tm.team_id)?.name)
            .filter(Boolean);
          return (
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={r.full_name} avatarPath={r.avatar_url} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#172033]">{r.full_name}</p>
                    <p className="truncate text-xs text-[#64748B]">{r.email}</p>
                  </div>
                </div>
                <Badge tone={getStatusBadgeTone(r.status)} dot>
                  {r.status}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-semibold text-[#172033]">
                  {r.employee_id || '—'}
                </span>
                <Badge tone="primary">{r.department || 'Marketing'}</Badge>
                <Badge tone={r.role === 'admin' ? 'purple' : r.role === 'program_lead' ? 'primary' : 'default'}>
                  {ROLE_LABELS[r.role]}
                </Badge>
                {r.role === 'member' && (() => {
                  const targetVal = getMemberEffectiveTarget(r.id, data.targets);
                  const verifiedVal = getMemberVerifiedRegistrations(
                    r.id,
                    data.registrations,
                    data.registrationCounts
                  );
                  if (targetVal <= 0) {
                    return (
                      <Badge tone="warning">No Target</Badge>
                    );
                  }
                  const m = calculateTargetMetrics(verifiedVal, targetVal, thresholds);
                  return (
                    <Badge tone={m.remaining === 0 ? 'success' : 'warning'}>
                      Target {m.completed}/{m.target} • {m.remaining} left
                    </Badge>
                  );
                })()}
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                <span className="truncate">
                  {teamNames.length ? `Teams: ${teamNames.join(', ')}` : 'Unassigned'}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    title="Activity Timeline"
                    onClick={() => setHistoryMember(r)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <Activity className="h-3.5 w-3.5" />
                  </button>
                  {(isAdmin || r.role === 'member') && (
                    <>
                      {isManagement && r.role === 'member' && (
                        <button
                          type="button"
                          title="Set Registration Target"
                          onClick={() => openSetTargetModal(r)}
                          className="rounded-lg border border-[#FCA622]/40 bg-[#FCA622]/10 p-1.5 text-[#011E39] hover:bg-[#FCA622]/20 cursor-pointer"
                        >
                          <Target className="h-3.5 w-3.5 text-[#E9982F]" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Edit Member"
                        onClick={() => openEditMember(r)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Set / Reset Password"
                        onClick={() => {
                          setPasswordTarget(r);
                          setNewPasswordInput(generateTempPassword());
                        }}
                        className="rounded-lg border border-slate-200 p-1.5 text-amber-600 hover:bg-amber-50 cursor-pointer"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </button>
                      {r.id !== currentUser?.id && (
                        <button
                          type="button"
                          title={r.status === 'active' ? 'Deactivate' : 'Reactivate'}
                          onClick={() => setToggleTarget(r)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-red-50 hover:text-[#EF4444] cursor-pointer"
                        >
                          {r.status === 'active' ? (
                            <UserX className="h-3.5 w-3.5" />
                          ) : (
                            <UserCheck className="h-3.5 w-3.5 text-[#16A36A]" />
                          )}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        }}
        emptyState={
          <EmptyState
            icon={<UserCheck className="h-6 w-6" />}
            title="No team members found"
            description="Create Program Leads or Marketing Members with auto-generated department Employee IDs."
            action={<Button size="sm" onClick={() => setCreateOpen(true)}>Add Member</Button>}
          />
        }
      />

      {/* Add Member Modal (Direct Email + Password + Auto Department Employee ID) */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add New Member"
        description="Assign an email, department, and password. Employee ID auto-increments based on department."
        size="md"
      >
        <form onSubmit={createForm.handleSubmit(onCreateSubmit)} className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-[#FCA622]/40 bg-[#FCA622]/12 px-4 py-2.5 text-xs">
            <span className="font-medium text-[#010B1C]">Next Auto-Assigned Employee ID</span>
            <span className="rounded-md bg-[#011E39] px-2.5 py-1 font-mono font-bold text-[#FCA622] shadow-2xs">
              {previewEmpId}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Full Name *</Label>
              <Input placeholder="e.g. Aarav Sharma" {...createForm.register('full_name')} />
              {createForm.formState.errors.full_name && (
                <p className="mt-1 text-xs text-[#EF4444]">{createForm.formState.errors.full_name.message}</p>
              )}
            </div>
            <div>
              <Label>Work Email *</Label>
              <Input type="email" placeholder="aarav@company.com" {...createForm.register('email')} />
              {createForm.formState.errors.email && (
                <p className="mt-1 text-xs text-[#EF4444]">{createForm.formState.errors.email.message}</p>
              )}
            </div>

            <div>
              <Label>Department *</Label>
              <Select {...createForm.register('department')}>
                {DEPARTMENTS.map((d) => (
                  <option key={d.name} value={d.name}>
                    {d.name} ({d.prefix}-XXX)
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Role</Label>
              <Select {...createForm.register('role')} disabled={!isAdmin}>
                <option value="member">Marketing Member</option>
                {isAdmin && <option value="program_lead">Program Lead</option>}
                {isAdmin && <option value="admin">Admin</option>}
              </Select>
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1.5">
                <Label className="mb-0">Assigned Login Password *</Label>
                <button
                  type="button"
                  onClick={() => createForm.setValue('password', generateTempPassword())}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#011E39] hover:text-[#E9982F] hover:underline cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" /> Auto-Generate
                </button>
              </div>
              <div className="relative">
                <Input
                  type={showCreatePass ? 'text' : 'password'}
                  placeholder="Minimum 6 characters"
                  className="pr-10"
                  {...createForm.register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowCreatePass((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showCreatePass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {createForm.formState.errors.password && (
                <p className="mt-1 text-xs text-[#EF4444]">{createForm.formState.errors.password.message}</p>
              )}
            </div>

            <div>
              <Label>Phone Number</Label>
              <Input placeholder="+91 98765 43210" {...createForm.register('phone')} />
            </div>
            <div>
              <Label>Initial Team Assignment</Label>
              <Select {...createForm.register('team_id')}>
                <option value="">None (Assign later)</option>
                {data.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-xs text-[#64748B]">
            <Shield className="h-4 w-4 text-[#E9982F] shrink-0" />
            <span>
              The employee can sign in immediately on the Login page using either their <strong>Email</strong> or Employee ID (<strong>{previewEmpId}</strong>) and this password.
            </span>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} leftIcon={<UserPlus className="h-4 w-4" />}>
              Create Member Account
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bulk Add Members Modal */}
      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk Add Department Members"
        description="Auto-assigns sequential Employee IDs (e.g. MD-001, MD-002...) and creates immediate logins."
        size="md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Department</Label>
              <Select value={bulkDepartment} onChange={(e) => setBulkDepartment(e.target.value)}>
                {DEPARTMENTS.map((d) => (
                  <option key={d.name} value={d.name}>
                    {d.name} ({d.prefix}-XXX)
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Default Password</Label>
              <Input
                value={bulkDefaultPassword}
                onChange={(e) => setBulkDefaultPassword(e.target.value)}
                placeholder="Min 6 characters"
              />
            </div>
          </div>

          <div>
            <Label>Assign All to Team (Optional)</Label>
            <Select value={bulkTeamId} onChange={(e) => setBulkTeamId(e.target.value)}>
              <option value="">No initial team</option>
              {data.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label>Members (one per line: Full Name, email@company.com[, optional_password])</Label>
            <Textarea
              rows={5}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={`Riya Verma, riya@company.com\nKarthik Rao, karthik@company.com, Pass@2026`}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBulkOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleBulkCreate} loading={saving}>
              Create All Accounts
            </Button>
          </div>
        </div>
      </Modal>

      {/* Created Credentials Handover Modal */}
      <Modal
        open={createdCredentials.length > 0}
        onClose={() => setCreatedCredentials([])}
        title="Employee Login Credentials Created"
        description="Share these credentials with your team member(s). They can sign in with Email or Employee ID."
        size="md"
      >
        <div className="space-y-3">
          {createdCredentials.map((cred) => (
            <div key={cred.id} className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-sm text-[#172033]">{cred.full_name}</span>{' '}
                  <Badge tone="primary">{cred.department}</Badge>
                </div>
                <Button
                  size="xs"
                  variant="outline"
                  leftIcon={copiedId === cred.id ? <Check className="h-3.5 w-3.5 text-[#16A36A]" /> : <Copy className="h-3.5 w-3.5" />}
                  onClick={() => copyCredentialText(cred)}
                >
                  {copiedId === cred.id ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <div>
                  <span className="text-[#64748B]">Employee ID:</span>{' '}
                  <strong className="font-mono text-[#172033]">{cred.employee_id}</strong>
                </div>
                <div className="truncate">
                  <span className="text-[#64748B]">Email:</span>{' '}
                  <strong className="text-[#172033]">{cred.email}</strong>
                </div>
                <div>
                  <span className="text-[#64748B]">Password:</span>{' '}
                  <strong className="font-mono text-[#172033]">{cred.password}</strong>
                </div>
              </div>
            </div>
          ))}
          <div className="flex justify-end pt-2">
            <Button onClick={() => setCreatedCredentials([])}>Done</Button>
          </div>
        </div>
      </Modal>

      {/* Set / Reset Password Modal */}
      <Modal
        open={Boolean(passwordTarget)}
        onClose={() => setPasswordTarget(null)}
        title={`Set Password — ${passwordTarget?.full_name}`}
        description={`Employee ID: ${passwordTarget?.employee_id || '—'} • ${passwordTarget?.email}`}
        size="sm"
      >
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <Label className="mb-0">New Password *</Label>
              <button
                type="button"
                onClick={() => setNewPasswordInput(generateTempPassword())}
                className="text-[11px] font-medium text-[#011E39] hover:text-[#E9982F] hover:underline cursor-pointer"
              >
                Generate
              </button>
            </div>
            <Input
              value={newPasswordInput}
              onChange={(e) => setNewPasswordInput(e.target.value)}
              placeholder="Minimum 6 characters"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPasswordTarget(null)}>
              Cancel
            </Button>
            <Button onClick={handleUpdatePassword} loading={saving}>
              Update Password
            </Button>
          </div>
        </div>
      </Modal>

      {/* Edit Member Modal */}
      <Modal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title={`Edit Member — ${editingMember?.full_name}`}
        size="md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Full Name</Label>
              <Input
                value={editState.full_name}
                onChange={(e) => setEditState((s) => ({ ...s, full_name: e.target.value }))}
              />
            </div>
            <div>
              <Label>Phone</Label>
              <Input
                value={editState.phone}
                onChange={(e) => setEditState((s) => ({ ...s, phone: e.target.value }))}
              />
            </div>
            <div>
              <Label>Department</Label>
              <Select
                value={editState.department}
                onChange={(e) => setEditState((s) => ({ ...s, department: e.target.value }))}
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d.name} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Employee ID</Label>
              <Input
                value={editState.employee_id}
                onChange={(e) => setEditState((s) => ({ ...s, employee_id: e.target.value }))}
              />
            </div>
            {isAdmin && (
              <div className="sm:col-span-2">
                <Label>Role</Label>
                <Select
                  value={editState.role}
                  onChange={(e) => setEditState((s) => ({ ...s, role: e.target.value as UserRole }))}
                >
                  <option value="member">Marketing Member</option>
                  <option value="program_lead">Program Lead</option>
                  <option value="admin">Admin</option>
                </Select>
              </div>
            )}
          </div>

          <div>
            <Label>Assigned Teams</Label>
            <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 p-2 space-y-1">
              {data.teams.map((t) => (
                <label key={t.id} className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editTeamIds.includes(t.id)}
                    onChange={(e) =>
                      setEditTeamIds((prev) =>
                        e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)
                      )
                    }
                  />
                  <span>{t.name}</span>
                </label>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={editState.can_view_team_performance}
              onChange={(e) =>
                setEditState((s) => ({ ...s, can_view_team_performance: e.target.checked }))
              }
            />
            <span>Allow this member to view teammates&apos; performance leaderboard</span>
          </label>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditingMember(null)}>
              Cancel
            </Button>
            <Button onClick={handleSaveEdit} loading={saving}>
              Save Changes
            </Button>
          </div>
        </div>
      </Modal>

      {/* Individual Activity Timeline Modal */}
      <Modal
        open={Boolean(historyMember)}
        onClose={() => setHistoryMember(null)}
        title={`Activity Timeline — ${historyMember?.full_name}`}
        size="lg"
      >
        {memberReports.length === 0 ? (
          <EmptyState
            title="No daily reports submitted"
            description="Daily work activity submitted by this member will appear chronologically here."
          />
        ) : (
          <div className="space-y-3">
            {memberReports.map((rep) => {
              const ev = data.events.find((e) => e.id === rep.event_id);
              return (
                <div key={rep.id} className="rounded-xl border border-slate-200 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#172033]">
                        {formatDateIST(rep.report_date)} — {ev?.name || 'Program'}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        Calls: {rep.calls_made} • Contacted: {rep.students_contacted} • Follow-ups:{' '}
                        {rep.followups_completed} • New Regs: {rep.new_registrations}
                      </p>
                    </div>
                    <Badge tone={getStatusBadgeTone(rep.status)}>{rep.status}</Badge>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{rep.work_description}</p>
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      {/* Quick Set Individual Registration Target Modal */}
      <Modal
        open={Boolean(targetMember)}
        onClose={() => setTargetMember(null)}
        title={`Set Registration Target — ${targetMember?.full_name || ''}`}
        description="Assign or update an individual registration target. Remaining count decreases automatically as Admin approves uploaded registrations and reports."
        size="sm"
      >
        {targetMember && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-[#64748B]">
              Current Approved Registrations:{' '}
              <strong className="text-[#16A36A]">
                {getMemberVerifiedRegistrations(
                  targetMember.id,
                  data.registrations,
                  data.registrationCounts
                )}
              </strong>{' '}
              • Current Effective Target:{' '}
              <strong className="text-[#172033]">
                {getMemberEffectiveTarget(targetMember.id, data.targets)}
              </strong>
            </div>

            <div>
              <Label>Program Scope (Optional)</Label>
              <Select
                value={targetEventId}
                onChange={(e) => {
                  const evId = e.target.value;
                  setTargetEventId(evId);
                  const existing = data.targets.find(
                    (t) =>
                      t.member_id === targetMember.id &&
                      t.scope === 'member' &&
                      (t.event_id || null) === (evId || null)
                  );
                  if (existing) setTargetCountInput(existing.target_count);
                }}
              >
                <option value="">All Programs (Overall Individual Target)</option>
                {data.events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Registration Target Count *</Label>
              <Input
                type="number"
                min={0}
                value={targetCountInput}
                onChange={(e) => setTargetCountInput(Number(e.target.value))}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setTargetMember(null)}>
                Cancel
              </Button>
              <Button variant="accent" loading={saving} onClick={handleSaveQuickTarget}>
                Save Target
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleToggleStatus}
        title={toggleTarget?.status === 'active' ? 'Deactivate Member' : 'Reactivate Member'}
        description={
          toggleTarget?.status === 'active'
            ? `Deactivate ${toggleTarget?.full_name}? They will immediately lose access to WorkSphere until reactivated.`
            : `Restore access for ${toggleTarget?.full_name}?`
        }
        confirmLabel={toggleTarget?.status === 'active' ? 'Deactivate' : 'Reactivate'}
        variant={toggleTarget?.status === 'active' ? 'danger' : 'primary'}
      />
    </div>
  );
}
