import { db } from "@/lib/db";
let schemaReady: Promise<void> | undefined;
export async function ensureStaffSchema() {
 if (!schemaReady) schemaReady = db().begin(async sql=>{
  await sql`SELECT pg_advisory_xact_lock(hashtext('ppbc_staff_schema_v1'))`;
  await sql`CREATE TABLE IF NOT EXISTS staff_employees (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, member_id uuid UNIQUE REFERENCES members(id), binding_hash text, binding_expires_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS staff_shifts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), staff_id uuid NOT NULL REFERENCES staff_employees(id), starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, note text NOT NULL DEFAULT '', created_by uuid NOT NULL REFERENCES members(id), created_at timestamptz NOT NULL DEFAULT now(), CHECK (ends_at>starts_at))`;
  await sql`ALTER TABLE staff_shifts ADD COLUMN IF NOT EXISTS hourly_rate numeric(10,2) CHECK (hourly_rate >= 0)`;
  await sql`CREATE TABLE IF NOT EXISTS staff_schedule_publications (month text PRIMARY KEY, paused boolean NOT NULL DEFAULT false, publishing_started_at timestamptz)`;
  await sql`CREATE TABLE IF NOT EXISTS staff_schedule_pending (month text NOT NULL, staff_id uuid NOT NULL REFERENCES staff_employees(id), PRIMARY KEY (month, staff_id))`;
  await sql`CREATE TABLE IF NOT EXISTS staff_payroll_questions_pending (staff_id uuid PRIMARY KEY REFERENCES staff_employees(id) ON DELETE CASCADE, month text NOT NULL, expires_at timestamptz NOT NULL)`;
  await sql`CREATE TABLE IF NOT EXISTS staff_payroll_question_events (event_id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now())`;
 }).then(()=>undefined).catch(error=>{schemaReady=undefined;throw error});
 return schemaReady;
}
