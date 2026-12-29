BEGIN;
SET LOCAL lock_timeout='4s';
-- 거래 권한은 현재 소유자와 참가자를 기준으로 판정한다.
-- 기존 후기는 해당 회원의 최초 역할에 남겨 둔다.
ALTER TABLE reviews ADD COLUMN target_role "Role";
ALTER POLICY own_projects ON projects WITH CHECK(owner_id=wb_actor() AND
  EXISTS (SELECT FROM profiles WHERE user_id=wb_actor()));
ALTER POLICY submissions_add ON applications WITH CHECK(freelancer_id=wb_actor() AND
  EXISTS (SELECT FROM profiles WHERE user_id=wb_actor())
  AND NOT wb_owner(project_id));
ALTER POLICY own_bookmarks ON bookmarks USING(user_id=wb_actor() AND EXISTS(
  SELECT FROM profiles WHERE user_id=wb_actor()))
  WITH CHECK(user_id=wb_actor() AND EXISTS(
  SELECT FROM profiles WHERE user_id=wb_actor())
  AND EXISTS(SELECT FROM projects WHERE id=project_id AND deleted_at IS NULL AND status<>'DRAFT'));

CREATE TABLE practice_trades (
  id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  kind text NOT NULL CHECK (kind IN ('APPLY','DIRECT')), target_id text NOT NULL,
  title text NOT NULL, counterpart text NOT NULL,
  amount integer NOT NULL CHECK(amount BETWEEN 100 AND 1000000000),
  duration integer NOT NULL CHECK(duration BETWEEN 1 AND 3650), scope text NOT NULL,
  status text NOT NULL DEFAULT 'SIGNING' CHECK(status IN ('SIGNING','SIGNED','ACTIVE','DELIVERED','COMPLETED','REVIEWED')),
  version integer NOT NULL DEFAULT 0, signer text,
  provider text CHECK(provider IN ('TOSS','MOCK')), order_id text UNIQUE, order_at timestamptz(3),
  paid_at timestamptz(3), settled_at timestamptz(3),
  payment_pending boolean NOT NULL DEFAULT false, payment_key text UNIQUE,
  delivery text, fee integer, net integer, rating integer CHECK(rating BETWEEN 1 AND 5), comment text,
  partner_rating integer CHECK(partner_rating BETWEEN 1 AND 5), partner_comment text,
  created_at timestamptz(3) NOT NULL DEFAULT current_timestamp, updated_at timestamptz(3) NOT NULL,
  CHECK ((status='SIGNING')=(signer IS NULL)),
  CHECK (NOT payment_pending OR (status='SIGNED' AND order_id IS NOT NULL AND payment_key IS NOT NULL)),
  CHECK ((status IN ('SIGNING','SIGNED'))=(provider IS NULL)),
  CHECK ((provider IS NULL)=(paid_at IS NULL)),
  CHECK ((status IN ('COMPLETED','REVIEWED'))=(settled_at IS NOT NULL)),
  CHECK (status NOT IN ('COMPLETED','REVIEWED') OR
    (delivery IS NOT NULL AND fee IS NOT NULL AND net IS NOT NULL AND fee=amount/10 AND net=amount-fee)),
  CHECK (status<>'REVIEWED' OR (rating IS NOT NULL AND comment IS NOT NULL AND partner_rating IS NOT NULL AND partner_comment IS NOT NULL))
);
CREATE INDEX practice_trades_user_id_updated_at_idx ON practice_trades(user_id,updated_at);
CREATE UNIQUE INDEX practice_trades_open_target ON practice_trades(user_id,kind,target_id) WHERE status<>'REVIEWED';
ALTER TABLE practice_trades ENABLE ROW LEVEL SECURITY;
CREATE POLICY practice_owner ON practice_trades FOR ALL USING(user_id=wb_actor()) WITH CHECK(user_id=wb_actor());
REVOKE ALL ON practice_trades FROM PUBLIC,workbridge_app;
GRANT SELECT,INSERT,UPDATE(status,version,signer,provider,order_id,order_at,paid_at,settled_at,payment_pending,payment_key,
  delivery,fee,net,rating,comment,partner_rating,partner_comment,updated_at) ON practice_trades TO workbridge_app;
COMMIT;
