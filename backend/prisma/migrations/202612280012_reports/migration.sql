ALTER TABLE reviews ADD COLUMN tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE TYPE "ReportStatus" AS ENUM ('RECEIVED','REVIEWING','ACTIONED','DISMISSED','CLOSED');
CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  target_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 5 AND 1000),
  status "ReportStatus" NOT NULL DEFAULT 'RECEIVED',
  result TEXT,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL,
  CHECK (reporter_id<>target_id)
);
CREATE INDEX reports_reporter_id_created_at_idx ON reports(reporter_id,created_at);
CREATE INDEX reports_status_created_at_idx ON reports(status,created_at);
CREATE UNIQUE INDEX reports_one_pending ON reports(reporter_id,target_id) WHERE status <> 'CLOSED';
GRANT SELECT,INSERT,UPDATE(status,result,updated_at) ON reports TO workbridge_app;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY file_report ON reports FOR INSERT WITH CHECK (
  reporter_id=current_setting('app.user_id',true) AND status='RECEIVED' AND result IS NULL
);
CREATE POLICY view_reports ON reports FOR SELECT USING (
  reporter_id=current_setting('app.user_id',true) OR
  (target_id<>current_setting('app.user_id',true) AND wb_has_permission('REPORTS'))
);
CREATE POLICY review_reports ON reports FOR UPDATE USING (
  target_id<>current_setting('app.user_id',true) AND reporter_id<>current_setting('app.user_id',true)
  AND wb_has_permission('REPORTS')
) WITH CHECK (
  target_id<>current_setting('app.user_id',true) AND reporter_id<>current_setting('app.user_id',true)
  AND wb_has_permission('REPORTS')
);
