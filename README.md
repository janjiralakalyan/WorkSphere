# WorkSphere

**One Workspace. Every Team. Every Target.**

WorkSphere is an internal company program, marketing team, registration target, and daily performance management platform built with React, Vite, TypeScript, Tailwind CSS, Recharts, and Supabase.

## Tech Stack

- **Frontend:** React 19 + Vite + TypeScript + Tailwind CSS v4
- **Backend & Auth:** Supabase Auth + PostgreSQL + Row Level Security + Storage + Realtime
- **State & Forms:** TanStack Query + React Hook Form + Zod
- **Charts & Exports:** Recharts + Lucide React + SheetJS (`xlsx`)
- **Timezone:** Asia/Kolkata (IST)

## Supabase Setup

1. Create a new Supabase project.
2. Push the database schema, RLS policies, triggers, and storage buckets automatically using Supabase CLI:
   ```bash
   npm run db:login
   npm run db:link
   npm run db:push
   ```
   *(Or paste [setup_all.sql](supabase/setup_all.sql) in the Supabase Dashboard SQL Editor.)*
3. Copy `.env.example` to `.env` and fill in your credentials:
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```
4. Start the app (`npm run dev`), open `/login`, and use the **Setup Admin** tab to bootstrap the first organization Admin account.
5. From **Team Members**, invite Program Leads and Marketing Members—invited users activate their account securely via **Activate Invite** on `/login`.

## Local Development & Verification

```bash
npm install
npm run dev
npm run build
npm run lint
```

## Keyboard Shortcuts

- `Ctrl + K`: Global Search (programs, teams, members, tasks, reports)
- `Alt + N`: Create Program / Event
- `Alt + M`: Invite Member
- `Alt + T`: Assign Task
- `Alt + R`: Review Daily Reports
