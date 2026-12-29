-- 기존 회원·공고·지원서와 계약 채팅을 변경하지 않고 계약 전 문의 전용 테이블만 추가한다.
BEGIN;
CREATE TABLE public.inquiries (
  id text PRIMARY KEY,
  host_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  member_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  project_id text REFERENCES public.projects(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CHECK (host_id <> member_id),
  UNIQUE (project_id,member_id)
);
CREATE INDEX inquiries_host_id_idx ON public.inquiries(host_id);
CREATE INDEX inquiries_member_id_idx ON public.inquiries(member_id);
-- 프로필 문의에서는 두 회원이 서로의 프로필에서 동시에 시작해도 한 대화로 만난다.
CREATE UNIQUE INDEX inquiry_profile_pair ON public.inquiries
  (LEAST(host_id,member_id), GREATEST(host_id,member_id)) WHERE project_id IS NULL;

CREATE TABLE public.inquiry_messages (
  id text PRIMARY KEY,
  inquiry_id text NOT NULL REFERENCES public.inquiries(id) ON DELETE CASCADE ON UPDATE CASCADE,
  sender_id text NOT NULL,
  request_id text NOT NULL,
  sequence integer NOT NULL CHECK (sequence > 0),
  text text NOT NULL CHECK (char_length(text) <= 2000),
  object_key text UNIQUE,
  content_type text CHECK (content_type IN ('application/pdf','image/png','image/webp','image/jpeg')),
  size integer CHECK (size BETWEEN 1 AND 5242880),
  file_hash text,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (num_nonnulls(object_key, content_type, size, file_hash) IN (0,4)),
  CHECK (length(trim(text)) > 0 OR object_key IS NOT NULL),
  UNIQUE (inquiry_id,sequence),
  UNIQUE (inquiry_id,sender_id,request_id)
);
CREATE TABLE public.inquiry_reads (
  inquiry_id text NOT NULL REFERENCES public.inquiries(id) ON DELETE CASCADE ON UPDATE CASCADE,
  user_id text NOT NULL,
  sequence integer NOT NULL CHECK (sequence > 0),
  PRIMARY KEY (inquiry_id,user_id)
);

-- 계약 전에는 계약 번호가 없다. 공고 소유자와 문의자 또는 프로필 주인과 방문자만 대화를 볼 수 있다.
ALTER TABLE public.inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inquiry_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inquiry_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.inquiries, public.inquiry_messages, public.inquiry_reads FROM PUBLIC, workbridge_app;
GRANT SELECT, INSERT ON public.inquiries, public.inquiry_messages, public.inquiry_reads TO workbridge_app;
GRANT UPDATE(sequence) ON public.inquiry_reads TO workbridge_app;

CREATE POLICY inquiry_participants ON public.inquiries FOR SELECT
  USING (public.wb_actor() IN (host_id,member_id));
-- 공고 작성자가 먼저 연락할 때는 해당 공고의 검토 중인 지원서가 있어야 한다.
CREATE POLICY inquiry_start ON public.inquiries FOR INSERT WITH CHECK (
  EXISTS (SELECT FROM public.profiles WHERE user_id=public.wb_actor()) AND (
    (project_id IS NULL AND member_id=public.wb_actor() AND EXISTS (
      SELECT FROM public.profiles f WHERE f.user_id=host_id
        AND (f.role='FREELANCER' OR (NULLIF(f.category,'') IS NOT NULL AND cardinality(f.skills)>0))
    )) OR
    (project_id IS NOT NULL AND EXISTS (
      SELECT FROM public.projects p WHERE p.id=inquiries.project_id AND p.owner_id=host_id
        AND p.deleted_at IS NULL AND p.deadline>clock_timestamp()
        AND (p.status='OPEN' OR (p.status='SCHEDULED' AND p.starts_at<=clock_timestamp()))
        AND (member_id=public.wb_actor() OR (host_id=public.wb_actor() AND EXISTS (
          SELECT FROM public.applications a WHERE a.project_id=p.id AND a.freelancer_id=member_id AND a.status='PENDING'
        )))
    ))
  )
);
-- 하위 행의 EXISTS 조회에도 위의 두 참여자 제한이 적용된다. 마감 이후에는 보낸 내용만 열람한다.
CREATE POLICY inquiry_message_view ON public.inquiry_messages FOR SELECT USING (
  EXISTS (SELECT FROM public.inquiries i WHERE i.id=inquiry_id)
);
CREATE POLICY inquiry_message_send ON public.inquiry_messages FOR INSERT WITH CHECK (
  sender_id=public.wb_actor() AND EXISTS (
    SELECT FROM public.inquiries i WHERE i.id=inquiry_id AND (i.project_id IS NULL OR EXISTS (
      SELECT FROM public.projects p WHERE p.id=i.project_id AND p.deleted_at IS NULL
        AND p.deadline>clock_timestamp() AND (p.status='OPEN' OR (p.status='SCHEDULED' AND p.starts_at<=clock_timestamp()))
    ))
  )
);
-- 읽음 표시는 두 사람이 보되, 실제 메시지에 대한 본인 위치만 저장한다.
CREATE POLICY inquiry_read_view ON public.inquiry_reads FOR SELECT USING (
  EXISTS (SELECT FROM public.inquiries i WHERE i.id=inquiry_id)
);
CREATE POLICY inquiry_read_add ON public.inquiry_reads FOR INSERT WITH CHECK (
  user_id=public.wb_actor() AND EXISTS (SELECT FROM public.inquiry_messages m
    WHERE m.inquiry_id=inquiry_reads.inquiry_id AND m.sequence=inquiry_reads.sequence)
);
CREATE POLICY inquiry_read_move ON public.inquiry_reads FOR UPDATE USING (user_id=public.wb_actor())
  WITH CHECK (user_id=public.wb_actor() AND EXISTS (SELECT FROM public.inquiry_messages m
    WHERE m.inquiry_id=inquiry_reads.inquiry_id AND m.sequence=inquiry_reads.sequence));
COMMIT;
