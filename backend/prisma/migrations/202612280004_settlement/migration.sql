-- Existing contracts retain their original terms. Only new contracts default to 10%.
ALTER TABLE contracts ADD COLUMN fee_rate integer NOT NULL DEFAULT 0 CHECK (fee_rate IN (0, 10));
ALTER TABLE contracts ALTER COLUMN fee_rate SET DEFAULT 10;
ALTER TABLE settlements
  ADD COLUMN fee_rate integer NOT NULL DEFAULT 0,
  ADD COLUMN fee_amount integer NOT NULL DEFAULT 0,
  ADD COLUMN net_amount integer,
  ADD CONSTRAINT settlement_total CHECK (
    (fee_rate=0 AND fee_amount=0 AND (net_amount IS NULL OR net_amount=amount))
    OR (fee_rate=10 AND fee_amount=amount/10 AND net_amount IS NOT NULL AND net_amount=amount-fee_amount)
  );
