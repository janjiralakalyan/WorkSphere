import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface MemberInput {
  full_name: string;
  email: string;
  password: string;
  department?: string;
  role?: 'admin' | 'program_lead' | 'member';
  phone?: string | null;
  team_id?: string | null;
  employee_id?: string | null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: 'Server environment missing Supabase credentials.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return new Response(JSON.stringify({ error: 'Unauthorized: missing bearer token.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userRes, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (userErr || !userRes?.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized: invalid session.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const callerId = userRes.user.id;
    const { data: callerProfile, error: profErr } = await supabaseAdmin
      .from('profiles')
      .select('id, role, status')
      .eq('id', callerId)
      .single();

    if (profErr || !callerProfile || callerProfile.status !== 'active') {
      return new Response(JSON.stringify({ error: 'Active management profile required.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (callerProfile.role !== 'admin' && callerProfile.role !== 'program_lead') {
      return new Response(JSON.stringify({ error: 'Only Admin or Program Lead can manage members.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const action = body?.action as string;

    if (action === 'create') {
      const members = (Array.isArray(body.members) ? body.members : [body.member]) as MemberInput[];
      if (!members.length || !members[0]) {
        return new Response(JSON.stringify({ error: 'No member payload provided.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const created: Array<{
        id: string;
        full_name: string;
        email: string;
        employee_id: string;
        department: string;
        role: string;
      }> = [];

      for (const m of members) {
        const email = String(m.email || '').trim().toLowerCase();
        const fullName = String(m.full_name || '').trim();
        const password = String(m.password || '');
        const department = String(m.department || 'Marketing').trim() || 'Marketing';
        const requestedRole = m.role || 'member';
        const role = callerProfile.role === 'admin' ? requestedRole : 'member';

        if (!email || !email.includes('@')) {
          throw new Error(`Invalid email address: ${m.email}`);
        }
        if (fullName.length < 2) {
          throw new Error(`Full name is required for ${email}`);
        }
        if (password.length < 6) {
          throw new Error(`Password must be at least 6 characters for ${email}`);
        }

        let empId = m.employee_id ? String(m.employee_id).trim().toUpperCase() : '';
        if (!empId) {
          const { data: nextId, error: idErr } = await supabaseAdmin.rpc('generate_next_employee_id', {
            p_department: department,
          });
          if (idErr) throw new Error(idErr.message);
          empId = String(nextId);
        }

        const { error: invErr } = await supabaseAdmin.from('invitations').upsert(
          {
            email,
            full_name: fullName,
            phone: m.phone || null,
            employee_id: empId,
            department,
            role,
            team_id: m.team_id || null,
            invited_by: callerId,
            status: 'pending',
          },
          { onConflict: 'email' }
        );
        if (invErr) throw new Error(invErr.message);

        const { data: authData, error: createErr } = await supabaseAdmin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName, department, employee_id: empId },
        });

        if (createErr || !authData.user) {
          // Rollback pending invitation if auth user creation failed
          await supabaseAdmin.from('invitations').delete().eq('email', email).eq('status', 'pending');
          throw new Error(createErr?.message || `Failed to create user ${email}`);
        }

        created.push({
          id: authData.user.id,
          full_name: fullName,
          email,
          employee_id: empId,
          department,
          role,
        });
      }

      await supabaseAdmin.from('activity_logs').insert({
        actor_id: callerId,
        action: created.length > 1 ? 'bulk_members_created' : 'member_created',
        entity_type: 'profile',
        details: { count: created.length, employee_ids: created.map((c) => c.employee_id) },
      });

      return new Response(JSON.stringify({ created }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'reset_password') {
      const targetUserId = String(body.user_id || '');
      const newPassword = String(body.password || '');
      if (!targetUserId || newPassword.length < 6) {
        return new Response(JSON.stringify({ error: 'Valid user_id and password (min 6 chars) required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: targetProf } = await supabaseAdmin
        .from('profiles')
        .select('id, role')
        .eq('id', targetUserId)
        .single();

      if (!targetProf) {
        return new Response(JSON.stringify({ error: 'Member not found.' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (callerProfile.role !== 'admin' && targetProf.role !== 'member') {
        return new Response(JSON.stringify({ error: 'Program Lead can only reset Marketing Member passwords.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { error: updErr } = await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
        password: newPassword,
      });
      if (updErr) throw new Error(updErr.message);

      await supabaseAdmin.from('activity_logs').insert({
        actor_id: callerId,
        action: 'member_password_updated',
        entity_type: 'profile',
        entity_id: targetUserId,
      });

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Unsupported action.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Unexpected server error' }),
      {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
