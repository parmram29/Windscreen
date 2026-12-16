-- Where each driver who is online was last seen. One row per driver, overwritten, never a trail.
-- A row is "online" only while it is fresh (see PRESENCE_POLICY in the domain); going offline deletes it.
-- See docs/adr/0013-presence-and-dispatch.md.

CREATE TABLE driver_presence (
  user_id text PRIMARY KEY REFERENCES drivers (user_id) ON DELETE CASCADE,
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX driver_presence_updated ON driver_presence (updated_at);
