ALTER TYPE "ProjectStatus" ADD VALUE IF NOT EXISTS 'SCHEDULED' BEFORE 'OPEN';
ALTER TABLE public.projects
  ADD COLUMN starts_at TIMESTAMPTZ(3),
  ADD COLUMN min_experience_years INTEGER CHECK (min_experience_years BETWEEN 0 AND 80),
  ADD COLUMN estimated_hours INTEGER CHECK (estimated_hours BETWEEN 1 AND 87600),
  ADD CONSTRAINT projects_schedule_dates CHECK (starts_at IS NULL OR starts_at < deadline);
CREATE INDEX projects_status_starts_at_idx ON public.projects(status, starts_at);

-- 지원서 내용은 RLS로 보호하면서 공개 공고에는 전체 지원자 수만 반환한다.
CREATE FUNCTION public.wb_application_count(project_id text)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT COUNT(*)::integer
  FROM public.applications AS a
  JOIN public.projects AS p ON p.id = a.project_id
  WHERE p.id = $1 AND p.deleted_at IS NULL
    AND (p.status <> 'DRAFT' OR p.owner_id = current_setting('app.user_id', true))
$$;
REVOKE ALL ON FUNCTION public.wb_application_count(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.wb_application_count(text) TO workbridge_app;

-- 프리랜서의 지원 트랜잭션에도 잠금만 허용한다. 공고 수정 권한은 소유자에게 남긴다.
CREATE FUNCTION public.wb_lock_project(project_id text)
RETURNS text
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT p.id FROM public.projects AS p
  WHERE p.id = $1 AND p.deleted_at IS NULL
    AND NULLIF(current_setting('app.user_id', true), '') IS NOT NULL
    AND (p.status <> 'DRAFT' OR p.owner_id = current_setting('app.user_id', true))
  FOR UPDATE
$$;
REVOKE ALL ON FUNCTION public.wb_lock_project(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.wb_lock_project(text) TO workbridge_app;
