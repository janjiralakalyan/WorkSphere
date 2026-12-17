import { TIMEZONE } from '@/constants/app';
import type { UserRole } from '@/types/database';

export type DatePreset = 'today' | 'yesterday' | 'this_week' | 'this_month' | 'custom';

export function getISTParts(date: Date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour === '24' ? '0' : map.hour),
    minute: Number(map.minute),
    isoDate: `${map.year}-${map.month}-${map.day}`,
  };
}

export function getTodayIST(): string {
  return getISTParts().isoDate;
}

export function addDaysIST(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function getDateRangeForPreset(
  preset: DatePreset,
  customStart?: string,
  customEnd?: string
): { start: string; end: string } {
  const today = getTodayIST();
  if (preset === 'today') return { start: today, end: today };
  if (preset === 'yesterday') {
    const yest = addDaysIST(today, -1);
    return { start: yest, end: yest };
  }
  if (preset === 'this_week') {
    const [y, m, d] = today.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dow = dt.getUTCDay(); // 0=Sun
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    return { start: addDaysIST(today, diffToMon), end: today };
  }
  if (preset === 'this_month') {
    return { start: `${today.slice(0, 7)}-01`, end: today };
  }
  return {
    start: customStart || addDaysIST(today, -30),
    end: customEnd || today,
  };
}

export function formatDateIST(input: string | Date | null | undefined): string {
  if (!input) return '—';
  const d = typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)
    ? new Date(`${input}T00:00:00+05:30`)
    : new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatDateTimeIST(input: string | Date | null | undefined): string {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d) + ' IST';
}

export function formatDayAndFullDateIST(date: Date = new Date()): {
  dayName: string;
  fullDate: string;
} {
  return {
    dayName: new Intl.DateTimeFormat('en-IN', { timeZone: TIMEZONE, weekday: 'long' }).format(date),
    fullDate: new Intl.DateTimeFormat('en-IN', {
      timeZone: TIMEZONE,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date),
  };
}

export function getPersonalizedGreeting(fullName: string, role: UserRole): {
  headline: string;
  subline: string;
} {
  const firstName = fullName.trim().split(/\s+/)[0] || 'there';
  if (role === 'member') {
    return {
      headline: `Welcome back, ${firstName}!`,
      subline: 'Here are your tasks and targets for today.',
    };
  }
  const { hour } = getISTParts();
  if (hour < 12) {
    return {
      headline: `Good morning, ${firstName}! Let's make today productive.`,
      subline: 'Monitor program momentum, team output, and pending approvals.',
    };
  }
  if (hour < 17) {
    return {
      headline: `Good afternoon, ${firstName}! Here's your team's progress.`,
      subline: 'Track live registrations, team velocity, and daily operations.',
    };
  }
  return {
    headline: `Good evening, ${firstName}! Let's review today's achievements.`,
    subline: 'Approve daily work reports and identify any targets needing attention.',
  };
}

export function getDaysRemaining(deadline: string | null | undefined): number | null {
  if (!deadline) return null;
  const today = getTodayIST();
  const t1 = new Date(`${today}T00:00:00Z`).getTime();
  const t2 = new Date(`${deadline}T00:00:00Z`).getTime();
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}
