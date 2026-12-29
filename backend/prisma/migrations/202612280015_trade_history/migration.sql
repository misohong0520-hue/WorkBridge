CREATE UNIQUE INDEX payments_one_live ON payments(contract_id) WHERE status NOT IN ('FAILED','EXPIRED');
DROP INDEX payments_one_active;
CREATE TABLE refunds (
  id text PRIMARY KEY, payment_id text NOT NULL REFERENCES payments(id) ON DELETE CASCADE ON UPDATE CASCADE,
  requested_by text NOT NULL, amount integer NOT NULL CHECK(amount>0), reason text NOT NULL,
  status text NOT NULL DEFAULT 'REQUESTED' CHECK(status IN ('REQUESTED','PROCESSING','FAILED','REFUNDED')),
  created_at timestamptz(3) NOT NULL DEFAULT now(), processed_at timestamptz(3)
);
CREATE UNIQUE INDEX one_refund_per_order ON refunds(payment_id) WHERE status<>'FAILED';
CREATE INDEX refunds_payment_id_created_at_idx ON refunds(payment_id,created_at);
CREATE TABLE payment_events (
  id text PRIMARY KEY, payment_id text NOT NULL REFERENCES payments(id) ON DELETE CASCADE ON UPDATE CASCADE,
  result text NOT NULL, created_at timestamptz(3) NOT NULL DEFAULT now()
);
ALTER TABLE refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY refund_read ON refunds FOR SELECT USING(EXISTS(SELECT FROM payments WHERE id=payment_id));
CREATE POLICY refund_request ON refunds FOR INSERT WITH CHECK(requested_by=wb_actor() AND EXISTS(
  SELECT FROM payments p JOIN contracts c ON p.contract_id=c.id
  WHERE p.id=payment_id AND c.client_id=wb_actor() AND p.amount=refunds.amount AND p.status IN ('HELD','REFUND_PENDING')));
CREATE POLICY refund_change ON refunds FOR UPDATE USING(EXISTS(
  SELECT FROM payments p JOIN contracts c ON p.contract_id=c.id WHERE p.id=payment_id AND c.client_id=wb_actor()));
CREATE POLICY event_read ON payment_events FOR SELECT USING(EXISTS(SELECT FROM payments WHERE id=payment_id));
CREATE POLICY event_add ON payment_events FOR INSERT WITH CHECK(EXISTS(SELECT FROM payments p JOIN contracts c ON c.id=p.contract_id
  WHERE p.id=payment_id AND c.client_id=wb_actor()));
GRANT SELECT,INSERT,UPDATE(status,processed_at) ON refunds TO workbridge_app;
GRANT SELECT,INSERT ON payment_events TO workbridge_app;
-- A webhook can only resolve the owner of a matching Toss order. No secret or payment details leave the DB.
CREATE FUNCTION wb_toss_owner(oid text, pkey text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog, public AS $$
 SELECT c.client_id FROM public.payments p JOIN public.contracts c ON p.contract_id=c.id
 WHERE p.order_id=oid AND p.provider='TOSS' AND p.payment_key=pkey
$$;
REVOKE ALL ON FUNCTION wb_toss_owner(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wb_toss_owner(text,text) TO workbridge_app;
ALTER TABLE deliveries ADD COLUMN version integer NOT NULL DEFAULT 1;
-- Preserve any multiple historical deliveries without modifying existing fields.
WITH numbered AS (SELECT id,row_number() OVER(PARTITION BY contract_id ORDER BY created_at,id) AS n FROM deliveries)
 UPDATE deliveries d SET version=n FROM numbered WHERE d.id=numbered.id AND n>1;
CREATE UNIQUE INDEX deliveries_contract_id_version_key ON deliveries(contract_id,version);
CREATE TABLE progress_entries (
 id text PRIMARY KEY, contract_id text NOT NULL REFERENCES contracts(id) ON DELETE CASCADE ON UPDATE CASCADE,
 author_id text NOT NULL, percent integer NOT NULL CHECK(percent BETWEEN 0 AND 100),
 note text NOT NULL, created_at timestamptz(3) NOT NULL DEFAULT now()
);
CREATE INDEX progress_entries_contract_id_created_at_idx ON progress_entries(contract_id,created_at);
CREATE TABLE revision_requests (
 delivery_id text PRIMARY KEY REFERENCES deliveries(id) ON DELETE CASCADE ON UPDATE CASCADE,
 reason text NOT NULL, created_at timestamptz(3) NOT NULL DEFAULT now()
);
ALTER TABLE progress_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE revision_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY progress_read ON progress_entries FOR SELECT USING(wb_participant(contract_id));
CREATE POLICY progress_add ON progress_entries FOR INSERT WITH CHECK(author_id=wb_actor() AND EXISTS(
 SELECT FROM contracts WHERE id=contract_id AND freelancer_id=wb_actor() AND status IN ('ACTIVE','REVISION_REQUESTED')));
CREATE POLICY revision_read ON revision_requests FOR SELECT USING(EXISTS(SELECT FROM deliveries WHERE id=delivery_id));
CREATE POLICY revision_add ON revision_requests FOR INSERT WITH CHECK(EXISTS(
 SELECT FROM deliveries d JOIN contracts c ON d.contract_id=c.id WHERE d.id=delivery_id AND c.client_id=wb_actor() AND c.status='DELIVERED'));
GRANT SELECT,INSERT ON progress_entries,revision_requests TO workbridge_app;
