import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Target as TargetIcon, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/services/worksphere';
import type { Target, TargetScope } from '@/types/database';
import {
  getEventRegistrationStats,
  getMemberReportedRegistrations,
  getMemberVerifiedRegistrations,
} from '@/utils/metrics';
import { calculateTargetMetrics, extractThresholds } from '@/utils/targets';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Label, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { EmptyState } from '@/components/ui/EmptyState';
import { CardGridSkeleton } from '@/components/ui/LoadingState';

export function TargetsPage() {
  const { profile, settings, isManagement } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const [scopeFilter, setScopeFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [formState, setFormState] = useState({
    scope: 'member' as TargetScope,
    event_id: '',
    team_id: '',
    member_id: '',
    target_count: 50,
    period_start: '',
    period_end: '',
  });

  const [bulkTeamId, setBulkTeamId] = useState('');
  const [bulkEventId, setBulkEventId] = useState('');
  const [bulkCount, setBulkCount] = useState(25);

  const thresholds = extractThresholds(settings);

  useEffect(() => {
    if (searchParams.get('action') === 'create' && isManagement) {
      setModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, isManagement]);

  const visibleTargets = useMemo(() => {
    if (!data) return [];
    return data.targets.filter((t) => {
      if (scopeFilter !== 'all' && t.scope !== scopeFilter) return false;
      if (!isManagement && profile) {
        const myTeams = new Set(
          data.teamMembers.filter((tm) => tm.member_id === profile.id).map((tm) => tm.team_id)
        );
        return t.member_id === profile.id || (t.team_id && myTeams.has(t.team_id));
      }
      return true;
    });
  }, [data, scopeFilter, isManagement, profile]);

  const computeTargetProgress = (t: Target): { completed: number; pending: number } => {
    if (!data) return { completed: 0, pending: 0 };
    if (t.member_id) {
      const completed = getMemberVerifiedRegistrations(
        t.member_id,
        data.registrations,
        data.registrationCounts,
        t.event_id || undefined,
        t.period_start || undefined,
        t.period_end || undefined
      );
      const reported = getMemberReportedRegistrations(
        t.member_id,
        data.registrations,
        data.registrationCounts,
        t.event_id || undefined,
        t.period_start || undefined,
        t.period_end || undefined
      );
      return { completed, pending: Math.max(0, reported - completed) };
    }
    if (t.team_id) {
      const mIds = data.teamMembers.filter((tm) => tm.team_id === t.team_id).map((tm) => tm.member_id);
      const completed = mIds.reduce(
        (sum, mid) =>
          sum +
          getMemberVerifiedRegistrations(
            mid,
            data.registrations,
            data.registrationCounts,
            t.event_id || undefined,
            t.period_start || undefined,
            t.period_end || undefined
          ),
        0
      );
      const reported = mIds.reduce(
        (sum, mid) =>
          sum +
          getMemberReportedRegistrations(
            mid,
            data.registrations,
            data.registrationCounts,
            t.event_id || undefined,
            t.period_start || undefined,
            t.period_end || undefined
          ),
        0
      );
      return { completed, pending: Math.max(0, reported - completed) };
    }
    if (t.event_id) {
      const stats = getEventRegistrationStats(t.event_id, data.registrations, data.registrationCounts);
      return { completed: stats.verified, pending: Math.max(0, stats.reported - stats.verified) };
    }
    return { completed: 0, pending: 0 };
  };

  const handleSaveTarget = async () => {
    setSaving(true);
    try {
      const payload = {
        scope: formState.scope,
        event_id: formState.event_id || null,
        team_id: formState.scope === 'team' ? formState.team_id || null : null,
        member_id:
          formState.scope === 'member' || formState.scope === 'daily' || formState.scope === 'weekly'
            ? formState.member_id || null
            : null,
        target_count: Number(formState.target_count),
        period_start: formState.period_start || null,
        period_end: formState.period_end || null,
        created_by: profile?.id,
      };
      const { error } = await supabase.from('targets').insert(payload);
      if (error) throw error;
      await logActivity('target_created', 'target', null, payload);
      toast.success('Target assigned');
      setModalOpen(false);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create target');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkAllocate = async () => {
    if (!data) return;
    const memberIds = bulkTeamId
      ? data.teamMembers.filter((tm) => tm.team_id === bulkTeamId).map((tm) => tm.member_id)
      : data.profiles.filter((p) => p.role === 'member' && p.status === 'active').map((p) => p.id);

    if (memberIds.length === 0) {
      toast.error('No active members matched');
      return;
    }

    setSaving(true);
    try {
      const rows = memberIds.map((member_id) => ({
        scope: 'member' as const,
        event_id: bulkEventId || null,
        member_id,
        target_count: Number(bulkCount),
        created_by: profile?.id,
      }));
      const { error } = await supabase.from('targets').insert(rows);
      if (error) throw error;
      await logActivity('bulk_targets_allocated', 'target', null, { count: rows.length });
      toast.success(`Allocated target of ${bulkCount} to ${rows.length} members`);
      setBulkOpen(false);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bulk allocation failed');
    } finally {
      setSaving(false);
    }
  };

  const handleInlineUpdate = async (t: Target, newVal: number) => {
    if (Number.isNaN(newVal) || newVal < 0) return;
    const { error } = await supabase.from('targets').update({ target_count: newVal }).eq('id', t.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Target updated');
    invalidate();
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('targets').delete().eq('id', id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Target removed');
    invalidate();
  };

  if (isLoading || !data) return <CardGridSkeleton count={4} />;

  const activeMembers = data.profiles.filter((p) => p.role === 'member' && p.status === 'active');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">Targets & Goal Tracking</h1>
          <p className="text-xs text-[#64748B]">
            Automatic calculations using thresholds: Achieved &ge;{thresholds.achieved}%, Almost There &ge;
            {thresholds.almostThere}%, In Progress &ge;{thresholds.inProgress}%.
          </p>
        </div>
        {isManagement && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" leftIcon={<Users className="h-4 w-4" />} onClick={() => setBulkOpen(true)}>
              Bulk Allocate
            </Button>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setModalOpen(true)}>
              Set Target
            </Button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap">
        {(['all', 'program', 'team', 'member', 'daily', 'weekly'] as const).map((sc) => (
          <button
            key={sc}
            type="button"
            onClick={() => setScopeFilter(sc)}
            className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
              scopeFilter === sc
                ? 'bg-[#011E39] text-[#FEFEFE]'
                : 'bg-white border border-slate-200 text-[#64748B] hover:text-[#172033]'
            }`}
          >
            {sc}
          </button>
        ))}
      </div>

      {visibleTargets.length === 0 ? (
        <EmptyState
          icon={<TargetIcon className="h-6 w-6" />}
          title="No targets configured"
          description="Set program, team, member, daily, or weekly targets to automatically track achievement."
          action={
            isManagement ? (
              <Button size="sm" onClick={() => setModalOpen(true)}>
                + Set Target
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {visibleTargets.map((t) => {
            const { completed, pending } = computeTargetProgress(t);
            const metrics = calculateTargetMetrics(completed, t.target_count, thresholds);
            const ev = data.events.find((e) => e.id === t.event_id);
            const team = data.teams.find((tm) => tm.id === t.team_id);
            const member = data.profiles.find((p) => p.id === t.member_id);
            const ownerName = member?.full_name || team?.name || ev?.name || 'Organization';

            return (
              <Card key={t.id}>
                <CardContent className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge tone="purple">{t.scope.toUpperCase()}</Badge>
                        {ev && t.scope !== 'program' && <Badge>{ev.name}</Badge>}
                      </div>
                      <h3 className="mt-1.5 text-sm font-bold text-[#172033]">{ownerName}</h3>
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge
                        tone={
                          metrics.tone === 'success'
                            ? 'success'
                            : metrics.tone === 'primary'
                            ? 'primary'
                            : metrics.tone === 'warning'
                            ? 'warning'
                            : 'danger'
                        }
                      >
                        {metrics.statusLabel}
                      </Badge>
                      {isManagement && (
                        <button
                          type="button"
                          onClick={() => handleDelete(t.id)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <ProgressBar value={metrics.cappedPercentage} tone={metrics.tone} />

                  <div className="grid grid-cols-4 gap-2 rounded-xl bg-slate-50 p-2.5 text-center border border-slate-100">
                    <div>
                      <p className="text-[10px] font-medium text-[#64748B]">Assigned</p>
                      <p className="text-sm font-bold text-[#172033]">{t.target_count}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium text-[#64748B]">Approved</p>
                      <p className="text-sm font-bold text-[#16A36A]">{metrics.completed}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium text-[#64748B]">Pending</p>
                      <p className="text-sm font-bold text-[#E9982F]">{pending}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium text-[#64748B]">Remaining</p>
                      <p className="text-sm font-bold text-[#011E39]">{metrics.remaining}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                    <span>
                      Completion: <strong className="text-[#172033]">{metrics.percentage}%</strong> • Admin approval
                      deducts from Remaining
                    </span>

                    {isManagement ? (
                      <div className="flex items-center gap-1.5">
                        <span>Edit Target:</span>
                        <Input
                          type="number"
                          min={0}
                          defaultValue={t.target_count}
                          onBlur={(e) => {
                            const val = Number(e.target.value);
                            if (val !== t.target_count) handleInlineUpdate(t, val);
                          }}
                          className="w-20 h-7 text-xs text-right"
                        />
                      </div>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Single Target Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Assign Registration Target" size="md">
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Target Scope</Label>
              <Select
                value={formState.scope}
                onChange={(e) => setFormState((s) => ({ ...s, scope: e.target.value as TargetScope }))}
              >
                <option value="program">Overall Program</option>
                <option value="team">Team Target</option>
                <option value="member">Individual Member</option>
                <option value="daily">Daily Member Target</option>
                <option value="weekly">Weekly Member Target</option>
              </Select>
            </div>
            <div>
              <Label>Target Count *</Label>
              <Input
                type="number"
                min={1}
                value={formState.target_count}
                onChange={(e) => setFormState((s) => ({ ...s, target_count: Number(e.target.value) }))}
              />
            </div>

            <div className="sm:col-span-2">
              <Label>Program (Optional)</Label>
              <Select
                value={formState.event_id}
                onChange={(e) => setFormState((s) => ({ ...s, event_id: e.target.value }))}
              >
                <option value="">All Programs</option>
                {data.events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </Select>
            </div>

            {formState.scope === 'team' && (
              <div className="sm:col-span-2">
                <Label>Select Team *</Label>
                <Select
                  value={formState.team_id}
                  onChange={(e) => setFormState((s) => ({ ...s, team_id: e.target.value }))}
                >
                  <option value="">Select team...</option>
                  {data.teams.map((tm) => (
                    <option key={tm.id} value={tm.id}>
                      {tm.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {(formState.scope === 'member' || formState.scope === 'daily' || formState.scope === 'weekly') && (
              <div className="sm:col-span-2">
                <Label>Select Member *</Label>
                <Select
                  value={formState.member_id}
                  onChange={(e) => setFormState((s) => ({ ...s, member_id: e.target.value }))}
                >
                  <option value="">Select member...</option>
                  {activeMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div>
              <Label>Period Start (Optional)</Label>
              <Input
                type="date"
                value={formState.period_start}
                onChange={(e) => setFormState((s) => ({ ...s, period_start: e.target.value }))}
              />
            </div>
            <div>
              <Label>Period End (Optional)</Label>
              <Input
                type="date"
                value={formState.period_end}
                onChange={(e) => setFormState((s) => ({ ...s, period_end: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveTarget} loading={saving}>
              Save Target
            </Button>
          </div>
        </div>
      </Modal>

      {/* Bulk Target Allocation Modal */}
      <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} title="Bulk Target Allocation" size="sm">
        <div className="space-y-4">
          <div>
            <Label>Target Audience</Label>
            <Select value={bulkTeamId} onChange={(e) => setBulkTeamId(e.target.value)}>
              <option value="">All Active Marketing Members</option>
              {data.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  Team: {t.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Program (Optional)</Label>
            <Select value={bulkEventId} onChange={(e) => setBulkEventId(e.target.value)}>
              <option value="">General Target</option>
              {data.events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Target Per Member</Label>
            <Input type="number" min={1} value={bulkCount} onChange={(e) => setBulkCount(Number(e.target.value))} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBulkOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleBulkAllocate} loading={saving}>
              Allocate to All
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
