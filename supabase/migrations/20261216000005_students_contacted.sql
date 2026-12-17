-- WorkSphere Migration 005: Students Contacted & Follow-Up Tracker
-- Shared between Marketing Members (own records) and Admin / Program Leads (all records)

CREATE TABLE IF NOT EXISTS public.students_contacted (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  student_name TEXT NOT NULL,
  student_email TEXT,
  phone_number TEXT NOT NULL,
  college TEXT,
  contacted_date DATE NOT NULL DEFAULT public.ist_today(),
  follow_up_status TEXT NOT NULL DEFAULT 'contacted' CHECK (
    follow_up_status IN (
      'contacted',
      'interested',
      'follow_up_needed',
      'callback_scheduled',
      'not_interested',
      'registered'
    )
  ),
  contact_attempts INTEGER NOT NULL DEFAULT 1 CHECK (contact_attempts >= 1),
  last_contacted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  next_follow_up_date DATE,
  notes TEXT,
  follow_up_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  registration_id UUID REFERENCES public.registrations(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_students_contacted_member_date
  ON public.students_contacted(member_id, contacted_date DESC);
CREATE INDEX IF NOT EXISTS idx_students_contacted_event
  ON public.students_contacted(event_id);
CREATE INDEX IF NOT EXISTS idx_students_contacted_status
  ON public.students_contacted(follow_up_status);

DROP TRIGGER IF EXISTS trg_students_contacted_updated_at ON public.students_contacted;
CREATE TRIGGER trg_students_contacted_updated_at
  BEFORE UPDATE ON public.students_contacted
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.students_contacted ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS students_contacted_select ON public.students_contacted;
CREATE POLICY students_contacted_select ON public.students_contacted
  FOR SELECT TO authenticated
  USING (
    public.is_management()
    OR member_id = auth.uid()
  );

DROP POLICY IF EXISTS students_contacted_insert ON public.students_contacted;
CREATE POLICY students_contacted_insert ON public.students_contacted
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_management()
    OR member_id = auth.uid()
  );

DROP POLICY IF EXISTS students_contacted_update ON public.students_contacted;
CREATE POLICY students_contacted_update ON public.students_contacted
  FOR UPDATE TO authenticated
  USING (
    public.is_management()
    OR member_id = auth.uid()
  )
  WITH CHECK (
    public.is_management()
    OR member_id = auth.uid()
  );

DROP POLICY IF EXISTS students_contacted_delete ON public.students_contacted;
CREATE POLICY students_contacted_delete ON public.students_contacted
  FOR DELETE TO authenticated
  USING (
    public.is_management()
    OR member_id = auth.uid()
  );
