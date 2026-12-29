-- 운영 통계 권한은 개별 공고·주문·회원 정보를 볼 수 있는 권한과 분리한다.
CREATE FUNCTION public.wb_metrics(day_from date, day_to date, sample_scope text, trade_status public."ContractStatus")
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  start_at timestamptz := day_from::timestamp AT TIME ZONE 'Asia/Seoul';
  stop_at timestamptz := (day_to + 1)::timestamp AT TIME ZONE 'Asia/Seoul';
  totals jsonb;
BEGIN
  IF NOT public.wb_has_permission('METRICS')
     OR EXISTS (SELECT 1 FROM public.member_restrictions WHERE user_id=public.wb_actor())
     OR day_from IS NULL OR day_to IS NULL OR day_from>day_to
     OR sample_scope IS NULL OR sample_scope NOT IN ('ALL', 'TEST', 'SEED') THEN
    RETURN NULL;
  END IF;

  -- 시드 생성기의 고정 ID만 구분한다. 같은 계정으로 새로 진행한 거래는 테스트 거래다.
  WITH trades AS (
    SELECT id, status, created_at FROM public.contracts
    WHERE (trade_status IS NULL OR status=trade_status)
      AND (sample_scope='ALL' OR (id ~ '^trade-contract-[0-9]+$')=(sample_scope='SEED'))
  ), states AS (
    SELECT status, count(*) AS n FROM trades
    WHERE created_at>=start_at AND created_at<stop_at GROUP BY status
  ), approvals AS (
    SELECT count(*) AS n, coalesce(sum(p.amount),0) AS amount
    FROM public.payments p JOIN trades t ON t.id=p.contract_id
    WHERE p.held_at>=start_at AND p.held_at<stop_at
  ), reimbursements AS (
    SELECT count(*) AS n, coalesce(sum(r.amount),0) AS amount
    FROM public.refunds r JOIN public.payments p ON p.id=r.payment_id JOIN trades t ON t.id=p.contract_id
    WHERE r.status='REFUNDED' AND r.processed_at>=start_at AND r.processed_at<stop_at
  ), payouts AS (
    SELECT count(*) AS n, coalesce(sum(s.amount),0) AS amount,
      coalesce(sum(s.fee_amount),0) AS fee, coalesce(sum(coalesce(s.net_amount,s.amount)),0) AS net
    FROM public.settlements s JOIN trades t ON t.id=s.contract_id
    WHERE s.created_at>=start_at AND s.created_at<stop_at
  )
  SELECT jsonb_build_object(
    'newMembers', (SELECT count(*) FROM public.users
      WHERE created_at>=start_at AND created_at<stop_at
        AND (sample_scope='ALL' OR (id IN ('client','freelancer','creator')
          OR id ~ '^trade-(client|freelancer)-[0-9]+$')=(sample_scope='SEED'))),
    'postedProjects', (SELECT count(*) FROM public.projects
      WHERE status<>'DRAFT' AND deleted_at IS NULL AND created_at>=start_at AND created_at<stop_at
        AND (sample_scope='ALL' OR (id ~ '^(sample|trade-project)-[0-9]+$')=(sample_scope='SEED'))),
    'contractsByStatus', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'status',status, 'count',n) ORDER BY status),'[]'::jsonb) FROM states),
    'approvals', jsonb_build_object('count',a.n,'amount',a.amount),
    'refunds', jsonb_build_object('count',r.n,'amount',r.amount),
    'settlements', jsonb_build_object('count',s.n,'amount',s.amount,'feeAmount',s.fee,'netAmount',s.net)
  ) INTO totals FROM approvals a, reimbursements r, payouts s;
  RETURN totals;
END;
$$;
REVOKE ALL ON FUNCTION public.wb_metrics(date,date,text,public."ContractStatus") FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.wb_metrics(date,date,text,public."ContractStatus") TO workbridge_app;
