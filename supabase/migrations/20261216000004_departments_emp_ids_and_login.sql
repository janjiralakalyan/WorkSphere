-- WorkSphere Migration 004: Departments, Auto-Incrementing Employee IDs (MD-XXX), and Employee ID Login
-- Preserves all existing Admin & profile records in the database.

-- 1. Add department column to profiles and invitations (non-destructive)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT 'Marketing';

ALTER TABLE public.invitations
  ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT 'Marketing';

-- Backfill department for existing non-member accounts only if still at default
UPDATE public.profiles
SET department = CASE
  WHEN role = 'admin' THEN 'Administration'
  WHEN role = 'program_lead' THEN 'Program Management'
  ELSE department
END
WHERE role IN ('admin', 'program_lead') AND department = 'Marketing';

CREATE INDEX IF NOT EXISTS idx_profiles_employee_id_upper ON public.profiles(upper(employee_id));
CREATE INDEX IF NOT EXISTS idx_profiles_department ON public.profiles(department);

-- 2. Department code prefix mapping
CREATE OR REPLACE FUNCTION public.department_prefix(p_department TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_clean TEXT;
BEGIN
  v_clean := lower(trim(COALESCE(p_department, 'Marketing')));
  CASE
    WHEN v_clean IN ('marketing', 'marketing department') THEN RETURN 'MD';
    WHEN v_clean IN ('program management', 'programs', 'program') THEN RETURN 'PM';
    WHEN v_clean IN ('operations', 'ops') THEN RETURN 'OP';
    WHEN v_clean IN ('administration', 'admin') THEN RETURN 'AD';
    WHEN v_clean IN ('sales', 'business development') THEN RETURN 'SD';
    WHEN v_clean IN ('tech', 'technology', 'design', 'media') THEN RETURN 'TD';
    ELSE
      v_clean := upper(regexp_replace(COALESCE(p_department, 'WS'), '[^A-Za-z]', '', 'g'));
      IF length(v_clean) < 2 THEN
        RETURN 'WS';
      END IF;
      RETURN substr(v_clean, 1, 2);
  END CASE;
END;
$$;

-- 3. Atomic auto-incrementing Employee ID generator (e.g. MD-001, MD-002, ...)
CREATE OR REPLACE FUNCTION public.generate_next_employee_id(p_department TEXT DEFAULT 'Marketing')
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prefix TEXT;
  v_max_num INTEGER := 0;
  v_inv_max INTEGER := 0;
  v_next INTEGER;
BEGIN
  v_prefix := public.department_prefix(p_department);
  PERFORM pg_advisory_xact_lock(hashtext('emp_id_' || v_prefix));

  SELECT COALESCE(MAX((regexp_match(employee_id, '^' || v_prefix || '-([0-9]+)$'))[1]::integer), 0)
  INTO v_max_num
  FROM public.profiles
  WHERE employee_id ~ ('^' || v_prefix || '-[0-9]+$');

  SELECT COALESCE(MAX((regexp_match(employee_id, '^' || v_prefix || '-([0-9]+)$'))[1]::integer), 0)
  INTO v_inv_max
  FROM public.invitations
  WHERE status = 'pending' AND employee_id ~ ('^' || v_prefix || '-[0-9]+$');

  v_next := GREATEST(v_max_num, v_inv_max) + 1;
  RETURN v_prefix || '-' || lpad(v_next::text, 3, '0');
END;
$$;

-- Preview RPC for UI forms (non-locking read)
CREATE OR REPLACE FUNCTION public.preview_next_employee_id(p_department TEXT DEFAULT 'Marketing')
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.department_prefix(p_department) || '-' || lpad(
    (GREATEST(
      COALESCE((
        SELECT MAX((regexp_match(employee_id, '^' || public.department_prefix(p_department) || '-([0-9]+)$'))[1]::integer)
        FROM public.profiles
        WHERE employee_id ~ ('^' || public.department_prefix(p_department) || '-[0-9]+$')
      ), 0),
      COALESCE((
        SELECT MAX((regexp_match(employee_id, '^' || public.department_prefix(p_department) || '-([0-9]+)$'))[1]::integer)
        FROM public.invitations
        WHERE status = 'pending' AND employee_id ~ ('^' || public.department_prefix(p_department) || '-[0-9]+$')
      ), 0)
    ) + 1)::text,
    3,
    '0'
  );
$$;

-- 4. Update handle_new_auth_user to store department & auto-generate department employee_id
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
  v_department TEXT := 'Marketing';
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
      v_role := 'admin';
      v_department := 'Administration';
      v_full_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(NEW.email, '@', 1));
      v_emp_id := 'WS-001';
    ELSE
      RAISE EXCEPTION 'Account creation requires management provisioning.';
    END IF;
  ELSE
    v_role := v_invite.role;
    v_department := COALESCE(NULLIF(v_invite.department, ''), 'Marketing');
    v_full_name := COALESCE(NULLIF(v_invite.full_name, ''), NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(NEW.email, '@', 1));
    v_emp_id := COALESCE(NULLIF(v_invite.employee_id, ''), public.generate_next_employee_id(v_department));
  END IF;

  INSERT INTO public.profiles (id, employee_id, department, full_name, email, phone, role, status)
  VALUES (
    NEW.id,
    v_emp_id,
    v_department,
    v_full_name,
    lower(NEW.email),
    v_invite.phone,
    v_role,
    'active'
  );

  IF v_invite.id IS NOT NULL THEN
    UPDATE public.invitations
    SET status = 'accepted', accepted_at = timezone('utc', now()), employee_id = v_emp_id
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

-- 5. Resolve Email or Employee ID for Login
CREATE OR REPLACE FUNCTION public.resolve_login_email(p_identifier TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_input TEXT := trim(COALESCE(p_identifier, ''));
  v_email TEXT;
BEGIN
  IF v_input = '' THEN
    RETURN NULL;
  END IF;

  IF position('@' in v_input) > 0 THEN
    RETURN lower(v_input);
  END IF;

  SELECT p.email INTO v_email
  FROM public.profiles p
  WHERE upper(p.employee_id) = upper(v_input)
    AND p.status = 'active'
  LIMIT 1;

  RETURN v_email;
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_login_email(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preview_next_employee_id(TEXT) TO authenticated;
