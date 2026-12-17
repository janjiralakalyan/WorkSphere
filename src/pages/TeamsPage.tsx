import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Edit3, Plus, Search, Trash2, UsersRound } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/services/worksphere';
import type { Team } from '@/types/database';
import { getMemberVerifiedRegistrations, getTeamEffectiveTarget } from '@/utils/metrics';
import { calculateTargetMetrics, extractThresholds } from '@/utils/targets';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, getStatusBadgeTone } from '@/components/ui/Badge';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { EmptyState } from '@/components/ui/EmptyState';
import { CardGridSkeleton } from '@/components/ui/LoadingState';

const teamSchema = z.object({
  name: z.string().min(2, 'Team name is required'),
  description: z.string().optional(),
  leader_id: z.string().optional(),
  status: z.enum(['active', 'inactive', 'archived']),
  team_target: z.coerce.number().int().min(0).optional(),
});

type TeamFormValues = z.infer<typeof teamSchema>;

export function TeamsPage() {
  const { profile, settings, isManagement } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Team | null>(null);
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [selectedEvents, setSelectedEvents] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Team | null>(null);

  const thresholds = extractThresholds(settings);

  const form = useForm<TeamFormValues>({
    resolver: zodResolver(teamSchema) as never,
    defaultValues: { name: '', description: '', leader_id: '', status: 'active', team_target: 0 },
  });

  const openCreate = () => {
    setEditing(null);
    setSelectedMembers([]);
    setSelectedEvents([]);
    form.reset({ name: '', description: '', leader_id: '', status: 'active', team_target: 100 });
    setModalOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('action') === 'create' && isManagement) {
      openCreate();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, isManagement]);

  const openEdit = (team: Team) => {
    setEditing(team);
    const mIds = (data?.teamMembers || [])
      .filter((tm) => tm.team_id === team.id)
      .map((tm) => tm.member_id);
    const eIds = (data?.eventAssignments || [])
      .filter((ea) => ea.team_id === team.id)
      .map((ea) => ea.event_id);
    const currentTarget = getTeamEffectiveTarget(team.id, data?.targets || []);
    setSelectedMembers(mIds);
    setSelectedEvents(eIds);
    form.reset({
      name: team.name,
      description: team.description || '',
      leader_id: team.leader_id || '',
      status: team.status,
      team_target: currentTarget,
    });
    setModalOpen(true);
  };

  const teamsList = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.teams.filter((t) => !q || t.name.toLowerCase().includes(q));
  }, [data, query]);

  const onSubmit = async (values: TeamFormValues) => {
    setSaving(true);
    try {
      const payload = {
        name: values.name.trim(),
        description: values.description || null,
        leader_id: values.leader_id || null,
        status: values.status,
      };

      let teamId = editing?.id;
      if (editing) {
        const { error } = await supabase.from('teams').update(payload).eq('id', editing.id);
        if (error) throw error;
        await supabase.from('team_members').delete().eq('team_id', editing.id);
        await supabase.from('event_assignments').delete().eq('team_id', editing.id);
        await logActivity('team_updated', 'team', editing.id, { name: payload.name });
      } else {
        const { data: created, error } = await supabase
          .from('teams')
          .insert({ ...payload, created_by: profile?.id })
          .select()
          .single();
        if (error) throw error;
        teamId = created.id;
        await logActivity('team_created', 'team', teamId, { name: payload.name });
      }

      if (teamId) {
        const memberSet = new Set(selectedMembers);
        if (values.leader_id) memberSet.add(values.leader_id);

        if (memberSet.size > 0) {
          const rows = Array.from(memberSet).map((member_id) => ({
            team_id: teamId!,
            member_id,
            role_in_team: member_id === values.leader_id ? 'leader' : 'member',
          }));
          const { error: tmErr } = await supabase.from('team_members').insert(rows);
          if (tmErr) throw tmErr;
        }

        if (selectedEvents.length > 0) {
          const evRows = selectedEvents.map((event_id) => ({
            event_id,
            team_id: teamId!,
            assigned_by: profile?.id,
          }));
          const { error: evErr } = await supabase.from('event_assignments').insert(evRows);
          if (evErr) throw evErr;
        }

        if (typeof values.team_target === 'number' && values.team_target > 0) {
          await supabase
            .from('targets')
            .delete()
            .eq('team_id', teamId)
            .eq('scope', 'team')
            .is('event_id', null);
          await supabase.from('targets').insert({
            team_id: teamId,
            scope: 'team',
            target_count: values.team_target,
            created_by: profile?.id,
          });
        }
      }

      toast.success(editing ? 'Team updated' : 'Team created');
      setModalOpen(false);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save team');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from('teams').delete().eq('id', deleteTarget.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Team deleted');
    setDeleteTarget(null);
    invalidate();
  };

  if (isLoading || !data) return <CardGridSkeleton count={6} />;

  const activeUsers = data.profiles.filter((p) => p.status === 'active');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">Marketing Teams</h1>
          <p className="text-xs text-[#64748B]">
            Organize members into teams, assign leaders, link programs, and track team targets.
          </p>
        </div>
        {isManagement && (
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
            Create Team
          </Button>
        )}
      </div>

      <div className="relative w-full sm:w-72">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search teams..."
          className="pl-9"
        />
      </div>

      {teamsList.length === 0 ? (
        <EmptyState
          icon={<UsersRound className="h-6 w-6" />}
          title="No marketing teams yet"
          description="Create teams like Team Alpha or Campus Squad to manage group targets and assignments."
          action={
            isManagement ? (
              <Button size="sm" onClick={openCreate}>
                + Create Team
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {teamsList.map((team) => {
            const leader = data.profiles.find((p) => p.id === team.leader_id);
            const memberIds = data.teamMembers
              .filter((tm) => tm.team_id === team.id)
              .map((tm) => tm.member_id);
            const assignedPrograms = data.eventAssignments.filter((ea) => ea.team_id === team.id).length;
            const completed = memberIds.reduce(
              (s, mid) => s + getMemberVerifiedRegistrations(mid, data.registrations, data.registrationCounts),
              0
            );
            const target = getTeamEffectiveTarget(team.id, data.targets);
            const metrics = calculateTargetMetrics(completed, target, thresholds);

            return (
              <Card key={team.id} className="flex flex-col justify-between hover:border-[#E9982F]/50 transition-all">
                <CardContent className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3
                        onClick={() => navigate(`/teams/${team.id}`)}
                        className="text-base font-bold text-[#010B1C] hover:text-[#E9982F] cursor-pointer"
                      >
                        {team.name}
                      </h3>
                      <p className="mt-1 text-xs text-[#64748B] line-clamp-2">
                        {team.description || 'Outreach & registrations team'}
                      </p>
                    </div>
                    <Badge tone={getStatusBadgeTone(team.status)} dot>
                      {team.status}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                    <div>
                      <p className="text-[10px] uppercase text-[#64748B]">Leader</p>
                      <p className="truncate font-medium text-[#172033]">{leader?.full_name || 'Unassigned'}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#64748B]">Members</p>
                      <p className="font-semibold text-[#172033]">{memberIds.length}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#64748B]">Programs</p>
                      <p className="font-semibold text-[#172033]">{assignedPrograms}</p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#64748B]">
                        Completed: <strong className="text-[#172033]">{metrics.completed}</strong> / {metrics.target}
                      </span>
                      <span className="font-semibold">{metrics.percentage}%</span>
                    </div>
                    <ProgressBar value={metrics.cappedPercentage} tone={metrics.tone} height="sm" />
                  </div>
                </CardContent>

                <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 bg-slate-50/40">
                  <Button size="xs" variant="outline" onClick={() => navigate(`/teams/${team.id}`)}>
                    Team Analytics
                  </Button>
                  {isManagement && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(team)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(team)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-[#EF4444] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Marketing Team' : 'Create Marketing Team'}
        size="lg"
      >
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Team Name *</Label>
              <Input placeholder="e.g. Team Alpha" {...form.register('name')} />
            </div>
            <div>
              <Label>Team Leader</Label>
              <Select {...form.register('leader_id')}>
                <option value="">Select leader...</option>
                {activeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.role.replace('_', ' ')})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Team Status</Label>
              <Select {...form.register('status')}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="archived">Archived</option>
              </Select>
            </div>
            <div>
              <Label>Team Registration Target</Label>
              <Input type="number" min={0} {...form.register('team_target')} />
            </div>
            <div className="sm:col-span-2">
              <Label>Description</Label>
              <Textarea rows={2} placeholder="Focus area or region..." {...form.register('description')} />
            </div>

            <div>
              <Label>Team Members</Label>
              <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 p-2 space-y-1">
                {activeUsers.map((u) => (
                  <label key={u.id} className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedMembers.includes(u.id)}
                      onChange={(e) =>
                        setSelectedMembers((prev) =>
                          e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                        )
                      }
                    />
                    <span>{u.full_name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <Label>Assigned Programs</Label>
              <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 p-2 space-y-1">
                {data.events.map((ev) => (
                  <label key={ev.id} className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedEvents.includes(ev.id)}
                      onChange={(e) =>
                        setSelectedEvents((prev) =>
                          e.target.checked ? [...prev, ev.id] : prev.filter((id) => id !== ev.id)
                        )
                      }
                    />
                    <span className="truncate">{ev.name}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? 'Save Team' : 'Create Team'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Team"
        description={`Delete "${deleteTarget?.name}"? Members will remain in the organization but will be unassigned from this team.`}
        confirmLabel="Delete Team"
      />
    </div>
  );
}
