import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRightLeft, Award, Target, UsersRound } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { getMemberEffectiveTarget, getMemberVerifiedRegistrations, getTeamEffectiveTarget } from '@/utils/metrics';
import { calculateTargetMetrics, extractThresholds } from '@/utils/targets';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { StatCard } from '@/components/ui/StatCard';
import { Button } from '@/components/ui/Button';
import { Badge, getStatusBadgeTone } from '@/components/ui/Badge';
import { Avatar } from '@/components/ui/Avatar';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Modal } from '@/components/ui/Modal';
import { Label, Select } from '@/components/ui/Input';
import { DashboardSkeleton } from '@/components/ui/LoadingState';
import { EmptyState } from '@/components/ui/EmptyState';

export function TeamDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { settings, isManagement } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();
  const thresholds = extractThresholds(settings);

  const [moveMemberId, setMoveMemberId] = useState<string | null>(null);
  const [targetTeamId, setTargetTeamId] = useState('');

  const team = useMemo(() => data?.teams.find((t) => t.id === id), [data, id]);

  const analytics = useMemo(() => {
    if (!data || !team) return null;

    const leader = data.profiles.find((p) => p.id === team.leader_id);
    const memberIds = data.teamMembers.filter((tm) => tm.team_id === team.id).map((tm) => tm.member_id);
    const members = data.profiles.filter((p) => memberIds.includes(p.id));

    const memberStats = members
      .map((m) => {
        const verified = getMemberVerifiedRegistrations(m.id, data.registrations, data.registrationCounts);
        const mTarget = getMemberEffectiveTarget(m.id, data.targets);
        const metrics = calculateTargetMetrics(verified, mTarget, thresholds);
        return { member: m, name: m.full_name.split(' ')[0], ...metrics };
      })
      .sort((a, b) => b.completed - a.completed);

    const totalVerified = memberStats.reduce((s, m) => s + m.completed, 0);
    const teamTarget = getTeamEffectiveTarget(team.id, data.targets);
    const teamMetrics = calculateTargetMetrics(totalVerified, teamTarget, thresholds);

    const assignedEvents = data.events.filter((ev) =>
      data.eventAssignments.some((ea) => ea.team_id === team.id && ea.event_id === ev.id)
    );

    const pendingReports = data.dailyReports.filter(
      (r) => memberIds.includes(r.member_id) && (r.status === 'submitted' || r.status === 'under_review')
    );

    return {
      leader,
      memberStats,
      teamMetrics,
      assignedEvents,
      pendingReports,
      bestMember: memberStats[0] || null,
    };
  }, [data, team, thresholds]);

  if (isLoading) return <DashboardSkeleton cards={4} />;
  if (!team || !analytics || !data) {
    return (
      <EmptyState
        title="Team not found"
        description="This team may have been removed."
        action={<Button onClick={() => navigate('/teams')}>Back to Teams</Button>}
      />
    );
  }

  const handleMoveMember = async () => {
    if (!moveMemberId || !targetTeamId) return;
    await supabase.from('team_members').delete().eq('team_id', team.id).eq('member_id', moveMemberId);
    const { error } = await supabase.from('team_members').upsert(
      { team_id: targetTeamId, member_id: moveMemberId, role_in_team: 'member' },
      { onConflict: 'team_id,member_id' }
    );
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Member moved to selected team');
    setMoveMemberId(null);
    invalidate();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button size="sm" variant="outline" onClick={() => navigate('/teams')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-[#172033]">{team.name}</h1>
              <Badge tone={getStatusBadgeTone(team.status)} dot>
                {team.status}
              </Badge>
            </div>
            <p className="text-xs text-[#64748B]">
              Leader: {analytics.leader?.full_name || 'Unassigned'} • {analytics.memberStats.length} Members
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label="Team Target"
          value={analytics.teamMetrics.target}
          sublabel={`${analytics.teamMetrics.remaining} remaining`}
          icon={<Target className="h-5 w-5" />}
          tone="primary"
        />
        <StatCard
          label="Actual Verified Registrations"
          value={analytics.teamMetrics.completed}
          sublabel={`${analytics.teamMetrics.percentage}% completion`}
          icon={<UsersRound className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="Top Performer"
          value={analytics.bestMember ? analytics.bestMember.member.full_name.split(' ')[0] : '—'}
          sublabel={analytics.bestMember ? `${analytics.bestMember.completed} verified` : 'No data yet'}
          icon={<Award className="h-5 w-5" />}
          tone="warning"
        />
        <StatCard
          label="Pending Reports"
          value={analytics.pendingReports.length}
          sublabel="From team members"
          icon={<UsersRound className="h-5 w-5" />}
          tone={analytics.pendingReports.length > 0 ? 'warning' : 'success'}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Member Registrations Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="h-56 sm:h-64">
            {analytics.memberStats.length === 0 ? (
              <p className="text-xs text-[#64748B]">Add members to visualize team chart.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.memberStats}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="completed" name="Verified" fill="#011E39" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="target" name="Target" fill="#FBCC74" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Assigned Programs ({analytics.assignedEvents.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {analytics.assignedEvents.length === 0 ? (
              <p className="text-xs text-[#64748B]">No programs assigned to this team yet.</p>
            ) : (
              analytics.assignedEvents.map((ev) => (
                <div
                  key={ev.id}
                  onClick={() => navigate(`/programs/${ev.id}`)}
                  className="flex items-center justify-between rounded-xl border border-slate-100 p-3 hover:bg-slate-50 cursor-pointer text-xs"
                >
                  <span className="font-semibold text-[#172033]">{ev.name}</span>
                  <Badge tone={getStatusBadgeTone(ev.status)}>{ev.status}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Team Members Performance</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {analytics.memberStats.map((ms) => (
            <div key={ms.member.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 rounded-xl border border-slate-100 p-3.5">
              <div className="flex items-center gap-3 min-w-0 sm:min-w-[200px]">
                <Avatar name={ms.member.full_name} avatarPath={ms.member.avatar_url} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#172033]">{ms.member.full_name}</p>
                  <p className="truncate text-xs text-[#64748B]">{ms.member.email}</p>
                </div>
              </div>
              <div className="w-full sm:flex-1 sm:min-w-[180px] sm:max-w-xs space-y-1">
                <div className="flex justify-between text-xs">
                  <span>{ms.completed} / {ms.target} verified</span>
                  <span className="font-semibold">{ms.percentage}%</span>
                </div>
                <ProgressBar value={ms.cappedPercentage} tone={ms.tone} height="sm" />
              </div>
              {isManagement && data.teams.length > 1 && (
                <Button
                  size="xs"
                  variant="outline"
                  leftIcon={<ArrowRightLeft className="h-3 w-3" />}
                  onClick={() => {
                    setMoveMemberId(ms.member.id);
                    setTargetTeamId(data.teams.find((t) => t.id !== team.id)?.id || '');
                  }}
                >
                  Move Team
                </Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <Modal open={Boolean(moveMemberId)} onClose={() => setMoveMemberId(null)} title="Move Member to Another Team" size="sm">
        <div className="space-y-4">
          <div>
            <Label>Destination Team</Label>
            <Select value={targetTeamId} onChange={(e) => setTargetTeamId(e.target.value)}>
              {data.teams
                .filter((t) => t.id !== team.id)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setMoveMemberId(null)}>
              Cancel
            </Button>
            <Button onClick={handleMoveMember}>Confirm Move</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
