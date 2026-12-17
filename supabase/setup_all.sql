-- WorkSphere Database Schema (PostgreSQL / Supabase)
-- Timezone convention: all timestamps stored as timestamptz, displayed in Asia/Kolkata (IST)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper function for updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- Helper function for IST current date
CREATE OR REPLACE FUNCTION public.ist_today()
RETURNS DATE
LANGUAGE sql
STABLE
AS $$
  SELECT (timezone('Asia/Kolkata', now()))::date;
$$;

-- 1. PROFILES
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  employee_id TEXT UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'program_lead', 'member')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'invited')),
  joining_date DATE NOT NULL DEFAULT public.ist_today(),
  can_view_team_performance BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles(status);

-- 2. TEAMS
CREATE TABLE IF NOT EXISTS public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  leader_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'archived')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_teams_leader_id ON public.teams(leader_id);
CREATE INDEX IF NOT EXISTS idx_teams_status ON public.teams(status);

-- 3. TEAM MEMBERS
CREATE TABLE IF NOT EXISTS public.team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_in_team TEXT NOT NULL DEFAULT 'member' CHECK (role_in_team IN ('leader', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (team_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_team_members_team ON public.team_members(team_id);
CREATE INDEX IF NOT EXISTS idx_team_members_member ON public.team_members(member_id);

-- 4. EVENTS (Programs / Events)
CREATE TABLE IF NOT EXISTS public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'Workshop',
  event_date DATE,
  registration_start_date DATE,
  registration_deadline DATE,
  venue TEXT,
  mode TEXT NOT NULL DEFAULT 'online' CHECK (mode IN ('online', 'offline', 'hybrid')),
  registration_url TEXT,
  total_target INTEGER NOT NULL DEFAULT 0 CHECK (total_target >= 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'upcoming', 'active', 'completed', 'cancelled', 'archived')),
  notes TEXT,
  is_template BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_events_status ON public.events(status);
CREATE INDEX IF NOT EXISTS idx_events_deadline ON public.events(registration_deadline);

-- 5. EVENT ASSIGNMENTS
CREATE TABLE IF NOT EXISTS public.event_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
  member_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (team_id IS NOT NULL OR member_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_event_assignments_team_unique
  ON public.event_assignments(event_id, team_id) WHERE team_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_event_assignments_member_unique
  ON public.event_assignments(event_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_event_assignments_event ON public.event_assignments(event_id);

-- 6. TASKS
CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  event_id UUID REFERENCES public.events(id) ON DELETE SET NULL,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  start_date DATE,
  deadline DATE,
  expected_registrations INTEGER NOT NULL DEFAULT 0 CHECK (expected_registrations >= 0),
  status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed', 'pending_review', 'overdue')),
  is_template BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_tasks_event_id ON public.tasks(event_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON public.tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_deadline ON public.tasks(deadline);

-- 7. TASK ASSIGNMENTS
CREATE TABLE IF NOT EXISTS public.task_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
  member_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  member_status TEXT NOT NULL DEFAULT 'not_started' CHECK (member_status IN ('not_started', 'in_progress', 'completed', 'pending_review', 'overdue')),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (team_id IS NOT NULL OR member_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_task_assignments_team_unique
  ON public.task_assignments(task_id, team_id) WHERE team_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_task_assignments_member_unique
  ON public.task_assignments(task_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_task_assignments_member ON public.task_assignments(member_id);
CREATE INDEX IF NOT EXISTS idx_task_assignments_team ON public.task_assignments(team_id);

-- 8. DAILY REPORTS
CREATE TABLE IF NOT EXISTS public.daily_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  report_date DATE NOT NULL DEFAULT public.ist_today(),
  tasks_completed TEXT[] NOT NULL DEFAULT '{}',
  calls_made INTEGER NOT NULL DEFAULT 0 CHECK (calls_made >= 0),
  students_contacted INTEGER NOT NULL DEFAULT 0 CHECK (students_contacted >= 0),
  followups_completed INTEGER NOT NULL DEFAULT 0 CHECK (followups_completed >= 0),
  new_registrations INTEGER NOT NULL DEFAULT 0 CHECK (new_registrations >= 0),
  work_description TEXT NOT NULL DEFAULT '',
  challenges_faced TEXT,
  next_day_plan TEXT,
  proof_urls TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'revision_required')),
  allow_revision BOOLEAN NOT NULL DEFAULT false,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (member_id, event_id, report_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_reports_member_date ON public.daily_reports(member_id, report_date DESC);
CREATE INDEX IF NOT EXISTS idx_daily_reports_event_date ON public.daily_reports(event_id, report_date DESC);
CREATE INDEX IF NOT EXISTS idx_daily_reports_status ON public.daily_reports(status);

-- 9. REGISTRATIONS (Method A: Individual Student Registration Records)
CREATE TABLE IF NOT EXISTS public.registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_name TEXT NOT NULL,
  student_email TEXT NOT NULL,
  phone_number TEXT,
  college TEXT,
  registration_date DATE NOT NULL DEFAULT public.ist_today(),
  registration_source TEXT NOT NULL DEFAULT 'Direct Outreach',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected', 'cancelled')),
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (event_id, student_email)
);

CREATE INDEX IF NOT EXISTS idx_registrations_event ON public.registrations(event_id);
CREATE INDEX IF NOT EXISTS idx_registrations_member ON public.registrations(member_id);
CREATE INDEX IF NOT EXISTS idx_registrations_date ON public.registrations(registration_date DESC);
CREATE INDEX IF NOT EXISTS idx_registrations_status ON public.registrations(status);

-- 10. REGISTRATION COUNTS (Method B: Daily Bulk Registration Counts)
CREATE TABLE IF NOT EXISTS public.registration_counts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  report_date DATE NOT NULL DEFAULT public.ist_today(),
  reported_count INTEGER NOT NULL DEFAULT 0 CHECK (reported_count >= 0),
  verified_count INTEGER NOT NULL DEFAULT 0 CHECK (verified_count >= 0),
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (member_id, event_id, report_date)
);

CREATE INDEX IF NOT EXISTS idx_reg_counts_event_date ON public.registration_counts(event_id, report_date DESC);
CREATE INDEX IF NOT EXISTS idx_reg_counts_member_date ON public.registration_counts(member_id, report_date DESC);

-- 11. TARGETS
CREATE TABLE IF NOT EXISTS public.targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID REFERENCES public.events(id) ON DELETE CASCADE,
  team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
  member_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('program', 'team', 'member', 'daily', 'weekly')),
  target_count INTEGER NOT NULL DEFAULT 0 CHECK (target_count >= 0),
  period_start DATE,
  period_end DATE,
  is_template BOOLEAN NOT NULL DEFAULT false,
  template_name TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_targets_event ON public.targets(event_id);
CREATE INDEX IF NOT EXISTS idx_targets_team ON public.targets(team_id);
CREATE INDEX IF NOT EXISTS idx_targets_member ON public.targets(member_id);
CREATE INDEX IF NOT EXISTS idx_targets_scope ON public.targets(scope);

-- 12. NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN (
    'task_assigned',
    'program_assigned',
    'target_updated',
    'daily_reminder',
    'report_approved',
    'report_rejected',
    'deadline_approaching',
    'task_overdue',
    'announcement'
  )),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);

-- 13. ANNOUNCEMENTS
CREATE TABLE IF NOT EXISTS public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  audience_type TEXT NOT NULL CHECK (audience_type IN ('all', 'teams', 'programs', 'members')),
  target_ids UUID[] NOT NULL DEFAULT '{}',
  is_template BOOLEAN NOT NULL DEFAULT false,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_announcements_created_at ON public.announcements(created_at DESC);

-- 14. REPORT COMMENTS
CREATE TABLE IF NOT EXISTS public.report_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.daily_reports(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  comment TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_report_comments_report ON public.report_comments(report_id, created_at ASC);

-- 15. ACTIVITY LOGS (Immutable Audit Trail)
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON public.activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_actor ON public.activity_logs(actor_id);

-- 16. PLATFORM SETTINGS (Singleton config row)
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  company_name TEXT NOT NULL DEFAULT 'WorkSphere',
  tagline TEXT NOT NULL DEFAULT 'One Workspace. Every Team. Every Target.',
  achieved_threshold INTEGER NOT NULL DEFAULT 100 CHECK (achieved_threshold >= 1),
  almost_there_threshold INTEGER NOT NULL DEFAULT 75 CHECK (almost_there_threshold >= 1),
  in_progress_threshold INTEGER NOT NULL DEFAULT 40 CHECK (in_progress_threshold >= 1),
  allow_members_view_team_perf BOOLEAN NOT NULL DEFAULT false,
  daily_report_reminder_time TIME NOT NULL DEFAULT '18:00:00',
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

INSERT INTO public.platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 17. INVITATIONS (Invitation-based account creation)
CREATE TABLE IF NOT EXISTS public.invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  employee_id TEXT,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'program_lead', 'member')),
  team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  accepted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_invitations_email_status ON public.invitations(lower(email), status);

-- 18. SMART TEMPLATES
CREATE TABLE IF NOT EXISTS public.smart_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('event', 'target', 'task', 'announcement', 'team_assignment')),
  name TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Attach updated_at triggers
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles', 'teams', 'events', 'tasks', 'task_assignments',
    'daily_reports', 'registrations', 'registration_counts', 'targets',
    'platform_settings', 'smart_templates'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', t, t);
  END LOOP;
END $$;
-- WorkSphere Row Level Security & Secure Database Functions

-- ==========================================
-- SECURITY DEFINER ROLE HELPERS (No RLS recursion)
-- ==========================================

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND status = 'active' LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin' AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_management()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role IN ('admin', 'program_lead') AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.can_member_view_team_perf()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    COALESCE((SELECT allow_members_view_team_perf FROM public.platform_settings WHERE id = 1), false)
    OR COALESCE((SELECT can_view_team_performance FROM public.profiles WHERE id = auth.uid()), false)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_member_of_team(p_team_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.team_members tm
    WHERE tm.team_id = p_team_id AND tm.member_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.teams t
    WHERE t.id = p_team_id AND t.leader_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_assigned_to_event(p_event_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.event_assignments ea
    WHERE ea.event_id = p_event_id
      AND (
        ea.member_id = auth.uid()
        OR (ea.team_id IS NOT NULL AND public.is_member_of_team(ea.team_id))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_assigned_to_task(p_task_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.task_assignments ta
    WHERE ta.task_id = p_task_id
      AND (
        ta.member_id = auth.uid()
        OR (ta.team_id IS NOT NULL AND public.is_member_of_team(ta.team_id))
      )
  );
$$;

-- ==========================================
-- ENABLE RLS ON ALL TABLES
-- ==========================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registration_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.smart_templates ENABLE ROW LEVEL SECURITY;

-- ==========================================
-- 1. PROFILES POLICIES
-- ==========================================
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.is_management()
    OR (
      -- Teammates can see basic info of team members if in same team or team perf enabled
      EXISTS (
        SELECT 1 FROM public.team_members tm1
        JOIN public.team_members tm2 ON tm1.team_id = tm2.team_id
        WHERE tm1.member_id = auth.uid() AND tm2.member_id = profiles.id
      )
    )
  );

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS profiles_manage_admin ON public.profiles;
CREATE POLICY profiles_manage_admin ON public.profiles
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS profiles_update_lead ON public.profiles;
CREATE POLICY profiles_update_lead ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_management() AND role = 'member')
  WITH CHECK (public.is_management() AND role = 'member');

-- ==========================================
-- 2. TEAMS & TEAM MEMBERS POLICIES
-- ==========================================
DROP POLICY IF EXISTS teams_select ON public.teams;
CREATE POLICY teams_select ON public.teams
  FOR SELECT TO authenticated
  USING (public.is_management() OR public.is_member_of_team(id));

DROP POLICY IF EXISTS teams_manage ON public.teams;
CREATE POLICY teams_manage ON public.teams
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

DROP POLICY IF EXISTS team_members_select ON public.team_members;
CREATE POLICY team_members_select ON public.team_members
  FOR SELECT TO authenticated
  USING (
    public.is_management()
    OR member_id = auth.uid()
    OR public.is_member_of_team(team_id)
  );

DROP POLICY IF EXISTS team_members_manage ON public.team_members;
CREATE POLICY team_members_manage ON public.team_members
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

-- ==========================================
-- 3. EVENTS & ASSIGNMENTS POLICIES
-- ==========================================
DROP POLICY IF EXISTS events_select ON public.events;
CREATE POLICY events_select ON public.events
  FOR SELECT TO authenticated
  USING (public.is_management() OR public.is_assigned_to_event(id));

DROP POLICY IF EXISTS events_manage ON public.events;
CREATE POLICY events_manage ON public.events
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

DROP POLICY IF EXISTS event_assignments_select ON public.event_assignments;
CREATE POLICY event_assignments_select ON public.event_assignments
  FOR SELECT TO authenticated
  USING (
    public.is_management()
    OR member_id = auth.uid()
    OR (team_id IS NOT NULL AND public.is_member_of_team(team_id))
  );

DROP POLICY IF EXISTS event_assignments_manage ON public.event_assignments;
CREATE POLICY event_assignments_manage ON public.event_assignments
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

-- ==========================================
-- 4. TASKS & TASK ASSIGNMENTS POLICIES
-- ==========================================
DROP POLICY IF EXISTS tasks_select ON public.tasks;
CREATE POLICY tasks_select ON public.tasks
  FOR SELECT TO authenticated
  USING (public.is_management() OR public.is_assigned_to_task(id));

DROP POLICY IF EXISTS tasks_manage ON public.tasks;
CREATE POLICY tasks_manage ON public.tasks
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

DROP POLICY IF EXISTS task_assignments_select ON public.task_assignments;
CREATE POLICY task_assignments_select ON public.task_assignments
  FOR SELECT TO authenticated
  USING (
    public.is_management()
    OR member_id = auth.uid()
    OR (team_id IS NOT NULL AND public.is_member_of_team(team_id))
  );

DROP POLICY IF EXISTS task_assignments_update_member ON public.task_assignments;
CREATE POLICY task_assignments_update_member ON public.task_assignments
  FOR UPDATE TO authenticated
  USING (
    member_id = auth.uid()
    OR (team_id IS NOT NULL AND public.is_member_of_team(team_id))
  )
  WITH CHECK (
    member_id = auth.uid()
    OR (team_id IS NOT NULL AND public.is_member_of_team(team_id))
  );

DROP POLICY IF EXISTS task_assignments_manage ON public.task_assignments;
CREATE POLICY task_assignments_manage ON public.task_assignments
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

-- ==========================================
-- 5. DAILY REPORTS & COMMENTS POLICIES
-- ==========================================
DROP POLICY IF EXISTS daily_reports_select ON public.daily_reports;
CREATE POLICY daily_reports_select ON public.daily_reports
  FOR SELECT TO authenticated
  USING (
    public.is_management()
    OR member_id = auth.uid()
    OR (
      public.can_member_view_team_perf()
      AND status = 'approved'
      AND EXISTS (
        SELECT 1 FROM public.team_members tm1
        JOIN public.team_members tm2 ON tm1.team_id = tm2.team_id
        WHERE tm1.member_id = auth.uid() AND tm2.member_id = daily_reports.member_id
      )
    )
  );

DROP POLICY IF EXISTS daily_reports_insert_member ON public.daily_reports;
CREATE POLICY daily_reports_insert_member ON public.daily_reports
  FOR INSERT TO authenticated
  WITH CHECK (
    member_id = auth.uid()
    AND status IN ('draft', 'submitted')
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

DROP POLICY IF EXISTS daily_reports_update_member ON public.daily_reports;
CREATE POLICY daily_reports_update_member ON public.daily_reports
  FOR UPDATE TO authenticated
  USING (
    member_id = auth.uid()
    AND (status IN ('draft', 'rejected', 'revision_required') OR allow_revision = true)
  )
  WITH CHECK (
    member_id = auth.uid()
    AND status IN ('draft', 'submitted')
    AND reviewed_by IS NULL
  );

DROP POLICY IF EXISTS daily_reports_manage ON public.daily_reports;
CREATE POLICY daily_reports_manage ON public.daily_reports
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

DROP POLICY IF EXISTS report_comments_select ON public.report_comments;
CREATE POLICY report_comments_select ON public.report_comments
  FOR SELECT TO authenticated
  USING (
    public.is_management()
    OR EXISTS (
      SELECT 1 FROM public.daily_reports dr
      WHERE dr.id = report_comments.report_id AND dr.member_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS report_comments_insert ON public.report_comments;
CREATE POLICY report_comments_insert ON public.report_comments
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND (
      public.is_management()
      OR EXISTS (
        SELECT 1 FROM public.daily_reports dr
        WHERE dr.id = report_comments.report_id AND dr.member_id = auth.uid()
      )
    )
  );

-- ==========================================
-- 6. REGISTRATIONS & REGISTRATION COUNTS
-- ==========================================
DROP POLICY IF EXISTS registrations_select ON public.registrations;
CREATE POLICY registrations_select ON public.registrations
  FOR SELECT TO authenticated
  USING (
    public.is_management()
    OR member_id = auth.uid()
    OR (
      public.can_member_view_team_perf()
      AND EXISTS (
        SELECT 1 FROM public.team_members tm1
        JOIN public.team_members tm2 ON tm1.team_id = tm2.team_id
        WHERE tm1.member_id = auth.uid() AND tm2.member_id = registrations.member_id
      )
    )
  );

DROP POLICY IF EXISTS registrations_insert_member ON public.registrations;
CREATE POLICY registrations_insert_member ON public.registrations
  FOR INSERT TO authenticated
  WITH CHECK (
    member_id = auth.uid()
    AND status = 'pending'
    AND verified_by IS NULL
  );

DROP POLICY IF EXISTS registrations_update_member ON public.registrations;
CREATE POLICY registrations_update_member ON public.registrations
  FOR UPDATE TO authenticated
  USING (member_id = auth.uid() AND status = 'pending')
  WITH CHECK (member_id = auth.uid() AND status = 'pending' AND verified_by IS NULL);

DROP POLICY IF EXISTS registrations_manage ON public.registrations;
CREATE POLICY registrations_manage ON public.registrations
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

DROP POLICY IF EXISTS reg_counts_select ON public.registration_counts;
CREATE POLICY reg_counts_select ON public.registration_counts
  FOR SELECT TO authenticated
  USING (
    public.is_management()
    OR member_id = auth.uid()
    OR (
      public.can_member_view_team_perf()
      AND EXISTS (
        SELECT 1 FROM public.team_members tm1
        JOIN public.team_members tm2 ON tm1.team_id = tm2.team_id
        WHERE tm1.member_id = auth.uid() AND tm2.member_id = registration_counts.member_id
      )
    )
  );

DROP POLICY IF EXISTS reg_counts_insert_member ON public.registration_counts;
CREATE POLICY reg_counts_insert_member ON public.registration_counts
  FOR INSERT TO authenticated
  WITH CHECK (
    member_id = auth.uid()
    AND approval_status = 'pending'
    AND verified_count = 0
  );

DROP POLICY IF EXISTS reg_counts_update_member ON public.registration_counts;
CREATE POLICY reg_counts_update_member ON public.registration_counts
  FOR UPDATE TO authenticated
  USING (member_id = auth.uid() AND approval_status = 'pending')
  WITH CHECK (member_id = auth.uid() AND approval_status = 'pending');

DROP POLICY IF EXISTS reg_counts_manage ON public.registration_counts;
CREATE POLICY reg_counts_manage ON public.registration_counts
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

-- ==========================================
-- 7. TARGETS POLICIES
-- ==========================================
DROP POLICY IF EXISTS targets_select ON public.targets;
CREATE POLICY targets_select ON public.targets
  FOR SELECT TO authenticated
  USING (
    public.is_management()
    OR member_id = auth.uid()
    OR (team_id IS NOT NULL AND public.is_member_of_team(team_id))
    OR (event_id IS NOT NULL AND public.is_assigned_to_event(event_id) AND scope = 'program')
  );

DROP POLICY IF EXISTS targets_manage ON public.targets;
CREATE POLICY targets_manage ON public.targets
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

-- ==========================================
-- 8. NOTIFICATIONS & ANNOUNCEMENTS
-- ==========================================
DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS notifications_update_self ON public.notifications;
CREATE POLICY notifications_update_self ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS notifications_manage ON public.notifications;
CREATE POLICY notifications_manage ON public.notifications
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

DROP POLICY IF EXISTS announcements_select ON public.announcements;
CREATE POLICY announcements_select ON public.announcements
  FOR SELECT TO authenticated
  USING (
    public.is_management()
    OR audience_type = 'all'
    OR (audience_type = 'members' AND auth.uid() = ANY(target_ids))
    OR (audience_type = 'teams' AND EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.member_id = auth.uid() AND tm.team_id = ANY(announcements.target_ids)
    ))
    OR (audience_type = 'programs' AND EXISTS (
      SELECT 1 FROM unnest(announcements.target_ids) AS eid
      WHERE public.is_assigned_to_event(eid)
    ))
  );

DROP POLICY IF EXISTS announcements_manage ON public.announcements;
CREATE POLICY announcements_manage ON public.announcements
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

-- ==========================================
-- 9. ACTIVITY LOGS (Immutable Audit Logs)
-- ==========================================
DROP POLICY IF EXISTS activity_logs_select_admin ON public.activity_logs;
CREATE POLICY activity_logs_select_admin ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.is_management());

-- No INSERT/UPDATE/DELETE directly for users; written via SECURITY DEFINER RPC or triggers

-- ==========================================
-- 10. PLATFORM SETTINGS, INVITATIONS & TEMPLATES
-- ==========================================
DROP POLICY IF EXISTS platform_settings_select ON public.platform_settings;
CREATE POLICY platform_settings_select ON public.platform_settings
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS platform_settings_update_admin ON public.platform_settings;
CREATE POLICY platform_settings_update_admin ON public.platform_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS invitations_select_mgmt ON public.invitations;
CREATE POLICY invitations_select_mgmt ON public.invitations
  FOR SELECT TO authenticated
  USING (public.is_management());

DROP POLICY IF EXISTS invitations_manage_admin ON public.invitations;
CREATE POLICY invitations_manage_admin ON public.invitations
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS invitations_manage_lead ON public.invitations;
CREATE POLICY invitations_manage_lead ON public.invitations
  FOR ALL TO authenticated
  USING (public.is_management() AND role = 'member')
  WITH CHECK (public.is_management() AND role = 'member');

DROP POLICY IF EXISTS smart_templates_select ON public.smart_templates;
CREATE POLICY smart_templates_select ON public.smart_templates
  FOR SELECT TO authenticated
  USING (public.is_management());

DROP POLICY IF EXISTS smart_templates_manage ON public.smart_templates;
CREATE POLICY smart_templates_manage ON public.smart_templates
  FOR ALL TO authenticated
  USING (public.is_management())
  WITH CHECK (public.is_management());

-- ==========================================
-- SECURE RPC FUNCTIONS
-- ==========================================

-- Log activity safely
CREATE OR REPLACE FUNCTION public.log_activity(
  p_action TEXT,
  p_entity_type TEXT,
  p_entity_id UUID DEFAULT NULL,
  p_details JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  INSERT INTO public.activity_logs(actor_id, action, entity_type, entity_id, details)
  VALUES (auth.uid(), p_action, p_entity_type, p_entity_id, COALESCE(p_details, '{}'::jsonb))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- Check if bootstrap admin is needed (returns true only when zero profiles exist)
CREATE OR REPLACE FUNCTION public.needs_initial_setup()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.profiles LIMIT 1);
$$;

-- Check if an email has a pending invitation
CREATE OR REPLACE FUNCTION public.check_invitation(p_email TEXT)
RETURNS TABLE(invited BOOLEAN, full_name TEXT, role TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT true, i.full_name, i.role
  FROM public.invitations i
  WHERE lower(i.email) = lower(trim(p_email))
    AND i.status = 'pending'
  LIMIT 1;
$$;

-- Duplicate Event (reuses settings, team/member assignments, target templates, task templates â€” excludes historical registrations/reports)
CREATE OR REPLACE FUNCTION public.duplicate_event(
  p_source_event_id UUID,
  p_new_name TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_src public.events%ROWTYPE;
  v_new_event_id UUID;
BEGIN
  IF NOT public.is_management() THEN
    RAISE EXCEPTION 'Only management can duplicate events';
  END IF;

  SELECT * INTO v_src FROM public.events WHERE id = p_source_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Source event not found';
  END IF;

  INSERT INTO public.events (
    name, description, category, event_date, registration_start_date,
    registration_deadline, venue, mode, registration_url, total_target,
    status, notes, is_template, created_by
  )
  VALUES (
    COALESCE(NULLIF(trim(p_new_name), ''), v_src.name || ' (Copy)'),
    v_src.description, v_src.category, NULL, NULL,
    NULL, v_src.venue, v_src.mode, v_src.registration_url, v_src.total_target,
    'draft', v_src.notes, false, auth.uid()
  )
  RETURNING id INTO v_new_event_id;

  -- Reuse team & member structure
  INSERT INTO public.event_assignments (event_id, team_id, member_id, assigned_by)
  SELECT v_new_event_id, team_id, member_id, auth.uid()
  FROM public.event_assignments
  WHERE event_id = p_source_event_id;

  -- Reuse target structure (program & team/member targets)
  INSERT INTO public.targets (event_id, team_id, member_id, scope, target_count, created_by)
  SELECT v_new_event_id, team_id, member_id, scope, target_count, auth.uid()
  FROM public.targets
  WHERE event_id = p_source_event_id;

  -- Reuse task templates from source event (reset status to not_started)
  WITH inserted_tasks AS (
    INSERT INTO public.tasks (title, description, event_id, priority, expected_registrations, status, created_by)
    SELECT title, description, v_new_event_id, priority, expected_registrations, 'not_started', auth.uid()
    FROM public.tasks
    WHERE event_id = p_source_event_id
    RETURNING id, title
  )
  INSERT INTO public.task_assignments (task_id, team_id, member_id, member_status)
  SELECT it.id, ta.team_id, ta.member_id, 'not_started'
  FROM public.tasks src_t
  JOIN inserted_tasks it ON it.title = src_t.title
  JOIN public.task_assignments ta ON ta.task_id = src_t.id
  WHERE src_t.event_id = p_source_event_id;

  PERFORM public.log_activity('event_duplicated', 'event', v_new_event_id, jsonb_build_object('source_event_id', p_source_event_id));
  RETURN v_new_event_id;
END;
$$;

-- Dispatch announcement + generate notifications for target recipients
CREATE OR REPLACE FUNCTION public.dispatch_announcement(
  p_title TEXT,
  p_message TEXT,
  p_audience_type TEXT,
  p_target_ids UUID[] DEFAULT '{}'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ann_id UUID;
BEGIN
  IF NOT public.is_management() THEN
    RAISE EXCEPTION 'Only management can send announcements';
  END IF;

  INSERT INTO public.announcements (title, message, audience_type, target_ids, created_by)
  VALUES (p_title, p_message, p_audience_type, COALESCE(p_target_ids, '{}'), auth.uid())
  RETURNING id INTO v_ann_id;

  IF p_audience_type = 'all' THEN
    INSERT INTO public.notifications (user_id, type, title, message, link)
    SELECT id, 'announcement', p_title, p_message, '/notifications'
    FROM public.profiles
    WHERE status = 'active' AND id <> auth.uid();
  ELSIF p_audience_type = 'members' THEN
    INSERT INTO public.notifications (user_id, type, title, message, link)
    SELECT id, 'announcement', p_title, p_message, '/notifications'
    FROM public.profiles
    WHERE id = ANY(p_target_ids) AND status = 'active';
  ELSIF p_audience_type = 'teams' THEN
    INSERT INTO public.notifications (user_id, type, title, message, link)
    SELECT DISTINCT tm.member_id, 'announcement', p_title, p_message, '/notifications'
    FROM public.team_members tm
    JOIN public.profiles p ON p.id = tm.member_id
    WHERE tm.team_id = ANY(p_target_ids) AND p.status = 'active';
  ELSIF p_audience_type = 'programs' THEN
    INSERT INTO public.notifications (user_id, type, title, message, link)
    SELECT DISTINCT recipient_id, 'announcement', p_title, p_message, '/notifications'
    FROM (
      SELECT ea.member_id AS recipient_id
      FROM public.event_assignments ea
      WHERE ea.event_id = ANY(p_target_ids) AND ea.member_id IS NOT NULL
      UNION
      SELECT tm.member_id AS recipient_id
      FROM public.event_assignments ea
      JOIN public.team_members tm ON tm.team_id = ea.team_id
      WHERE ea.event_id = ANY(p_target_ids) AND ea.team_id IS NOT NULL
    ) recipients
    JOIN public.profiles p ON p.id = recipients.recipient_id
    WHERE p.status = 'active';
  END IF;

  PERFORM public.log_activity('announcement_sent', 'announcement', v_ann_id, jsonb_build_object('audience_type', p_audience_type));
  RETURN v_ann_id;
END;
$$;
-- WorkSphere Auth Triggers, Guards, Notifications & Private Storage Buckets

-- ==========================================
-- 1. INVITATION-BASED SIGNUP & FIRST-ADMIN BOOTSTRAP
-- ==========================================

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invite public.invitations%ROWTYPE;
  v_has_profiles BOOLEAN;
  v_role TEXT := 'member';
  v_full_name TEXT;
  v_emp_id TEXT;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.profiles LIMIT 1) INTO v_has_profiles;

  SELECT * INTO v_invite
  FROM public.invitations
  WHERE lower(email) = lower(NEW.email)
    AND status = 'pending'
  LIMIT 1;

  IF NOT FOUND THEN
    IF NOT v_has_profiles THEN
      -- Bootstrap the very first organization Admin on an empty database
      v_role := 'admin';
      v_full_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(NEW.email, '@', 1));
      v_emp_id := 'WS-001';
    ELSE
      RAISE EXCEPTION 'Account creation requires a valid WorkSphere invitation.';
    END IF;
  ELSE
    v_role := v_invite.role;
    v_full_name := COALESCE(NULLIF(v_invite.full_name, ''), NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(NEW.email, '@', 1));
    v_emp_id := COALESCE(NULLIF(v_invite.employee_id, ''), 'WS-' || substr(replace(NEW.id::text, '-', ''), 1, 6));
  END IF;

  INSERT INTO public.profiles (id, employee_id, full_name, email, phone, role, status)
  VALUES (
    NEW.id,
    v_emp_id,
    v_full_name,
    lower(NEW.email),
    v_invite.phone,
    v_role,
    'active'
  );

  IF v_invite.id IS NOT NULL THEN
    UPDATE public.invitations
    SET status = 'accepted', accepted_at = timezone('utc', now())
    WHERE id = v_invite.id;

    IF v_invite.team_id IS NOT NULL THEN
      INSERT INTO public.team_members (team_id, member_id, role_in_team)
      VALUES (v_invite.team_id, NEW.id, 'member')
      ON CONFLICT (team_id, member_id) DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ==========================================
-- 2. PRIVILEGE ESCALATION & REPORT GUARDS
-- ==========================================

CREATE OR REPLACE FUNCTION public.guard_profile_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Allow service role / triggers (auth.uid() is null)
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_admin() THEN
    -- Program Lead can update member status/name/phone, but cannot change role or elevate to admin/program_lead
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Only an Admin can modify user roles';
    END IF;

    IF NOT public.is_management() THEN
      -- Marketing Member cannot modify status, employee_id, or can_view_team_performance
      IF NEW.status IS DISTINCT FROM OLD.status
         OR NEW.can_view_team_performance IS DISTINCT FROM OLD.can_view_team_performance
         OR NEW.employee_id IS DISTINCT FROM OLD.employee_id THEN
        RAISE EXCEPTION 'Insufficient permissions to modify restricted profile fields';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_changes ON public.profiles;
CREATE TRIGGER trg_guard_profile_changes
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_changes();

CREATE OR REPLACE FUNCTION public.guard_daily_report_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_management() THEN
    IF NEW.status IN ('approved', 'rejected', 'under_review', 'revision_required') THEN
      RAISE EXCEPTION 'Members cannot approve or review their own daily reports';
    END IF;

    IF TG_OP = 'UPDATE' AND OLD.status = 'approved' AND NOT OLD.allow_revision THEN
      RAISE EXCEPTION 'Approved daily reports cannot be edited without authorized revision permission';
    END IF;

    IF NEW.status = 'submitted' AND (TG_OP = 'INSERT' OR OLD.status <> 'submitted') THEN
      NEW.submitted_at := timezone('utc', now());
      NEW.allow_revision := false;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_daily_report_changes ON public.daily_reports;
CREATE TRIGGER trg_guard_daily_report_changes
  BEFORE INSERT OR UPDATE ON public.daily_reports
  FOR EACH ROW EXECUTE FUNCTION public.guard_daily_report_changes();

-- ==========================================
-- 3. AUTOMATED NOTIFICATION TRIGGERS
-- ==========================================

CREATE OR REPLACE FUNCTION public.notify_on_task_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task_title TEXT;
BEGIN
  SELECT title INTO v_task_title FROM public.tasks WHERE id = NEW.task_id;

  IF NEW.member_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, message, link, metadata)
    VALUES (
      NEW.member_id,
      'task_assigned',
      'New Task Assigned',
      format('You have been assigned task: %s', COALESCE(v_task_title, 'Task')),
      '/tasks',
      jsonb_build_object('task_id', NEW.task_id)
    );
  ELSIF NEW.team_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, message, link, metadata)
    SELECT tm.member_id, 'task_assigned', 'New Team Task Assigned',
      format('Your team was assigned task: %s', COALESCE(v_task_title, 'Task')),
      '/tasks',
      jsonb_build_object('task_id', NEW.task_id, 'team_id', NEW.team_id)
    FROM public.team_members tm
    WHERE tm.team_id = NEW.team_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_task_assignment ON public.task_assignments;
CREATE TRIGGER trg_notify_task_assignment
  AFTER INSERT ON public.task_assignments
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_task_assignment();

CREATE OR REPLACE FUNCTION public.notify_on_event_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_name TEXT;
BEGIN
  SELECT name INTO v_event_name FROM public.events WHERE id = NEW.event_id;

  IF NEW.member_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, message, link, metadata)
    VALUES (
      NEW.member_id,
      'program_assigned',
      'Program Assigned',
      format('You have been assigned to program: %s', COALESCE(v_event_name, 'Program')),
      format('/programs/%s', NEW.event_id),
      jsonb_build_object('event_id', NEW.event_id)
    );
  ELSIF NEW.team_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, message, link, metadata)
    SELECT tm.member_id, 'program_assigned', 'Team Assigned to Program',
      format('Your team was assigned to program: %s', COALESCE(v_event_name, 'Program')),
      format('/programs/%s', NEW.event_id),
      jsonb_build_object('event_id', NEW.event_id, 'team_id', NEW.team_id)
    FROM public.team_members tm
    WHERE tm.team_id = NEW.team_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_event_assignment ON public.event_assignments;
CREATE TRIGGER trg_notify_event_assignment
  AFTER INSERT ON public.event_assignments
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_event_assignment();

CREATE OR REPLACE FUNCTION public.notify_on_report_review()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('approved', 'rejected', 'revision_required') THEN
    INSERT INTO public.notifications (user_id, type, title, message, link, metadata)
    VALUES (
      NEW.member_id,
      CASE WHEN NEW.status = 'approved' THEN 'report_approved' ELSE 'report_rejected' END,
      CASE
        WHEN NEW.status = 'approved' THEN 'Daily Report Approved'
        WHEN NEW.status = 'revision_required' THEN 'Revision Requested on Daily Report'
        ELSE 'Daily Report Rejected'
      END,
      CASE
        WHEN NEW.status = 'approved' THEN format('Your daily report for %s has been approved.', NEW.report_date)
        ELSE format('Your daily report for %s requires attention: %s', NEW.report_date, COALESCE(NEW.rejection_reason, 'Please review comments.'))
      END,
      '/daily-reports',
      jsonb_build_object('report_id', NEW.id, 'status', NEW.status)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_report_review ON public.daily_reports;
CREATE TRIGGER trg_notify_report_review
  AFTER UPDATE ON public.daily_reports
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_report_review();

CREATE OR REPLACE FUNCTION public.notify_on_target_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.member_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, message, link, metadata)
    VALUES (
      NEW.member_id,
      'target_updated',
      'Registration Target Updated',
      format('Your %s target has been set to %s registrations.', NEW.scope, NEW.target_count),
      '/targets',
      jsonb_build_object('target_id', NEW.id)
    );
  ELSIF NEW.team_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, message, link, metadata)
    SELECT tm.member_id, 'target_updated', 'Team Target Updated',
      format('Your team %s target has been set to %s registrations.', NEW.scope, NEW.target_count),
      '/targets',
      jsonb_build_object('target_id', NEW.id, 'team_id', NEW.team_id)
    FROM public.team_members tm
    WHERE tm.team_id = NEW.team_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_target_change ON public.targets;
CREATE TRIGGER trg_notify_target_change
  AFTER INSERT OR UPDATE OF target_count ON public.targets
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_target_change();

-- ==========================================
-- 4. PRIVATE STORAGE BUCKETS & POLICIES
-- ==========================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('profile-pictures', 'profile-pictures', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('daily-work-proofs', 'daily-work-proofs', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('report-attachments', 'report-attachments', false, 15728640, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/csv']),
  ('event-documents', 'event-documents', false, 20971520, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS: users upload into folder named with their auth.uid()
DROP POLICY IF EXISTS storage_profile_pictures_select ON storage.objects;
CREATE POLICY storage_profile_pictures_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'profile-pictures');

DROP POLICY IF EXISTS storage_profile_pictures_insert ON storage.objects;
CREATE POLICY storage_profile_pictures_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'profile-pictures'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS storage_work_proofs_select ON storage.objects;
CREATE POLICY storage_work_proofs_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('daily-work-proofs', 'report-attachments')
    AND (
      public.is_management()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS storage_work_proofs_insert ON storage.objects;
CREATE POLICY storage_work_proofs_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('daily-work-proofs', 'report-attachments')
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS storage_work_proofs_delete ON storage.objects;
CREATE POLICY storage_work_proofs_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('daily-work-proofs', 'report-attachments')
    AND (
      public.is_management()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS storage_event_docs_select ON storage.objects;
CREATE POLICY storage_event_docs_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'event-documents');

DROP POLICY IF EXISTS storage_event_docs_manage ON storage.objects;
CREATE POLICY storage_event_docs_manage ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'event-documents' AND public.is_management())
  WITH CHECK (bucket_id = 'event-documents' AND public.is_management());
