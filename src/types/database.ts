export type UserRole = 'admin' | 'program_lead' | 'member';
export type AccountStatus = 'active' | 'inactive' | 'invited';
export type TeamStatus = 'active' | 'inactive' | 'archived';
export type EventMode = 'online' | 'offline' | 'hybrid';
export type EventStatus = 'draft' | 'upcoming' | 'active' | 'completed' | 'cancelled' | 'archived';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'not_started' | 'in_progress' | 'completed' | 'pending_review' | 'overdue';
export type DailyReportStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'revision_required';
export type RegistrationStatus = 'pending' | 'verified' | 'rejected' | 'cancelled';
export type FollowUpStatus =
  | 'contacted'
  | 'interested'
  | 'follow_up_needed'
  | 'callback_scheduled'
  | 'not_interested'
  | 'registered';
export type CountApprovalStatus = 'pending' | 'approved' | 'rejected';
export type TargetScope = 'program' | 'team' | 'member' | 'daily' | 'weekly';
export type NotificationType =
  | 'task_assigned'
  | 'program_assigned'
  | 'target_updated'
  | 'daily_reminder'
  | 'report_approved'
  | 'report_rejected'
  | 'deadline_approaching'
  | 'task_overdue'
  | 'announcement';
export type AudienceType = 'all' | 'teams' | 'programs' | 'members';
export type TemplateKind = 'event' | 'target' | 'task' | 'announcement' | 'team_assignment';

export interface Profile {
  id: string;
  employee_id: string | null;
  department: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  role: UserRole;
  status: AccountStatus;
  joining_date: string;
  can_view_team_performance: boolean;
  created_at: string;
  updated_at: string;
}

export interface Team {
  id: string;
  name: string;
  description: string | null;
  leader_id: string | null;
  status: TeamStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TeamMember {
  id: string;
  team_id: string;
  member_id: string;
  role_in_team: 'leader' | 'member';
  joined_at: string;
}

export interface WorkEvent {
  id: string;
  name: string;
  description: string | null;
  category: string;
  event_date: string | null;
  registration_start_date: string | null;
  registration_deadline: string | null;
  venue: string | null;
  mode: EventMode;
  registration_url: string | null;
  total_target: number;
  status: EventStatus;
  notes: string | null;
  is_template: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventAssignment {
  id: string;
  event_id: string;
  team_id: string | null;
  member_id: string | null;
  assigned_by: string | null;
  created_at: string;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  event_id: string | null;
  priority: TaskPriority;
  start_date: string | null;
  deadline: string | null;
  expected_registrations: number;
  status: TaskStatus;
  is_template: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskAssignment {
  id: string;
  task_id: string;
  team_id: string | null;
  member_id: string | null;
  member_status: TaskStatus;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DailyReport {
  id: string;
  member_id: string;
  event_id: string;
  report_date: string;
  tasks_completed: string[];
  calls_made: number;
  students_contacted: number;
  followups_completed: number;
  new_registrations: number;
  work_description: string;
  challenges_faced: string | null;
  next_day_plan: string | null;
  proof_urls: string[];
  status: DailyReportStatus;
  allow_revision: boolean;
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Registration {
  id: string;
  event_id: string;
  member_id: string;
  student_name: string;
  student_email: string;
  phone_number: string | null;
  college: string | null;
  registration_date: string;
  registration_source: string;
  status: RegistrationStatus;
  verified_by: string | null;
  verified_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface FollowUpLogEntry {
  timestamp: string;
  channel: 'call' | 'whatsapp' | 'note' | 'registration';
  status: FollowUpStatus;
  note: string;
  by: string;
}

export interface StudentContacted {
  id: string;
  member_id: string;
  event_id: string;
  student_name: string;
  student_email: string | null;
  phone_number: string;
  college: string | null;
  contacted_date: string;
  follow_up_status: FollowUpStatus;
  contact_attempts: number;
  last_contacted_at: string;
  next_follow_up_date: string | null;
  notes: string | null;
  follow_up_history: FollowUpLogEntry[];
  registration_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface RegistrationCount {
  id: string;
  member_id: string;
  event_id: string;
  report_date: string;
  reported_count: number;
  verified_count: number;
  approval_status: CountApprovalStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Target {
  id: string;
  event_id: string | null;
  team_id: string | null;
  member_id: string | null;
  scope: TargetScope;
  target_count: number;
  period_start: string | null;
  period_end: string | null;
  is_template: boolean;
  template_name: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  message: string;
  link: string | null;
  is_read: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  audience_type: AudienceType;
  target_ids: string[];
  is_template: boolean;
  created_by: string;
  created_at: string;
}

export interface ReportComment {
  id: string;
  report_id: string;
  author_id: string;
  comment: string;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface PlatformSettings {
  id: number;
  company_name: string;
  tagline: string;
  achieved_threshold: number;
  almost_there_threshold: number;
  in_progress_threshold: number;
  allow_members_view_team_perf: boolean;
  daily_report_reminder_time: string;
  updated_by: string | null;
  updated_at: string;
}

export interface Invitation {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  employee_id: string | null;
  department: string;
  role: UserRole;
  team_id: string | null;
  invited_by: string | null;
  status: 'pending' | 'accepted' | 'revoked';
  created_at: string;
  accepted_at: string | null;
}

export interface SmartTemplate {
  id: string;
  kind: TemplateKind;
  name: string;
  payload: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type LeadCallStatus =
  | 'not_called'
  | 'called'
  | 'interested'
  | 'follow_up'
  | 'callback_scheduled'
  | 'not_interested'
  | 'registered'
  | 'unreachable';

export interface LeadCallLogEntry {
  timestamp: string;
  channel: 'call' | 'whatsapp' | 'note';
  status: LeadCallStatus;
  note: string;
  by: string;
  by_id?: string;
}

export interface StudentLead {
  id: string;
  batch_name: string;
  event_id: string | null;
  assigned_to: string | null;
  college_name: string;
  student_name: string;
  contact_number: string;
  call_status: LeadCallStatus;
  call_count: number;
  whatsapp_count: number;
  last_called_at: string | null;
  last_called_by: string | null;
  last_channel: 'call' | 'whatsapp' | 'note' | null;
  next_follow_up_date: string | null;
  notes: string | null;
  call_logs: LeadCallLogEntry[];
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}
