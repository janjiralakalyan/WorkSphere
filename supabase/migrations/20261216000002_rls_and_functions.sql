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

-- Duplicate Event (reuses settings, team/member assignments, target templates, task templates — excludes historical registrations/reports)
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
