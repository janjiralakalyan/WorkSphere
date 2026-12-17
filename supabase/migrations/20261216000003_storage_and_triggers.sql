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
