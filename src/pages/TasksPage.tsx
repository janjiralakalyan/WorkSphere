import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  BookmarkPlus,
  Calendar as CalendarIcon,
  CheckSquare,
  Columns3,
  List,
  Plus,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/services/worksphere';
import type { Task, TaskPriority, TaskStatus } from '@/types/database';
import { formatDateIST, getTodayIST } from '@/utils/ist';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, getStatusBadgeTone } from '@/components/ui/Badge';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListSkeleton } from '@/components/ui/LoadingState';

const taskSchema = z.object({
  title: z.string().min(2, 'Task title is required'),
  description: z.string().optional(),
  event_id: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']),
  start_date: z.string().optional(),
  deadline: z.string().optional(),
  expected_registrations: z.coerce.number().int().min(0),
  status: z.enum(['not_started', 'in_progress', 'completed', 'pending_review', 'overdue']),
});

type TaskFormValues = z.infer<typeof taskSchema>;

const TASK_STATUSES: Array<{ key: TaskStatus; label: string }> = [
  { key: 'not_started', label: 'Not Started' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'pending_review', label: 'Pending Review' },
  { key: 'completed', label: 'Completed' },
  { key: 'overdue', label: 'Overdue' },
];

export function TasksPage() {
  const { profile, isManagement } = useAuth();
  const { data, isLoading } = useWorkspaceBundle();
  const invalidate = useInvalidateWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const [viewMode, setViewMode] = useState<'list' | 'kanban' | 'calendar'>('list');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);

  const form = useForm<TaskFormValues>({
    resolver: zodResolver(taskSchema) as never,
    defaultValues: {
      title: '',
      description: '',
      event_id: '',
      priority: 'medium',
      start_date: getTodayIST(),
      deadline: '',
      expected_registrations: 0,
      status: 'not_started',
    },
  });

  useEffect(() => {
    if (searchParams.get('action') === 'create' && isManagement) {
      setModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, isManagement]);

  const visibleTasks = useMemo(() => {
    if (!data) return [];
    let list = data.tasks;
    if (!isManagement && profile) {
      const myTeamIds = new Set(
        data.teamMembers.filter((tm) => tm.member_id === profile.id).map((tm) => tm.team_id)
      );
      const myTaskIds = new Set(
        data.taskAssignments
          .filter((ta) => ta.member_id === profile.id || (ta.team_id && myTeamIds.has(ta.team_id)))
          .map((ta) => ta.task_id)
      );
      list = list.filter((t) => myTaskIds.has(t.id));
    }
    return list.filter((t) => priorityFilter === 'all' || t.priority === priorityFilter);
  }, [data, isManagement, profile, priorityFilter]);

  const taskTemplates = useMemo(
    () => (data?.templates || []).filter((t) => t.kind === 'task'),
    [data]
  );

  const onSubmit = async (values: TaskFormValues) => {
    setSaving(true);
    try {
      const { data: created, error } = await supabase
        .from('tasks')
        .insert({
          title: values.title.trim(),
          description: values.description || null,
          event_id: values.event_id || null,
          priority: values.priority,
          start_date: values.start_date || null,
          deadline: values.deadline || null,
          expected_registrations: values.expected_registrations,
          status: values.status,
          created_by: profile?.id,
        })
        .select()
        .single();
      if (error) throw error;

      const assignRows = [
        ...selectedTeams.map((team_id) => ({
          task_id: created.id,
          team_id,
          member_status: values.status,
        })),
        ...selectedMembers.map((member_id) => ({
          task_id: created.id,
          member_id,
          member_status: values.status,
        })),
      ];
      if (assignRows.length > 0) {
        const { error: aErr } = await supabase.from('task_assignments').insert(assignRows);
        if (aErr) throw aErr;
      }

      await logActivity('task_created', 'task', created.id, { title: values.title });
      toast.success('Task created and assigned');
      setModalOpen(false);
      form.reset();
      setSelectedTeams([]);
      setSelectedMembers([]);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create task');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusUpdate = async (task: Task, nextStatus: TaskStatus) => {
    if (isManagement) {
      const { error } = await supabase.from('tasks').update({ status: nextStatus }).eq('id', task.id);
      if (error) {
        toast.error(error.message);
        return;
      }
    } else if (profile) {
      const myTeamIds = new Set(
        (data?.teamMembers || []).filter((tm) => tm.member_id === profile.id).map((tm) => tm.team_id)
      );
      const assign = (data?.taskAssignments || []).find(
        (ta) => ta.task_id === task.id && (ta.member_id === profile.id || (ta.team_id && myTeamIds.has(ta.team_id)))
      );
      if (assign) {
        const { error } = await supabase
          .from('task_assignments')
          .update({
            member_status: nextStatus,
            completed_at: nextStatus === 'completed' ? new Date().toISOString() : null,
          })
          .eq('id', assign.id);
        if (error) {
          toast.error(error.message);
          return;
        }
      }
    }
    toast.success(`Task moved to ${nextStatus.replace('_', ' ')}`);
    invalidate();
  };

  const handleSaveTemplate = async () => {
    const v = form.getValues();
    if (!v.title) {
      toast.error('Enter task title first');
      return;
    }
    await supabase.from('smart_templates').insert({
      kind: 'task',
      name: v.title,
      payload: {
        title: v.title,
        description: v.description,
        priority: v.priority,
        expected_registrations: v.expected_registrations,
      },
      created_by: profile?.id,
    });
    toast.success('Task template saved');
    invalidate();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from('tasks').delete().eq('id', deleteTarget.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Task deleted');
    setDeleteTarget(null);
    invalidate();
  };

  if (isLoading || !data) return <ListSkeleton rows={5} />;

  const activeMembers = data.profiles.filter((p) => p.role === 'member' && p.status === 'active');

  const priorityTone = (p: TaskPriority) =>
    p === 'urgent' ? 'danger' : p === 'high' ? 'warning' : p === 'medium' ? 'primary' : 'default';

  const getTaskDisplayStatus = (task: Task): TaskStatus => {
    if (isManagement || !profile) return task.status;
    const myTeamIds = new Set(
      data.teamMembers.filter((tm) => tm.member_id === profile.id).map((tm) => tm.team_id)
    );
    const assign = data.taskAssignments.find(
      (ta) => ta.task_id === task.id && (ta.member_id === profile.id || (ta.team_id && myTeamIds.has(ta.team_id)))
    );
    return assign?.member_status || task.status;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">
            {isManagement ? 'Task Management' : 'My Tasks'}
          </h1>
          <p className="text-xs text-[#64748B]">
            Switch seamlessly between List, Kanban Board, and Calendar timelines.
          </p>
        </div>
        {isManagement && (
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setModalOpen(true)}>
            Assign Task
          </Button>
        )}
      </div>

      {/* View Switcher + Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="grid grid-cols-3 sm:inline-flex rounded-xl bg-white border border-slate-200 p-1 w-full sm:w-auto">
          {[
            { id: 'list', label: 'List', icon: List },
            { id: 'kanban', label: 'Kanban', icon: Columns3 },
            { id: 'calendar', label: 'Calendar', icon: CalendarIcon },
          ].map((v) => {
            const Icon = v.icon;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id as 'list' | 'kanban' | 'calendar')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  viewMode === v.id ? 'bg-[#011E39] text-[#FEFEFE]' : 'text-[#64748B] hover:text-[#010B1C]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {v.label}
              </button>
            );
          })}
        </div>

        <Select
          className="w-full sm:w-40 h-9 text-xs"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
        >
          <option value="all">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </Select>
      </div>

      {visibleTasks.length === 0 ? (
        <EmptyState
          icon={<CheckSquare className="h-6 w-6" />}
          title="No tasks assigned"
          description="Create tasks for individuals or entire teams with deadlines and registration goals."
          action={
            isManagement ? (
              <Button size="sm" onClick={() => setModalOpen(true)}>
                + Create Task
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === 'list' ? (
        <div className="space-y-2.5">
          {visibleTasks.map((task) => {
            const ev = data.events.find((e) => e.id === task.event_id);
            const assigns = data.taskAssignments.filter((ta) => ta.task_id === task.id);
            const st = getTaskDisplayStatus(task);
            return (
              <Card key={task.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={priorityTone(task.priority)}>{task.priority}</Badge>
                      {ev && <Badge tone="purple">{ev.name}</Badge>}
                      <span className="text-sm font-semibold text-[#172033]">{task.title}</span>
                    </div>
                    {task.description && (
                      <p className="text-xs text-[#64748B] line-clamp-1">{task.description}</p>
                    )}
                    <p className="text-[11px] text-[#64748B]">
                      Deadline: <strong>{formatDateIST(task.deadline)}</strong> • Expected Regs:{' '}
                      {task.expected_registrations} • Assigned units: {assigns.length}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <Select
                      className="flex-1 sm:w-36 h-8 text-xs"
                      value={st}
                      onChange={(e) => handleStatusUpdate(task, e.target.value as TaskStatus)}
                    >
                      {TASK_STATUSES.map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                        </option>
                      ))}
                    </Select>
                    {isManagement && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(task)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-[#EF4444] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="flex gap-3 overflow-x-auto pb-2 md:grid md:grid-cols-3 md:overflow-visible xl:grid-cols-5">
          {TASK_STATUSES.map((col) => {
            const colTasks = visibleTasks.filter((t) => getTaskDisplayStatus(t) === col.key);
            return (
              <div
                key={col.key}
                className="min-w-[260px] shrink-0 md:min-w-0 md:shrink rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#172033]">{col.label}</span>
                  <Badge>{colTasks.length}</Badge>
                </div>
                <div className="space-y-2.5">
                  {colTasks.map((t) => (
                    <div key={t.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between gap-1">
                        <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
                        <span className="text-[10px] text-[#64748B]">{formatDateIST(t.deadline)}</span>
                      </div>
                      <p className="text-xs font-semibold text-[#172033]">{t.title}</p>
                      <Select
                        className="h-7 text-[11px]"
                        value={getTaskDisplayStatus(t)}
                        onChange={(e) => handleStatusUpdate(t, e.target.value as TaskStatus)}
                      >
                        {TASK_STATUSES.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="space-y-3">
            <h3 className="text-sm font-semibold text-[#172033]">Tasks Grouped by Deadline (IST)</h3>
            {Array.from(
              visibleTasks.reduce((acc, t) => {
                const key = t.deadline || 'No Deadline';
                const arr = acc.get(key) || [];
                arr.push(t);
                acc.set(key, arr);
                return acc;
              }, new Map<string, Task[]>())
            )
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([dateKey, items]) => (
                <div key={dateKey} className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                  <p className="text-xs font-bold text-[#011E39]">
                    {dateKey === 'No Deadline' ? 'Unscheduled' : formatDateIST(dateKey)}
                  </p>
                  {items.map((t) => (
                    <div key={t.id} className="flex items-center justify-between text-xs py-1 border-t border-slate-100">
                      <span className="font-medium text-[#172033]">{t.title}</span>
                      <div className="flex items-center gap-2">
                        <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
                        <Badge tone={getStatusBadgeTone(getTaskDisplayStatus(t))}>
                          {getTaskDisplayStatus(t).replace('_', ' ')}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
          </CardContent>
        </Card>
      )}

      {/* Create Task Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create & Assign Task" size="lg">
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          {taskTemplates.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 border border-slate-200">
              <span className="text-xs font-medium">Load Task Template:</span>
              <Select
                className="w-full sm:w-56 h-8 text-xs"
                defaultValue=""
                onChange={(e) => {
                  const tpl = taskTemplates.find((t) => t.id === e.target.value);
                  if (!tpl) return;
                  form.setValue('title', String(tpl.payload.title || ''));
                  form.setValue('description', String(tpl.payload.description || ''));
                  form.setValue('priority', (tpl.payload.priority as TaskPriority) || 'medium');
                  form.setValue('expected_registrations', Number(tpl.payload.expected_registrations || 0));
                }}
              >
                <option value="">Choose template...</option>
                {taskTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Task Title *</Label>
              <Input placeholder="e.g. Campus Outreach — 50 Engineering Colleges" {...form.register('title')} />
            </div>
            <div className="sm:col-span-2">
              <Label>Description</Label>
              <Textarea rows={2} {...form.register('description')} />
            </div>
            <div>
              <Label>Assigned Program</Label>
              <Select {...form.register('event_id')}>
                <option value="">General / All Programs</option>
                {data.events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Priority</Label>
              <Select {...form.register('priority')}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </div>
            <div>
              <Label>Start Date</Label>
              <Input type="date" {...form.register('start_date')} />
            </div>
            <div>
              <Label>Deadline</Label>
              <Input type="date" {...form.register('deadline')} />
            </div>
            <div>
              <Label>Expected Registrations</Label>
              <Input type="number" min={0} {...form.register('expected_registrations')} />
            </div>
            <div>
              <Label>Initial Status</Label>
              <Select {...form.register('status')}>
                {TASK_STATUSES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Assign to Teams (Bulk)</Label>
              <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 p-2 space-y-1">
                {data.teams.map((t) => (
                  <label key={t.id} className="flex items-center gap-2 text-xs px-1.5 py-0.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedTeams.includes(t.id)}
                      onChange={(e) =>
                        setSelectedTeams((p) =>
                          e.target.checked ? [...p, t.id] : p.filter((x) => x !== t.id)
                        )
                      }
                    />
                    <span>{t.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <Label>Assign to Members (Bulk)</Label>
              <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 p-2 space-y-1">
                {activeMembers.map((m) => (
                  <label key={m.id} className="flex items-center gap-2 text-xs px-1.5 py-0.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedMembers.includes(m.id)}
                      onChange={(e) =>
                        setSelectedMembers((p) =>
                          e.target.checked ? [...p, m.id] : p.filter((x) => x !== m.id)
                        )
                      }
                    />
                    <span>{m.full_name}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              leftIcon={<BookmarkPlus className="h-4 w-4" />}
              onClick={handleSaveTemplate}
            >
              Save Template
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Create Task
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Task"
        description={`Delete task "${deleteTarget?.title}"?`}
        confirmLabel="Delete"
      />
    </div>
  );
}
