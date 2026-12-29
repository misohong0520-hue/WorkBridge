BEGIN;
SET LOCAL lock_timeout='4s';
CREATE TYPE public."InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN');

CREATE TABLE public.invitations (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE ON UPDATE CASCADE,
  client_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  freelancer_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  project_version integer NOT NULL CHECK (project_version > 0),
  message text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 1000),
  status public."InvitationStatus" NOT NULL DEFAULT 'PENDING',
  contract_id text REFERENCES public.contracts(id) ON DELETE CASCADE ON UPDATE CASCADE,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  responded_at timestamptz(3),
  CHECK (client_id <> freelancer_id),
  CHECK (client_id NOT LIKE 'wb-market-%' AND freelancer_id NOT LIKE 'wb-market-%'
     AND project_id NOT LIKE 'wb-market-%'),
  CHECK ((status = 'PENDING') = (responded_at IS NULL)),
  CHECK ((status = 'ACCEPTED') = (contract_id IS NOT NULL))
);
CREATE UNIQUE INDEX invitations_contract_id_key ON public.invitations(contract_id);
CREATE UNIQUE INDEX invitations_project_id_freelancer_id_project_version_key
  ON public.invitations(project_id, freelancer_id, project_version);
-- 한 공고의 같은 조건으로 두 사람을 동시에 선정할 수 없다.
CREATE UNIQUE INDEX invitations_one_pending_per_version
  ON public.invitations(project_id, project_version) WHERE status='PENDING';
CREATE INDEX invitations_client_id_created_at_idx ON public.invitations(client_id,created_at);
CREATE INDEX invitations_freelancer_id_created_at_idx ON public.invitations(freelancer_id,created_at);
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE(status,responded_at) ON public.invitations TO workbridge_app;
CREATE POLICY invitation_read ON public.invitations FOR SELECT
  USING (public.wb_actor() IN (client_id, freelancer_id));
CREATE POLICY invitation_send ON public.invitations FOR INSERT WITH CHECK (
  status='PENDING' AND client_id=public.wb_actor()
  AND EXISTS (SELECT FROM public.projects p WHERE p.id=project_id AND p.owner_id=client_id
    AND p.deleted_at IS NULL AND p.version=project_version AND p.status='OPEN')
  AND EXISTS (SELECT FROM public.profiles f WHERE f.user_id=freelancer_id AND (f.role='FREELANCER' OR (NULLIF(f.category,'') IS NOT NULL AND cardinality(f.skills)>0)))
  AND EXISTS (SELECT FROM public.profiles c WHERE c.user_id=client_id)
);
CREATE POLICY invitation_answer ON public.invitations FOR UPDATE
  USING (status='PENDING' AND public.wb_actor() IN (client_id,freelancer_id))
  WITH CHECK ((status='DECLINED' AND freelancer_id=public.wb_actor())
           OR (status='WITHDRAWN' AND client_id=public.wb_actor()));

-- 프리랜서의 수락은 지정된 공고와 조건에 한해 의뢰인이 미리 내린 선정 결정을 확정한다.
-- 프리랜서에게 다른 사람의 지원서 수정 권한이나 의뢰인 권한을 넘기지 않는다.
CREATE FUNCTION public.wb_accept_invitation(iid text)
RETURNS TABLE (contract_id text, rejected_id text, recipient_id text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  inv public.invitations%ROWTYPE;
  post public.projects%ROWTYPE;
  applicant text;
  agreement text := gen_random_uuid()::text;
BEGIN
  -- 공개 지원·수정·마감과 동일하게 공고부터 잠근 뒤 의뢰 상태를 재확인한다.
  SELECT p.* INTO post FROM public.projects p JOIN public.invitations i ON i.project_id=p.id
    WHERE i.id=iid AND i.freelancer_id=public.wb_actor() FOR UPDATE OF p;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO inv FROM public.invitations WHERE id=iid AND freelancer_id=public.wb_actor()
    AND status='PENDING' FOR UPDATE;
  IF NOT FOUND OR post.owner_id<>inv.client_id OR post.version<>inv.project_version
    OR post.deleted_at IS NOT NULL OR post.status<>'OPEN' OR post.deadline<=clock_timestamp()
    OR EXISTS (SELECT FROM public.member_restrictions WHERE user_id IN (inv.client_id,inv.freelancer_id))
    OR NOT EXISTS (SELECT FROM public.profiles WHERE user_id=inv.client_id)
    OR NOT EXISTS (SELECT FROM public.profiles WHERE user_id=inv.freelancer_id AND (role='FREELANCER' OR (NULLIF(category,'') IS NOT NULL AND cardinality(skills)>0)))
    THEN RETURN; END IF;

  -- 발송 후 일반 지원을 먼저 했다면 해당 지원서를 유지한다. 이미 거절된 지원은 복구하지 않는다.
  SELECT a.id INTO applicant FROM public.applications a WHERE a.project_id=post.id
    AND a.freelancer_id=inv.freelancer_id AND a.status='PENDING' FOR UPDATE;
  IF FOUND THEN
    UPDATE public.applications SET status='ACCEPTED',updated_at=now() WHERE id=applicant;
  ELSE
    IF EXISTS (SELECT FROM public.applications a WHERE a.project_id=post.id AND a.freelancer_id=inv.freelancer_id)
      THEN RETURN; END IF;
    applicant := gen_random_uuid()::text;
    INSERT INTO public.applications (id,project_id,freelancer_id,amount,duration,message,status,updated_at)
      VALUES (applicant,post.id,inv.freelancer_id,post.budget,post.duration,
              '의뢰인의 직접 의뢰를 수락했습니다.','ACCEPTED',now());
  END IF;
  UPDATE public.projects SET status='MATCHED',version=version+1,updated_at=now() WHERE id=post.id;
  INSERT INTO public.contracts (id,project_id,application_id,client_id,freelancer_id,updated_at)
    VALUES (agreement,post.id,applicant,inv.client_id,inv.freelancer_id,now());
  UPDATE public.invitations SET status='ACCEPTED',contract_id=agreement,responded_at=now() WHERE id=iid;
  RETURN QUERY
    WITH rejected AS (
      UPDATE public.applications SET status='REJECTED',rejection_reason='다른 지원자가 선정되었습니다.',
        updated_at=now() WHERE project_id=post.id AND status='PENDING'
        RETURNING id, freelancer_id
    )
    SELECT agreement, r.id, r.freelancer_id FROM (VALUES (1)) AS seed(n) LEFT JOIN rejected r ON true;
END;
$$;
REVOKE ALL ON FUNCTION public.wb_accept_invitation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.wb_accept_invitation(text) TO workbridge_app;
COMMIT;
