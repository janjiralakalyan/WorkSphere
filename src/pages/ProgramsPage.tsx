import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Archive,
  BookmarkPlus,
  CalendarRange,
  Copy,
  Edit3,
  ExternalLink,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/services/worksphere';
import { EVENT_CATEGORIES } from '@/constants/app';
import type { EventMode, EventStatus, WorkEvent } from '@/types/database';
import { formatDateIST, getDaysRemaining } from '@/utils/ist';
import { getEventRegistrationStats } from '@/utils/metrics';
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

const eventSchema = z.object({
  name: z.string().min(2, 'Program name is required'),
  description: z.string().optional(),
  category: z.string().min(1),
  event_date: z.string().optional(),
  registration_start_date: z.string().optional(),
  registration_deadline: z.string().optional(),
  venue: z.string().optional(),
  mode: z.enum(['online', 'offline', 'hybrid']),
  registration_url: z.string().optional(),
  total_target: z.coerce.number().int().min(0),
  status: z.enum(['draft', 'upcoming', 'active', 'completed', 'cancelled', 'archived']),
  notes: z.string().optional(),
});

type EventFormValues = z.infer<typeof eventSchema>;

export function ProgramsPage() {
  const { profile, settings, isManagement } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkEvent | null>(null);
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WorkEvent | null>(null);

  const thresholds = extractThresholds(settings);

  const form = useForm<EventFormValues>({
    resolver: zodResolver(eventSchema) as never,
    defaultValues: {
      name: '',
      description: '',
      category: 'Workshop',
      mode: 'online',
      total_target: 100,
      status: 'upcoming',
      venue: '',
      registration_url: '',
      notes: '',
    },
  });

  const openCreateModal = () => {
    setEditing(null);
    setSelectedTeamIds([]);
    setSelectedMemberIds([]);
    form.reset({
      name: '',
      description: '',
      category: 'Workshop',
      event_date: '',
      registration_start_date: '',
      registration_deadline: '',
      venue: '',
      mode: 'online',
      registration_url: '',
      total_target: 100,
      status: 'upcoming',
      notes: '',
    });
    setModalOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('action') === 'create' && isManagement) {
      openCreateModal();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, isManagement]);

  const openEditModal = (ev: WorkEvent) => {
    setEditing(ev);
    const assigns = (data?.eventAssignments || []).filter((a) => a.event_id === ev.id);
    setSelectedTeamIds(assigns.map((a) => a.team_id).filter(Boolean) as string[]);
    setSelectedMemberIds(assigns.map((a) => a.member_id).filter(Boolean) as string[]);
    form.reset({
      name: ev.name,
      description: ev.description || '',
      category: ev.category,
      event_date: ev.event_date || '',
      registration_start_date: ev.registration_start_date || '',
      registration_deadline: ev.registration_deadline || '',
      venue: ev.venue || '',
      mode: ev.mode,
      registration_url: ev.registration_url || '',
      total_target: ev.total_target,
      status: ev.status,
      notes: ev.notes || '',
    });
    setModalOpen(true);
  };

  const visibleEvents = useMemo(() => {
    if (!data) return [];
    let list = data.events;
    if (!isManagement && profile) {
      const myTeamIds = new Set(
        data.teamMembers.filter((tm) => tm.member_id === profile.id).map((tm) => tm.team_id)
      );
      const allowedIds = new Set(
        data.eventAssignments
          .filter((ea) => ea.member_id === profile.id || (ea.team_id && myTeamIds.has(ea.team_id)))
          .map((ea) => ea.event_id)
      );
      list = list.filter((e) => allowedIds.has(e.id));
    }

    return list.filter((e) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return e.name.toLowerCase().includes(q) || e.category.toLowerCase().includes(q);
      }
      return true;
    });
  }, [data, isManagement, profile, statusFilter, query]);

  const eventTemplates = useMemo(
    () => (data?.templates || []).filter((t) => t.kind === 'event'),
    [data]
  );

  const applyTemplate = (tplId: string) => {
    const tpl = eventTemplates.find((t) => t.id === tplId);
    if (!tpl) return;
    const p = tpl.payload;
    form.setValue('category', String(p.category || 'Workshop'));
    form.setValue('mode', (p.mode as EventMode) || 'online');
    form.setValue('total_target', Number(p.total_target || 100));
    form.setValue('description', String(p.description || ''));
    form.setValue('venue', String(p.venue || ''));
    form.setValue('notes', String(p.notes || ''));
    toast.success(`Loaded template: ${tpl.name}`);
  };

  const handleSaveAsTemplate = async () => {
    const values = form.getValues();
    if (!values.name) {
      toast.error('Enter a program name first');
      return;
    }
    const { error } = await supabase.from('smart_templates').insert({
      kind: 'event',
      name: `${values.name} Template`,
      payload: {
        category: values.category,
        mode: values.mode,
        total_target: values.total_target,
        description: values.description,
        venue: values.venue,
        notes: values.notes,
      },
      created_by: profile?.id,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Saved as reusable Event Template');
    invalidate();
  };

  const onSubmit = async (values: EventFormValues) => {
    setSaving(true);
    try {
      const payload = {
        name: values.name.trim(),
        description: values.description || null,
        category: values.category,
        event_date: values.event_date || null,
        registration_start_date: values.registration_start_date || null,
        registration_deadline: values.registration_deadline || null,
        venue: values.venue || null,
        mode: values.mode,
        registration_url: values.registration_url || null,
        total_target: values.total_target,
        status: values.status,
        notes: values.notes || null,
      };

      let eventId = editing?.id;
      if (editing) {
        const { error } = await supabase.from('events').update(payload).eq('id', editing.id);
        if (error) throw error;
        await supabase.from('event_assignments').delete().eq('event_id', editing.id);
        await logActivity('event_updated', 'event', editing.id, { name: payload.name });
      } else {
        const { data: created, error } = await supabase
          .from('events')
          .insert({ ...payload, created_by: profile?.id })
          .select()
          .single();
        if (error) throw error;
        eventId = created.id;
        await logActivity('event_created', 'event', eventId, { name: payload.name });
      }

      if (eventId) {
        const assignRows = [
          ...selectedTeamIds.map((team_id) => ({
            event_id: eventId!,
            team_id,
            assigned_by: profile?.id,
          })),
          ...selectedMemberIds.map((member_id) => ({
            event_id: eventId!,
            member_id,
            assigned_by: profile?.id,
          })),
        ];
        if (assignRows.length > 0) {
          const { error: assignErr } = await supabase.from('event_assignments').insert(assignRows);
          if (assignErr) throw assignErr;
        }
      }

      toast.success(editing ? 'Program updated' : 'Program created');
      setModalOpen(false);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save program');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (ev: WorkEvent) => {
    const { data: newId, error } = await supabase.rpc('duplicate_event', {
      p_source_event_id: ev.id,
      p_new_name: `${ev.name} (Copy)`,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Program duplicated with team, target, and task templates!');
    invalidate();
    if (newId) navigate(`/programs/${newId}`);
  };

  const handleQuickStatus = async (ev: WorkEvent, status: EventStatus) => {
    const { error } = await supabase.from('events').update({ status }).eq('id', ev.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Program marked ${status}`);
    invalidate();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from('events').delete().eq('id', deleteTarget.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await logActivity('event_deleted', 'event', deleteTarget.id, { name: deleteTarget.name });
    toast.success('Program deleted');
    setDeleteTarget(null);
    invalidate();
  };

  if (isLoading || !data) return <CardGridSkeleton count={6} />;

  const activeMembers = data.profiles.filter((p) => p.role === 'member' && p.status === 'active');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">
            {isManagement ? 'Programs & Events' : 'My Assigned Programs'}
          </h1>
          <p className="text-xs text-[#64748B]">
            Manage workshops, bootcamps, seminars, targets, and team assignments.
          </p>
        </div>
        {isManagement && (
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
            Create Event
          </Button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search programs by name or category..."
            className="pl-9"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap w-full sm:w-auto">
          {(['all', 'active', 'upcoming', 'draft', 'completed', 'archived'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#011E39] text-[#FEFEFE]'
                  : 'bg-white border border-slate-200 text-[#64748B] hover:text-[#010B1C]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {visibleEvents.length === 0 ? (
        <EmptyState
          icon={<CalendarRange className="h-6 w-6" />}
          title="No programs available"
          description={
            isManagement
              ? 'Create your first workshop, bootcamp, or seminar to begin assigning teams and tracking registrations.'
              : 'You have not been assigned to any programs yet.'
          }
          action={
            isManagement ? (
              <Button size="sm" onClick={openCreateModal}>
                + Create Event
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleEvents.map((ev) => {
            const stats = getEventRegistrationStats(ev.id, data.registrations, data.registrationCounts);
            const metrics = calculateTargetMetrics(stats.verified, ev.total_target, thresholds);
            const daysLeft = getDaysRemaining(ev.registration_deadline);
            const assigns = data.eventAssignments.filter((a) => a.event_id === ev.id);

            return (
              <Card key={ev.id} className="flex flex-col justify-between hover:border-[#E9982F]/50 transition-all">
                <CardContent className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge tone="purple">{ev.category}</Badge>
                        <Badge tone={getStatusBadgeTone(ev.status)} dot>
                          {ev.status}
                        </Badge>
                      </div>
                      <h3
                        onClick={() => navigate(`/programs/${ev.id}`)}
                        className="mt-2.5 text-base font-bold text-[#010B1C] hover:text-[#E9982F] cursor-pointer truncate"
                      >
                        {ev.name}
                      </h3>
                      <p className="mt-1 text-xs text-[#64748B] line-clamp-2">
                        {ev.description || 'No description provided.'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#64748B]">
                        Verified: <strong className="text-[#172033]">{stats.verified}</strong> / {ev.total_target}
                      </span>
                      <span className="font-semibold text-[#172033]">{metrics.percentage}%</span>
                    </div>
                    <ProgressBar value={metrics.cappedPercentage} tone={metrics.tone} height="sm" />
                    <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                      <span>{stats.reported} reported total</span>
                      <span>{metrics.remaining} remaining</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                    <div>
                      <p className="text-[10px] uppercase text-[#64748B]">Event Date</p>
                      <p className="font-medium text-[#172033]">{formatDateIST(ev.event_date)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#64748B]">Deadline</p>
                      <p className="font-medium text-[#172033]">
                        {ev.registration_deadline
                          ? daysLeft !== null && daysLeft >= 0
                            ? `${daysLeft}d left`
                            : formatDateIST(ev.registration_deadline)
                          : 'Not set'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#64748B]">Mode</p>
                      <p className="font-medium capitalize text-[#172033]">{ev.mode}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#64748B]">Assigned</p>
                      <p className="font-medium text-[#172033]">{assigns.length} units</p>
                    </div>
                  </div>
                </CardContent>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-3 bg-slate-50/40">
                  <Button size="xs" variant="outline" onClick={() => navigate(`/programs/${ev.id}`)}>
                    Dashboard
                  </Button>
                  {isManagement && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Edit Event"
                        onClick={() => openEditModal(ev)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-[#172033] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Duplicate Event"
                        onClick={() => handleDuplicate(ev)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-[#011E39] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      {ev.status !== 'archived' && (
                        <button
                          type="button"
                          title="Archive Event"
                          onClick={() => handleQuickStatus(ev, 'archived')}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-amber-600 cursor-pointer"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Delete Event"
                        onClick={() => setDeleteTarget(ev)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-[#EF4444] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  {!isManagement && ev.registration_url && (
                    <a
                      href={ev.registration_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#011E39] hover:text-[#E9982F] hover:underline"
                    >
                      Reg Link <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Program Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Program / Event' : 'Create Program / Event'}
        description="Configure targets, deadlines, and assign teams or individual members."
        size="xl"
      >
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
          {!editing && eventTemplates.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 rounded-xl bg-slate-50 p-3 border border-slate-200">
              <span className="text-xs font-medium text-[#172033]">Load from Event Template:</span>
              <Select
                className="w-full sm:w-60 h-8 text-xs"
                defaultValue=""
                onChange={(e) => applyTemplate(e.target.value)}
              >
                <option value="">Choose template...</option>
                {eventTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Program Name *</Label>
              <Input placeholder="e.g. National AI Career Bootcamp 2026" {...form.register('name')} />
              {form.formState.errors.name && (
                <p className="mt-1 text-xs text-[#EF4444]">{form.formState.errors.name.message}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <Label>Program Description</Label>
              <Textarea rows={2} placeholder="Key highlights, target audience, outcomes..." {...form.register('description')} />
            </div>

            <div>
              <Label>Program Category</Label>
              <Select {...form.register('category')}>
                {EVENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Program Status</Label>
              <Select {...form.register('status')}>
                <option value="draft">Draft</option>
                <option value="upcoming">Upcoming</option>
                <option value="active">Active</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
                <option value="archived">Archived</option>
              </Select>
            </div>

            <div>
              <Label>Mode</Label>
              <Select {...form.register('mode')}>
                <option value="online">Online</option>
                <option value="offline">Offline</option>
                <option value="hybrid">Hybrid</option>
              </Select>
            </div>

            <div>
              <Label>Total Registration Target *</Label>
              <Input type="number" min={0} {...form.register('total_target')} />
            </div>

            <div>
              <Label>Event Date</Label>
              <Input type="date" {...form.register('event_date')} />
            </div>

            <div>
              <Label>Registration Start Date</Label>
              <Input type="date" {...form.register('registration_start_date')} />
            </div>

            <div>
              <Label>Registration Deadline</Label>
              <Input type="date" {...form.register('registration_deadline')} />
            </div>

            <div>
              <Label>Venue / Platform</Label>
              <Input placeholder="Auditorium / Zoom / Google Meet" {...form.register('venue')} />
            </div>

            <div className="sm:col-span-2">
              <Label>Registration URL</Label>
              <Input placeholder="https://..." {...form.register('registration_url')} />
            </div>

            <div>
              <Label>Assign Teams</Label>
              <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 p-2 space-y-1">
                {data.teams.length === 0 ? (
                  <p className="text-xs text-[#64748B] p-1">No teams created yet</p>
                ) : (
                  data.teams.map((t) => (
                    <label key={t.id} className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedTeamIds.includes(t.id)}
                        onChange={(e) =>
                          setSelectedTeamIds((prev) =>
                            e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)
                          )
                        }
                      />
                      <span>{t.name}</span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div>
              <Label>Assign Individual Members</Label>
              <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 p-2 space-y-1">
                {activeMembers.length === 0 ? (
                  <p className="text-xs text-[#64748B] p-1">No active members yet</p>
                ) : (
                  activeMembers.map((m) => (
                    <label key={m.id} className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedMemberIds.includes(m.id)}
                        onChange={(e) =>
                          setSelectedMemberIds((prev) =>
                            e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                          )
                        }
                      />
                      <span>{m.full_name}</span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div className="sm:col-span-2">
              <Label>Additional Notes</Label>
              <Textarea rows={2} placeholder="Guidelines or instructions for marketing teams..." {...form.register('notes')} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<BookmarkPlus className="h-4 w-4" />}
              onClick={handleSaveAsTemplate}
            >
              Save as Template
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                {editing ? 'Save Changes' : 'Create Program'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Program"
        description={`Are you sure you want to permanently delete "${deleteTarget?.name}"? Associated assignments and registration records for this event will also be removed.`}
        confirmLabel="Delete Program"
      />
    </div>
  );
}
