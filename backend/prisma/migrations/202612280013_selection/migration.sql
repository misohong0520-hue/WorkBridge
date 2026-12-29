CREATE OR REPLACE FUNCTION wb_selected(pid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
 SELECT EXISTS(SELECT 1 FROM public.contracts WHERE project_id=pid AND freelancer_id=public.wb_actor()
   AND status::text IN ('NEGOTIATING','SIGNING'))
$$;
