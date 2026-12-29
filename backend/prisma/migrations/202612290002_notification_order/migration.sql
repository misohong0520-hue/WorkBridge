-- 같은 회원에게 전달할 알림이 서로 다른 업무에서 동시에 생겨도 먼저 저장을 마친 묶음부터 정렬한다.
-- 발신자는 수신자의 알림을 읽을 수 없다. 이 함수는 목록이나 기존 시각을 반환하지 않고 새 묶음의 시각만 정한다.
CREATE FUNCTION public.wb_notification_time(recipients text[]) RETURNS timestamptz
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  lock_id bigint;
  latest timestamptz;
BEGIN
  -- 여러 회원이 겹쳐도 항상 같은 순서로 잠근다. 잠금은 업무 저장이 확정되거나 취소될 때 해제된다.
  FOR lock_id IN
    SELECT DISTINCT hashtextextended('workbridge:notifications:' || recipient, 0)
    FROM unnest(recipients) AS ids(recipient)
    ORDER BY 1
  LOOP
    PERFORM pg_advisory_xact_lock(lock_id);
  END LOOP;

  -- 잠금을 기다리는 동안 앞선 요청이 저장한 알림까지 포함해 수신자별 최신 한 건만 찾는다.
  SELECT max(last_notice.created_at) INTO latest
  FROM unnest(recipients) AS ids(recipient)
  CROSS JOIN LATERAL (
    SELECT created_at FROM public.notifications
    WHERE recipient_id = ids.recipient
    ORDER BY created_at DESC, id DESC LIMIT 1
  ) AS last_notice;

  -- 저장 단위가 밀리초이므로 시각이 겹칠 때도 뒤에 온 알림이 이전 일괄 읽음 범위에 들어가지 않게 한다.
  RETURN greatest(clock_timestamp()::timestamptz(3), latest + interval '1 millisecond');
END;
$$;
REVOKE ALL ON FUNCTION public.wb_notification_time(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.wb_notification_time(text[]) TO workbridge_app;
