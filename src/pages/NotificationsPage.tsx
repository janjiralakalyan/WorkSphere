import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bell, BookmarkPlus, CheckCheck, Clock, Megaphone } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useNotifications, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/services/worksphere';
import type { AudienceType } from '@/types/database';
import { formatDateTimeIST, getTodayIST } from '@/utils/ist';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListSkeleton } from '@/components/ui/LoadingState';

export function NotificationsPage() {
  const { profile, isManagement } = useAuth();
  const { data: notifications = [], isLoading, error: notifError } = useNotifications();
  const { data: workspace, isLoading: workspaceLoading, error: workspaceError } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState<AudienceType>('all');
  const [targetIds, setTargetIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [reminding, setReminding] = useState(false);

  useEffect(() => {
    if (searchParams.get('action') === 'announce' && isManagement) {
      setAnnounceOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, isManagement, setSearchParams]);

  const announcementTemplates = useMemo(
    () => (workspace?.templates || []).filter((t) => t.kind === 'announcement'),
    [workspace]
  );

  const filteredNotifications = useMemo(() => {
    if (readFilter === 'unread') return notifications.filter((n) => !n.is_read);
    if (readFilter === 'read') return notifications.filter((n) => n.is_read);
    return notifications;
  }, [notifications, readFilter]);

  const missingTodayCount = useMemo(() => {
    if (!workspace || !isManagement) return 0;
    const today = getTodayIST();
    const submitted = new Set(
      workspace.dailyReports
        .filter((r) => r.report_date === today && r.status !== 'draft')
        .map((r) => r.member_id)
    );
    return workspace.profiles.filter(
      (p) => p.role === 'member' && p.status === 'active' && !submitted.has(p.id)
    ).length;
  }, [workspace, isManagement]);

  const markRead = async (id: string, link?: string | null) => {
    const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    if (error) {
      toast.error(error.message);
      return;
    }
    invalidate();
    if (link && link !== '/notifications') {
      navigate(link);
    }
  };

  const markAllRead = async () => {
    if (!profile) return;
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', profile.id)
      .eq('is_read', false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('All notifications marked as read');
    invalidate();
  };

  const sendDailyReminders = async () => {
    if (!workspace) return;
    const today = getTodayIST();
    const submitted = new Set(
      workspace.dailyReports
        .filter((r) => r.report_date === today && r.status !== 'draft')
        .map((r) => r.member_id)
    );
    const missing = workspace.profiles.filter(
      (p) => p.role === 'member' && p.status === 'active' && !submitted.has(p.id)
    );
    if (missing.length === 0) {
      toast.success('All active members have already submitted today’s report!');
      return;
    }

    setReminding(true);
    try {
      const rows = missing.map((m) => ({
        user_id: m.id,
        type: 'daily_reminder' as const,
        title: 'Daily Work Report Reminder',
        message: `Please submit your WorkSphere daily activity report for ${today}.`,
        link: '/daily-reports?action=submit',
      }));
      const { error } = await supabase.from('notifications').insert(rows);
      if (error) throw error;
      await logActivity('daily_reminder_sent', 'notification', null, { count: rows.length });
      toast.success(`Sent daily report reminder to ${rows.length} member(s)`);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send reminders');
    } finally {
      setReminding(false);
    }
  };

  const handleSaveAnnouncementTemplate = async () => {
    if (!title.trim() || !message.trim()) {
      toast.error('Enter title and message before saving template');
      return;
    }
    const { error } = await supabase.from('smart_templates').insert({
      kind: 'announcement',
      name: title.trim(),
      payload: { title: title.trim(), message: message.trim() },
      created_by: profile?.id,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Saved as Announcement Template');
    invalidate();
  };

  const sendAnnouncement = async () => {
    if (!title.trim() || !message.trim()) {
      toast.error('Enter announcement title and message');
      return;
    }
    if (audience !== 'all' && targetIds.length === 0) {
      toast.error(`Select at least one recipient for "${audience}" audience`);
      return;
    }
    setSending(true);
    try {
      const { error } = await supabase.rpc('dispatch_announcement', {
        p_title: title.trim(),
        p_message: message.trim(),
        p_audience_type: audience,
        p_target_ids: audience === 'all' ? [] : targetIds,
      });
      if (error) throw error;
      toast.success('Announcement dispatched to selected audience!');
      setAnnounceOpen(false);
      setTitle('');
      setMessage('');
      setTargetIds([]);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send announcement');
    } finally {
      setSending(false);
    }
  };

  if (isLoading || workspaceLoading) return <ListSkeleton rows={5} />;

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">Notifications & Announcements</h1>
          <p className="text-xs text-[#64748B]">
            {unreadCount} unread notification(s) • Real-time alerts synced across WorkSphere.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {unreadCount > 0 && (
            <Button variant="outline" leftIcon={<CheckCheck className="h-4 w-4" />} onClick={markAllRead}>
              Mark All Read
            </Button>
          )}
          {isManagement && missingTodayCount > 0 && (
            <Button
              variant="outline"
              leftIcon={<Clock className="h-4 w-4" />}
              loading={reminding}
              onClick={sendDailyReminders}
            >
              Remind Missing Reports ({missingTodayCount})
            </Button>
          )}
          {isManagement && (
            <Button leftIcon={<Megaphone className="h-4 w-4" />} onClick={() => setAnnounceOpen(true)}>
              Send Announcement
            </Button>
          )}
        </div>
      </div>

      {(notifError || workspaceError) && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          Failed to load notifications:{' '}
          {(notifError || workspaceError) instanceof Error
            ? (notifError || workspaceError)?.message
            : 'Unknown error'}
        </div>
      )}

      {/* Announcements Board */}
      {workspace && workspace.announcements.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recent Management Announcements ({workspace.announcements.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {workspace.announcements.slice(0, 5).map((ann) => {
              const sender = workspace.profiles.find((p) => p.id === ann.created_by);
              return (
                <div key={ann.id} className="rounded-xl border border-[#FCA622]/35 bg-[#FCA622]/10 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#172033]">{ann.title}</span>
                    <Badge tone="primary">{ann.audience_type || 'all'}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-700">{ann.message}</p>
                  <p className="mt-1.5 text-[10px] text-[#64748B]">
                    {sender ? `Sent by ${sender.full_name} • ` : ''}
                    {formatDateTimeIST(ann.created_at)}
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5">
        {(
          [
            ['all', `All (${notifications.length})`],
            ['unread', `Unread (${unreadCount})`],
            ['read', `Read (${notifications.length - unreadCount})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setReadFilter(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              readFilter === key
                ? 'bg-[#011E39] text-[#FEFEFE]'
                : 'bg-white border border-slate-200 text-[#64748B] hover:text-[#172033]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Personal Notification Inbox */}
      {filteredNotifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title={readFilter === 'unread' ? 'No unread notifications' : 'No notifications'}
          description="You are all caught up. Task assignments, report updates, announcements, and deadlines will show here."
        />
      ) : (
        <div className="space-y-2">
          {filteredNotifications.map((n) => (
            <div
              key={n.id}
              onClick={() => markRead(n.id, n.link)}
              className={`flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-3 rounded-xl border p-3.5 sm:p-4 cursor-pointer transition-colors ${
                n.is_read
                  ? 'border-slate-200 bg-white hover:bg-slate-50'
                  : 'border-[#E9982F]/50 bg-[#FCA622]/[0.07] hover:bg-[#FCA622]/[0.12]'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {!n.is_read && <span className="h-2 w-2 rounded-full bg-[#FCA622]" />}
                  <span className="text-sm font-semibold text-[#172033]">{n.title}</span>
                  <Badge>{(n.type || 'notification').replace(/_/g, ' ')}</Badge>
                </div>
                <p className="text-xs text-slate-600">{n.message}</p>
              </div>
              <span className="text-[11px] text-[#64748B] whitespace-nowrap">
                {formatDateTimeIST(n.created_at)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Announcement Composer Modal */}
      <Modal open={announceOpen} onClose={() => setAnnounceOpen(false)} title="Send Announcement" size="md">
        <div className="space-y-4">
          {announcementTemplates.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 border border-slate-200">
              <span className="text-xs font-medium">Load Template:</span>
              <Select
                className="w-full sm:w-56 h-8 text-xs"
                defaultValue=""
                onChange={(e) => {
                  const tpl = announcementTemplates.find((t) => t.id === e.target.value);
                  if (!tpl) return;
                  setTitle(String(tpl.payload.title || ''));
                  setMessage(String(tpl.payload.message || ''));
                }}
              >
                <option value="">Choose template...</option>
                {announcementTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div>
            <Label>Title *</Label>
            <Input
              placeholder="e.g. Weekend Bootcamp Push — Final 48 Hours!"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div>
            <Label>Target Audience</Label>
            <Select
              value={audience}
              onChange={(e) => {
                setAudience(e.target.value as AudienceType);
                setTargetIds([]);
              }}
            >
              <option value="all">All Organization Members</option>
              <option value="teams">Selected Teams</option>
              <option value="programs">Selected Programs</option>
              <option value="members">Individual Members</option>
            </Select>
          </div>

          {audience !== 'all' && workspace && (
            <div>
              <Label>Select Recipients</Label>
              <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 p-2 space-y-1">
                {audience === 'teams' &&
                  workspace.teams.map((t) => (
                    <label key={t.id} className="flex items-center gap-2 text-xs px-1.5 py-0.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={targetIds.includes(t.id)}
                        onChange={(e) =>
                          setTargetIds((p) => (e.target.checked ? [...p, t.id] : p.filter((x) => x !== t.id)))
                        }
                      />
                      <span>{t.name}</span>
                    </label>
                  ))}
                {audience === 'programs' &&
                  workspace.events.map((ev) => (
                    <label key={ev.id} className="flex items-center gap-2 text-xs px-1.5 py-0.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={targetIds.includes(ev.id)}
                        onChange={(e) =>
                          setTargetIds((p) => (e.target.checked ? [...p, ev.id] : p.filter((x) => x !== ev.id)))
                        }
                      />
                      <span>{ev.name}</span>
                    </label>
                  ))}
                {audience === 'members' &&
                  workspace.profiles
                    .filter((m) => m.status === 'active')
                    .map((m) => (
                      <label key={m.id} className="flex items-center gap-2 text-xs px-1.5 py-0.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={targetIds.includes(m.id)}
                          onChange={(e) =>
                            setTargetIds((p) => (e.target.checked ? [...p, m.id] : p.filter((x) => x !== m.id)))
                          }
                        />
                        <span>
                          {m.full_name} {m.employee_id ? `(${m.employee_id})` : ''}
                        </span>
                      </label>
                    ))}
              </div>
            </div>
          )}

          <div>
            <Label>Announcement Message *</Label>
            <Textarea
              rows={4}
              placeholder="Write a clear message for the team..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              leftIcon={<BookmarkPlus className="h-4 w-4" />}
              onClick={handleSaveAnnouncementTemplate}
            >
              Save Template
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setAnnounceOpen(false)}>
                Cancel
              </Button>
              <Button onClick={sendAnnouncement} loading={sending} leftIcon={<Megaphone className="h-4 w-4" />}>
                Dispatch Announcement
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
