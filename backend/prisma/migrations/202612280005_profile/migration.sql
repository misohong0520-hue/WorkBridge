-- All additions are nullable or in separate tables. Existing profile and sign-in data stay intact.
ALTER TABLE profiles
  ADD COLUMN company_name TEXT,
  ADD COLUMN industry TEXT,
  ADD COLUMN website TEXT,
  ADD COLUMN category TEXT,
  ADD COLUMN years_experience INTEGER CHECK (years_experience BETWEEN 0 AND 100),
  ADD COLUMN hourly_rate INTEGER CHECK (hourly_rate BETWEEN 1 AND 1000000000);

CREATE TABLE profile_avatars (
  user_id TEXT PRIMARY KEY REFERENCES profiles(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL CHECK (content_type IN ('image/png','image/jpeg','image/webp'))
);
CREATE TYPE "AdminPermission" AS ENUM ('METRICS','SETTLEMENTS','REFUNDS','MEMBERS','REPORTS');
CREATE TABLE admin_grants (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  permission "AdminPermission" NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ(3),
  revoked_at TIMESTAMPTZ(3),
  PRIMARY KEY(user_id, permission)
);
CREATE TABLE member_restrictions (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  restricted_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE audit_entries (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  target_id TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX audit_entries_target_id_created_at_idx ON audit_entries(target_id,created_at);

GRANT SELECT,INSERT,UPDATE ON profile_avatars TO workbridge_app;
GRANT SELECT ON admin_grants TO workbridge_app;
GRANT SELECT,INSERT,DELETE ON member_restrictions TO workbridge_app;
GRANT SELECT,INSERT ON audit_entries TO workbridge_app;

ALTER TABLE profile_avatars ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_avatars ON profile_avatars FOR SELECT USING (true);
CREATE POLICY own_avatar ON profile_avatars FOR ALL USING (user_id=current_setting('app.user_id',true))
  WITH CHECK (user_id=current_setting('app.user_id',true));

ALTER TABLE admin_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_own_grants ON admin_grants FOR SELECT USING (user_id=current_setting('app.user_id',true));

-- Called as the existing DB role, with the transaction-scoped actor.
CREATE FUNCTION wb_has_permission(requested "AdminPermission") RETURNS BOOLEAN
  LANGUAGE sql STABLE AS $$
    SELECT EXISTS(
      SELECT 1 FROM public.admin_grants WHERE user_id=current_setting('app.user_id',true)
        AND permission=requested AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())
    )
  $$;
REVOKE ALL ON FUNCTION wb_has_permission("AdminPermission") FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wb_has_permission("AdminPermission") TO workbridge_app;

ALTER TABLE member_restrictions ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_restrictions ON member_restrictions FOR SELECT
  USING (user_id=current_setting('app.user_id',true) OR wb_has_permission('MEMBERS'));
CREATE POLICY restrict_other ON member_restrictions FOR INSERT
  WITH CHECK (user_id<>current_setting('app.user_id',true) AND wb_has_permission('MEMBERS'));
CREATE POLICY release_other ON member_restrictions FOR DELETE
  USING (user_id<>current_setting('app.user_id',true) AND wb_has_permission('MEMBERS'));

ALTER TABLE audit_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_audit ON audit_entries FOR SELECT USING (
  actor_id=current_setting('app.user_id',true) OR
  (action LIKE 'MEMBER:%' AND wb_has_permission('MEMBERS')) OR
  (action LIKE 'REPORT:%' AND wb_has_permission('REPORTS')) OR
  (action NOT LIKE 'MEMBER:%' AND action NOT LIKE 'REPORT:%' AND
    (wb_has_permission('SETTLEMENTS') OR wb_has_permission('REFUNDS')))
);
CREATE POLICY write_audit ON audit_entries FOR INSERT WITH CHECK (
  actor_id=current_setting('app.user_id',true) AND (
    (action LIKE 'MEMBER:%' AND wb_has_permission('MEMBERS')) OR
    (action LIKE 'REPORT:%' AND wb_has_permission('REPORTS')) OR
    (action NOT LIKE 'MEMBER:%' AND action NOT LIKE 'REPORT:%' AND
     (wb_has_permission('SETTLEMENTS') OR wb_has_permission('REFUNDS')))
  )
);
