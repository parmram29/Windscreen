-- Driver sign-up and the audit trail.
-- Statements are separated by the breakpoint marker so each runs on its own.

CREATE TYPE driver_application_status AS ENUM ('pending', 'approved', 'rejected');
--> statement-breakpoint
CREATE TABLE driver_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  status driver_application_status NOT NULL DEFAULT 'pending',
  plate_number text NOT NULL,
  vehicle jsonb NOT NULL,
  registration jsonb NOT NULL,
  insurance jsonb NOT NULL,
  ownership text NOT NULL CHECK (ownership IN ('owned', 'rented')),
  owner_permission_provided boolean NOT NULL,
  assessed_tier text CHECK (assessed_tier IN ('standard', 'xl', 'deluxe')),
  problems jsonb NOT NULL DEFAULT '[]'::jsonb,
  decided_by text,
  decision_reason text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
-- A person can have only one application waiting for review at a time.
CREATE UNIQUE INDEX driver_applications_one_pending_per_user
  ON driver_applications (user_id) WHERE status = 'pending';
--> statement-breakpoint
CREATE INDEX driver_applications_status_created ON driver_applications (status, created_at);
--> statement-breakpoint
CREATE TABLE audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id text,
  actor_roles text[] NOT NULL DEFAULT '{}',
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  outcome text NOT NULL CHECK (outcome IN ('success', 'denied', 'failure')),
  request_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
--> statement-breakpoint
CREATE INDEX audit_events_occurred_at ON audit_events (occurred_at);
--> statement-breakpoint
-- The audit trail is append-only, even for the application's own database role.
CREATE FUNCTION audit_events_reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only';
END
$$;
--> statement-breakpoint
CREATE TRIGGER audit_events_append_only
  BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_events_reject_change();
