-- Additive migration. Verify the target, take a backup, and test before use.
-- Existing rows are intentionally left unlinked: dates alone cannot identify
-- which booking and accounting records represent the same activity.
BEGIN;

CREATE TABLE IF NOT EXISTS unified_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 80),
  space text NOT NULL CHECK (space IN ('basketball_full', 'basketball_a', 'basketball_b', 'badminton')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  kind text NOT NULL CHECK (kind IN ('group', 'rental', 'course')),
  public_booking boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES members(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

ALTER TABLE booking_sessions ADD COLUMN IF NOT EXISTS activity_id uuid REFERENCES unified_activities(id);
ALTER TABLE account_entries ADD COLUMN IF NOT EXISTS activity_id uuid REFERENCES unified_activities(id);
CREATE UNIQUE INDEX IF NOT EXISTS booking_sessions_activity_id_idx ON booking_sessions(activity_id) WHERE activity_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS account_entries_activity_id_idx ON account_entries(activity_id) WHERE activity_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS unified_activities_time_idx ON unified_activities(starts_at, ends_at);

COMMIT;
