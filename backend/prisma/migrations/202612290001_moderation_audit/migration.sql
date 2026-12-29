-- 기존 감사 이력 정책에 신고와 회원 관리의 이해관계 검사를 더한다.
-- 제한 정책은 기존 허용 정책과 함께 통과해야 한다. FOR ALL의 USING 조건은
-- 별도 WITH CHECK가 없으면 새로 쓰는 행에도 적용된다. 결제·환불 이력은 기존 기준을 유지한다.
CREATE POLICY moderation_audit_scope ON public.audit_entries
  AS RESTRICTIVE FOR ALL TO workbridge_app
  USING (
    CASE
      WHEN action LIKE 'REPORT:%' THEN
        public.wb_has_permission('REPORTS')
        AND NOT EXISTS (
          SELECT FROM public.member_restrictions WHERE user_id = current_setting('app.user_id', true)
        )
        AND EXISTS (
          SELECT FROM public.reports r
          WHERE r.id = audit_entries.target_id
            AND r.reporter_id <> current_setting('app.user_id', true)
            AND r.target_id <> current_setting('app.user_id', true)
        )
      WHEN action LIKE 'MEMBER:%' THEN
        public.wb_has_permission('MEMBERS')
        AND target_id <> current_setting('app.user_id', true)
        AND NOT EXISTS (
          SELECT FROM public.member_restrictions WHERE user_id = current_setting('app.user_id', true)
        )
      ELSE true
    END
  );
