import { supabase } from '@/integrations/supabase/client';
import type {
  ActivityLog,
  Announcement,
  AppNotification,
  DailyReport,
  EventAssignment,
  Invitation,
  PlatformSettings,
  Profile,
  Registration,
  RegistrationCount,
  ReportComment,
  SmartTemplate,
  StudentContacted,
  StudentLead,
  Target,
  Task,
  TaskAssignment,
  Team,
  TeamMember,
  WorkEvent,
} from '@/types/database';

export async function logActivity(
  action: string,
  entityType: string,
  entityId?: string | null,
  details: Record<string, unknown> = {}
) {
  await supabase.rpc('log_activity', {
    p_action: action,
    p_entity_type: entityType,
    p_entity_id: entityId ?? null,
    p_details: details,
  });
}

export async function uploadPrivateFile(bucket: string, userId: string, file: File): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${userId}/${Date.now()}_${safeName}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
  });
  if (error) throw new Error(error.message);
  return path;
}

export async function getSignedFileUrl(bucket: string, path: string): Promise<string | null> {
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  if (error) return null;
  return data.signedUrl;
}

export async function fetchWorkspaceBundle() {
  const [
    profilesRes,
    teamsRes,
    teamMembersRes,
    eventsRes,
    eventAssignRes,
    tasksRes,
    taskAssignRes,
    reportsRes,
    registrationsRes,
    regCountsRes,
    targetsRes,
    announcementsRes,
    templatesRes,
    studentsContactedRes,
    studentLeadsRes,
  ] = await Promise.all([
    supabase.from('profiles').select('*').order('full_name'),
    supabase.from('teams').select('*').order('name'),
    supabase.from('team_members').select('*'),
    supabase.from('events').select('*').order('created_at', { ascending: false }),
    supabase.from('event_assignments').select('*'),
    supabase.from('tasks').select('*').order('created_at', { ascending: false }),
    supabase.from('task_assignments').select('*'),
    supabase.from('daily_reports').select('*').order('report_date', { ascending: false }),
    supabase.from('registrations').select('*').order('registration_date', { ascending: false }),
    supabase.from('registration_counts').select('*').order('report_date', { ascending: false }),
    supabase.from('targets').select('*').order('created_at', { ascending: false }),
    supabase.from('announcements').select('*').order('created_at', { ascending: false }),
    supabase.from('smart_templates').select('*').order('created_at', { ascending: false }),
    supabase.from('students_contacted').select('*').order('last_contacted_at', { ascending: false }),
    supabase.from('student_leads').select('*').order('created_at', { ascending: false }),
  ]);

  const results = [
    profilesRes,
    teamsRes,
    teamMembersRes,
    eventsRes,
    eventAssignRes,
    tasksRes,
    taskAssignRes,
    reportsRes,
    registrationsRes,
    regCountsRes,
    targetsRes,
    announcementsRes,
    templatesRes,
    studentsContactedRes,
    studentLeadsRes,
  ];
  const firstErr = results.find((r) => r.error)?.error;
  if (firstErr) {
    throw new Error(firstErr.message);
  }

  return {
    profiles: (profilesRes.data ?? []) as Profile[],
    teams: (teamsRes.data ?? []) as Team[],
    teamMembers: (teamMembersRes.data ?? []) as TeamMember[],
    events: (eventsRes.data ?? []) as WorkEvent[],
    eventAssignments: (eventAssignRes.data ?? []) as EventAssignment[],
    tasks: (tasksRes.data ?? []) as Task[],
    taskAssignments: (taskAssignRes.data ?? []) as TaskAssignment[],
    dailyReports: (reportsRes.data ?? []) as DailyReport[],
    registrations: (registrationsRes.data ?? []) as Registration[],
    registrationCounts: (regCountsRes.data ?? []) as RegistrationCount[],
    targets: (targetsRes.data ?? []) as Target[],
    announcements: (announcementsRes.data ?? []) as Announcement[],
    templates: (templatesRes.data ?? []) as SmartTemplate[],
    studentsContacted: (studentsContactedRes.data ?? []) as StudentContacted[],
    studentLeads: (studentLeadsRes.data ?? []) as StudentLead[],
  };
}

export async function fetchNotifications(userId: string) {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as AppNotification[];
}

export async function fetchInvitations() {
  const { data, error } = await supabase
    .from('invitations')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as Invitation[];
}

export async function fetchActivityLogs() {
  const { data, error } = await supabase
    .from('activity_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []) as ActivityLog[];
}

export async function fetchReportComments(reportId: string) {
  const { data, error } = await supabase
    .from('report_comments')
    .select('*')
    .eq('report_id', reportId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as ReportComment[];
}

export interface ProvisionMemberInput {
  full_name: string;
  email: string;
  password: string;
  department: string;
  role: 'admin' | 'program_lead' | 'member';
  phone?: string | null;
  team_id?: string | null;
  employee_id?: string | null;
}

export interface ProvisionedMemberResult {
  id: string;
  full_name: string;
  email: string;
  employee_id: string;
  department: string;
  role: string;
}

export async function previewNextEmployeeId(department: string): Promise<string> {
  const { data, error } = await supabase.rpc('preview_next_employee_id', {
    p_department: department,
  });
  if (error || !data) return 'MD-001';
  return String(data);
}

async function invokeManageMember<T>(payload: Record<string, unknown>): Promise<T> {
  let { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    const refreshed = await supabase.auth.refreshSession();
    sessionData = refreshed.data;
  }
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('Your session has expired. Please sign in again.');
  }

  const { data, error } = await supabase.functions.invoke('manage-member', {
    body: payload,
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (error) {
    // Extract detailed error message from Edge Function JSON response when available
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = await ctx.json();
        if (body?.error) throw new Error(String(body.error));
      } catch (inner) {
        if (inner instanceof Error && inner.message !== error.message) throw inner;
      }
    }
    throw new Error(error.message || 'Edge Function request failed');
  }
  if (data?.error) {
    throw new Error(String(data.error));
  }
  return data as T;
}

export async function provisionMembersViaEdge(
  members: ProvisionMemberInput[]
): Promise<ProvisionedMemberResult[]> {
  const data = await invokeManageMember<{ created?: ProvisionedMemberResult[] }>({
    action: 'create',
    members,
  });
  return data?.created ?? [];
}

export async function resetMemberPasswordViaEdge(userId: string, password: string): Promise<void> {
  await invokeManageMember<{ ok: boolean }>({
    action: 'reset_password',
    user_id: userId,
    password,
  });
}

export async function updatePlatformSettings(patch: Partial<PlatformSettings>, userId: string) {
  const { data, error } = await supabase
    .from('platform_settings')
    .update({ ...patch, updated_by: userId })
    .eq('id', 1)
    .select()
    .single();
  if (error) throw new Error(error.message);
  await logActivity('settings_updated', 'platform_settings', null, patch);
  return data as PlatformSettings;
}
