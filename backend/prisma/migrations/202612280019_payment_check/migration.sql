-- Reconciliation metadata applies only to future checks. Existing amounts are not rewritten.
ALTER TABLE payments ADD COLUMN check_reason TEXT, ADD COLUMN retry_at TIMESTAMPTZ(3);
ALTER TABLE payments ADD CONSTRAINT payment_check_pair CHECK ((check_reason IS NULL) = (retry_at IS NULL));
