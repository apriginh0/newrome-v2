CREATE TABLE IF NOT EXISTS telemetry_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  install_id TEXT NOT NULL,
  app_version TEXT NOT NULL,
  os TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('error', 'heartbeat', 'diagnostic')),
  module TEXT,
  error_code TEXT,
  message TEXT,
  payload_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_telemetry_created ON telemetry_events(created_at);
CREATE INDEX IF NOT EXISTS idx_telemetry_type ON telemetry_events(event_type);
CREATE INDEX IF NOT EXISTS idx_telemetry_install ON telemetry_events(install_id);
