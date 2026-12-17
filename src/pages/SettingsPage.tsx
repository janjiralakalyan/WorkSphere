import { useEffect, useState } from 'react';
import { History, Save, Settings as SettingsIcon, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useActivityLogs, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { updatePlatformSettings } from '@/services/worksphere';
import { formatDateTimeIST } from '@/utils/ist';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Label } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/LoadingState';

export function SettingsPage() {
  const { profile, settings, isAdmin, refreshSettings } = useAuth();
  const { data: workspace } = useWorkspaceBundle();
  const { data: logs = [], isLoading: logsLoading } = useActivityLogs();

  const [formState, setFormState] = useState({
    company_name: 'WorkSphere',
    tagline: 'One Workspace. Every Team. Every Target.',
    achieved_threshold: 100,
    almost_there_threshold: 75,
    in_progress_threshold: 40,
    allow_members_view_team_perf: false,
    daily_report_reminder_time: '18:00:00',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings) {
      setFormState({
        company_name: settings.company_name,
        tagline: settings.tagline,
        achieved_threshold: settings.achieved_threshold,
        almost_there_threshold: settings.almost_there_threshold,
        in_progress_threshold: settings.in_progress_threshold,
        allow_members_view_team_perf: settings.allow_members_view_team_perf,
        daily_report_reminder_time: settings.daily_report_reminder_time,
      });
    }
  }, [settings]);

  const handleSave = async () => {
    if (!profile || !isAdmin) return;
    setSaving(true);
    try {
      await updatePlatformSettings(formState, profile.id);
      await refreshSettings();
      toast.success('Platform settings saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#172033]">Platform Settings & Audit Logs</h1>
        <p className="text-xs text-[#64748B]">
          Configure target achievement thresholds, member visibility rules, and inspect immutable audit logs.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <SettingsIcon className="h-4 w-4 text-[#E9982F]" />
            <div>
              <CardTitle>Organization & Target Threshold Configuration</CardTitle>
              <CardDescription>
                {isAdmin
                  ? 'Admin controls for platform-wide thresholds and permissions'
                  : 'View-only mode — only Admin can modify platform settings'}
              </CardDescription>
            </div>
          </div>
          {isAdmin && (
            <Button size="sm" leftIcon={<Save className="h-4 w-4" />} onClick={handleSave} loading={saving}>
              Save Settings
            </Button>
          )}
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Label>Organization Name</Label>
            <Input
              disabled={!isAdmin}
              value={formState.company_name}
              onChange={(e) => setFormState((s) => ({ ...s, company_name: e.target.value }))}
            />
          </div>
          <div className="sm:col-span-2">
            <Label>Tagline</Label>
            <Input
              disabled={!isAdmin}
              value={formState.tagline}
              onChange={(e) => setFormState((s) => ({ ...s, tagline: e.target.value }))}
            />
          </div>
          <div>
            <Label>Target Achieved Threshold (%)</Label>
            <Input
              type="number"
              disabled={!isAdmin}
              value={formState.achieved_threshold}
              onChange={(e) => setFormState((s) => ({ ...s, achieved_threshold: Number(e.target.value) }))}
            />
          </div>
          <div>
            <Label>Almost There Threshold (%)</Label>
            <Input
              type="number"
              disabled={!isAdmin}
              value={formState.almost_there_threshold}
              onChange={(e) =>
                setFormState((s) => ({ ...s, almost_there_threshold: Number(e.target.value) }))
              }
            />
          </div>
          <div>
            <Label>In Progress Threshold (%)</Label>
            <Input
              type="number"
              disabled={!isAdmin}
              value={formState.in_progress_threshold}
              onChange={(e) =>
                setFormState((s) => ({ ...s, in_progress_threshold: Number(e.target.value) }))
              }
            />
          </div>
          <div>
            <Label>Daily Report Reminder Time (IST)</Label>
            <Input
              type="time"
              disabled={!isAdmin}
              value={formState.daily_report_reminder_time.slice(0, 5)}
              onChange={(e) =>
                setFormState((s) => ({ ...s, daily_report_reminder_time: `${e.target.value}:00` }))
              }
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 p-3.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={formState.allow_members_view_team_perf}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, allow_members_view_team_perf: e.target.checked }))
                }
              />
              <span>
                Allow Marketing Members globally to view Team Performance analytics & teammate progress
              </span>
            </label>
          </div>
        </CardContent>
      </Card>

      {/* Immutable Audit Trail */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#64748B]" />
            <div>
              <CardTitle>Security & Activity Audit Logs</CardTitle>
              <CardDescription>Read-only organization audit trail</CardDescription>
            </div>
          </div>
          <Badge tone="success">
            <ShieldCheck className="h-3 w-3" /> Immutable
          </Badge>
        </CardHeader>
        <CardContent>
          {logsLoading ? (
            <div className="space-y-2.5 py-2">
              {Array.from({ length: 5 }).map((_, idx) => (
                <Skeleton key={idx} className="h-10 w-full rounded-lg" />
              ))}
            </div>
          ) : logs.length === 0 ? (
            <p className="text-xs text-[#64748B] py-4">No audit events recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {logs.map((log) => {
                const actor = workspace?.profiles.find((p) => p.id === log.actor_id);
                return (
                  <div key={log.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                    <div>
                      <span className="font-semibold text-[#172033]">{actor?.full_name || 'System'}</span>{' '}
                      <span className="text-[#64748B]">performed</span>{' '}
                      <Badge tone="primary">{log.action}</Badge>{' '}
                      <span className="text-[#64748B]">on {log.entity_type}</span>
                      {log.details && Object.keys(log.details).length > 0 && (
                        <span className="ml-2 text-[11px] text-slate-500">
                          ({Object.entries(log.details)
                            .slice(0, 3)
                            .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
                            .join(' • ')})
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-[#64748B]">{formatDateTimeIST(log.created_at)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
