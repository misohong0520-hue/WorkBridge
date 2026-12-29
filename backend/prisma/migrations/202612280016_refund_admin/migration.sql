-- Keep actual refund transitions in the customer transaction after the operator grants are verified.
CREATE POLICY refund_process ON refunds FOR UPDATE USING(wb_has_permission('REFUNDS') AND requested_by<>wb_actor() AND status='REQUESTED')
WITH CHECK(wb_has_permission('REFUNDS') AND status='PROCESSING');
