import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarRange,
  CheckSquare,
  ClipboardCheck,
  Database,
  Search,
  UserCheck,
  UsersRound,
  X,
} from 'lucide-react';
import { useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { formatDateIST } from '@/utils/ist';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function GlobalSearchModal({ open, onClose }: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { data } = useWorkspaceBundle();

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const results = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    if (!q) {
      return [
        ...data.events.slice(0, 3).map((e) => ({
          id: e.id,
          group: 'Programs',
          title: e.name,
          subtitle: `${e.category} • ${e.status}`,
          path: `/programs/${e.id}`,
          icon: CalendarRange,
        })),
        ...data.teams.slice(0, 2).map((t) => ({
          id: t.id,
          group: 'Teams',
          title: t.name,
          subtitle: t.description || 'Marketing Team',
          path: `/teams/${t.id}`,
          icon: UsersRound,
        })),
        ...data.tasks.slice(0, 2).map((tk) => ({
          id: tk.id,
          group: 'Tasks',
          title: tk.title,
          subtitle: `${tk.priority} priority • ${tk.status.replace('_', ' ')}`,
          path: '/tasks',
          icon: CheckSquare,
        })),
      ];
    }

    const items: Array<{
      id: string;
      group: string;
      title: string;
      subtitle: string;
      path: string;
      icon: typeof CalendarRange;
    }> = [];

    for (const e of data.events) {
      if (e.name.toLowerCase().includes(q) || e.category.toLowerCase().includes(q)) {
        items.push({
          id: e.id,
          group: 'Programs',
          title: e.name,
          subtitle: `${e.category} • ${e.status}`,
          path: `/programs/${e.id}`,
          icon: CalendarRange,
        });
      }
    }

    for (const t of data.teams) {
      if (t.name.toLowerCase().includes(q)) {
        items.push({
          id: t.id,
          group: 'Teams',
          title: t.name,
          subtitle: t.status,
          path: `/teams/${t.id}`,
          icon: UsersRound,
        });
      }
    }

    for (const p of data.profiles) {
      if (
        p.full_name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        (p.employee_id || '').toLowerCase().includes(q)
      ) {
        items.push({
          id: p.id,
          group: 'Members',
          title: p.full_name,
          subtitle: `${p.email} • ${p.role.replace('_', ' ')}`,
          path: '/members',
          icon: UserCheck,
        });
      }
    }

    for (const tk of data.tasks) {
      if (tk.title.toLowerCase().includes(q)) {
        items.push({
          id: tk.id,
          group: 'Tasks',
          title: tk.title,
          subtitle: `${tk.priority} • ${tk.status.replace('_', ' ')}`,
          path: '/tasks',
          icon: CheckSquare,
        });
      }
    }

    const profileMap = new Map(data.profiles.map((p) => [p.id, p.full_name]));
    for (const dr of data.dailyReports) {
      const mName = profileMap.get(dr.member_id) || 'Member';
      if (
        mName.toLowerCase().includes(q) ||
        dr.work_description.toLowerCase().includes(q) ||
        dr.report_date.includes(q)
      ) {
        items.push({
          id: dr.id,
          group: 'Reports',
          title: `${mName} — ${formatDateIST(dr.report_date)}`,
          subtitle: `${dr.new_registrations} registrations • ${dr.status}`,
          path: '/daily-reports',
          icon: ClipboardCheck,
        });
      }
    }

    for (const sl of data.studentLeads || []) {
      if (
        sl.student_name.toLowerCase().includes(q) ||
        sl.college_name.toLowerCase().includes(q) ||
        sl.contact_number.toLowerCase().includes(q)
      ) {
        items.push({
          id: sl.id,
          group: 'Student Data',
          title: sl.student_name,
          subtitle: `${sl.college_name} • ${sl.contact_number}`,
          path: '/student-data',
          icon: Database,
        });
      }
    }

    return items.slice(0, 15);
  }, [data, query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] sm:pt-[12vh] p-3 sm:p-4">
      <div className="fixed inset-0 bg-[#010B1C]/60 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-[#FEFEFE] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search programs, teams, members, tasks, or daily reports..."
            className="w-full bg-transparent text-sm text-[#172033] placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#64748B]">
              No matching results for &ldquo;{query}&rdquo;
            </div>
          ) : (
            results.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={`${item.group}-${item.id}`}
                  type="button"
                  onClick={() => {
                    navigate(item.path);
                    onClose();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#011E39] text-[#FCA622]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#010B1C]">{item.title}</p>
                    <p className="truncate text-xs text-[#64748B]">{item.subtitle}</p>
                  </div>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-[11px] text-[#64748B]">
          <span>Quick navigation across WorkSphere</span>
          <span className="font-mono">ESC to close</span>
        </div>
      </div>
    </div>
  );
}
