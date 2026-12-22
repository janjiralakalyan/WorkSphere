-- WorkSphere Migration 006: Admin-Uploaded Student Data Bank & Employee Calling Traction
-- Allows Admin / Program Leads to upload Excel student sheets (College Name, Student Name, Contact Number)
-- and enables Marketing Members to view details, trigger Call / WhatsApp, and track calling traction.

CREATE TABLE IF NOT EXISTS public.student_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_name TEXT NOT NULL DEFAULT 'General Upload',
  event_id UUID REFERENCES public.events(id) ON DELETE SET NULL,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  college_name TEXT NOT NULL,
  student_name TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  call_status TEXT NOT NULL DEFAULT 'not_called' CHECK (
    call_status IN (
      'not_called',
      'called',
      'interested',
      'follow_up',
      'callback_scheduled',
      'not_interested',
      'registered',
      'unreachable'
    )
  ),
  call_count INTEGER NOT NULL DEFAULT 0 CHECK (call_count >= 0),
  whatsapp_count INTEGER NOT NULL DEFAULT 0 CHECK (whatsapp_count >= 0),
  last_called_at TIMESTAMPTZ,
  last_called_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_channel TEXT CHECK (last_channel IS NULL OR last_channel IN ('call', 'whatsapp', 'note')),
  next_follow_up_date DATE,
  notes TEXT,
  call_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_student_leads_assigned ON public.student_leads(assigned_to);
CREATE INDEX IF NOT EXISTS idx_student_leads_status ON public.student_leads(call_status);
CREATE INDEX IF NOT EXISTS idx_student_leads_last_called_by ON public.student_leads(last_called_by);
CREATE INDEX IF NOT EXISTS idx_student_leads_created ON public.student_leads(created_at DESC);

DROP TRIGGER IF EXISTS trg_student_leads_updated_at ON public.student_leads;
CREATE TRIGGER trg_student_leads_updated_at
  BEFORE UPDATE ON public.student_leads
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.student_leads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS student_leads_select ON public.student_leads;
CREATE POLICY student_leads_select ON public.student_leads
  FOR SELECT TO authenticated
  USING (
    public.is_management()
    OR assigned_to IS NULL
    OR assigned_to = auth.uid()
    OR last_called_by = auth.uid()
  );

DROP POLICY IF EXISTS student_leads_insert ON public.student_leads;
CREATE POLICY student_leads_insert ON public.student_leads
  FOR INSERT TO authenticated
  WITH CHECK (public.is_management());

DROP POLICY IF EXISTS student_leads_update ON public.student_leads;
CREATE POLICY student_leads_update ON public.student_leads
  FOR UPDATE TO authenticated
  USING (
    public.is_management()
    OR assigned_to IS NULL
    OR assigned_to = auth.uid()
    OR last_called_by = auth.uid()
  )
  WITH CHECK (
    public.is_management()
    OR assigned_to IS NULL
    OR assigned_to = auth.uid()
    OR last_called_by = auth.uid()
  );

DROP POLICY IF EXISTS student_leads_delete ON public.student_leads;
CREATE POLICY student_leads_delete ON public.student_leads
  FOR DELETE TO authenticated
  USING (public.is_management());
