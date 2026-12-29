-- The actor is scoped to one transaction by withActor. Missing or cleared settings are anonymous.
CREATE FUNCTION wb_actor() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.user_id',true),'') $$;
CREATE FUNCTION wb_participant(cid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
 SELECT EXISTS(SELECT 1 FROM public.contracts WHERE id=cid AND public.wb_actor() IN(client_id, freelancer_id))
$$;
CREATE FUNCTION wb_owner(pid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
 SELECT EXISTS(SELECT 1 FROM public.projects WHERE id=pid AND owner_id=public.wb_actor())
$$;
CREATE FUNCTION wb_selected(pid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
 SELECT EXISTS(SELECT 1 FROM public.contracts WHERE project_id=pid AND freelancer_id=public.wb_actor()
   AND status::text IN ('NEGOTIATING','SIGNING','ENDED'))
$$;
REVOKE ALL ON FUNCTION wb_participant(text),wb_owner(text),wb_selected(text),wb_actor() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wb_participant(text),wb_owner(text),wb_selected(text),wb_actor() TO workbridge_app;

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profile_read ON profiles FOR SELECT USING (true);
CREATE POLICY profile_create ON profiles FOR INSERT WITH CHECK(user_id=wb_actor());
CREATE POLICY profile_update ON profiles FOR UPDATE USING(user_id=wb_actor()) WITH CHECK(user_id=wb_actor());
REVOKE UPDATE ON profiles FROM workbridge_app;
GRANT UPDATE(bio,career,skills,company_name,industry,website,category,years_experience,hourly_rate) ON profiles TO workbridge_app;

ALTER TABLE portfolio_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible_files ON portfolio_items FOR SELECT USING(is_public OR user_id=wb_actor());
CREATE POLICY own_files ON portfolio_items FOR ALL USING(user_id=wb_actor()) WITH CHECK(user_id=wb_actor());

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY projects_read ON projects FOR SELECT USING(
 (deleted_at IS NULL AND status <> 'DRAFT') OR owner_id=wb_actor());
CREATE POLICY own_projects ON projects FOR INSERT WITH CHECK(owner_id=wb_actor() AND
 EXISTS(SELECT FROM profiles WHERE user_id=wb_actor() AND role='CLIENT'));
CREATE POLICY project_changes ON projects FOR UPDATE USING(owner_id=wb_actor() AND deleted_at IS NULL)
 WITH CHECK(owner_id=wb_actor());
-- Reopening a failed negotiation is a distinct server operation. Only the previous participant can request it.
CREATE POLICY negotiation_end ON projects FOR UPDATE USING(status='MATCHED' AND wb_selected(id))
 WITH CHECK(status IN ('OPEN','CLOSED') AND wb_selected(id) AND deleted_at IS NULL);
ALTER TABLE estimates ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_estimates ON estimates FOR ALL USING(wb_owner(project_id)) WITH CHECK(wb_owner(project_id));
ALTER POLICY own_bookmarks ON bookmarks USING(user_id=wb_actor() AND EXISTS(
 SELECT FROM profiles WHERE user_id=wb_actor() AND role='FREELANCER'))
 WITH CHECK(user_id=wb_actor() AND EXISTS(SELECT FROM profiles WHERE user_id=wb_actor() AND role='FREELANCER')
 AND EXISTS(SELECT FROM projects WHERE id=project_id AND deleted_at IS NULL AND status<>'DRAFT'));

ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY submissions_read ON applications FOR SELECT USING(freelancer_id=wb_actor() OR wb_owner(project_id));
CREATE POLICY submissions_add ON applications FOR INSERT WITH CHECK(freelancer_id=wb_actor() AND
 EXISTS(SELECT FROM profiles WHERE user_id=wb_actor() AND role='FREELANCER'));
CREATE POLICY submissions_change ON applications FOR UPDATE USING(wb_owner(project_id)
 OR (freelancer_id=wb_actor() AND status='ACCEPTED' AND wb_selected(project_id))) WITH CHECK(
 wb_owner(project_id) OR (freelancer_id=wb_actor() AND status='REJECTED'));

ALTER TABLE contracts ENABLE ROW LEVEL SECURITY;
CREATE POLICY contract_read ON contracts FOR SELECT USING(wb_actor() IN(client_id,freelancer_id)
 OR wb_has_permission('SETTLEMENTS') OR wb_has_permission('REFUNDS'));
CREATE POLICY contract_create ON contracts FOR INSERT WITH CHECK(client_id=wb_actor() AND wb_owner(project_id)
 AND EXISTS(SELECT FROM applications a WHERE a.id=application_id AND a.project_id=contracts.project_id AND a.freelancer_id=contracts.freelancer_id AND a.status='ACCEPTED'));
CREATE POLICY contract_change ON contracts FOR UPDATE USING(wb_actor() IN(client_id,freelancer_id))
 WITH CHECK(wb_actor() IN(client_id,freelancer_id));
ALTER TABLE offers ENABLE ROW LEVEL SECURITY;
CREATE POLICY offer_read ON offers FOR SELECT USING(wb_participant(contract_id));
CREATE POLICY offer_add ON offers FOR INSERT WITH CHECK(author_id=wb_actor() AND wb_participant(contract_id));
CREATE POLICY offer_response ON offers FOR UPDATE USING(wb_participant(contract_id) AND author_id<>wb_actor());
ALTER TABLE signatures ENABLE ROW LEVEL SECURITY;
CREATE POLICY signature_read ON signatures FOR SELECT USING(wb_participant(contract_id));
CREATE POLICY signature_add ON signatures FOR INSERT WITH CHECK(signer_id=wb_actor() AND wb_participant(contract_id));
ALTER TABLE deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY delivery_read ON deliveries FOR SELECT USING(wb_participant(contract_id));
CREATE POLICY delivery_add ON deliveries FOR INSERT WITH CHECK(author_id=wb_actor() AND
 EXISTS(SELECT FROM contracts WHERE id=contract_id AND freelancer_id=wb_actor()));
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_read ON payments FOR SELECT USING(wb_participant(contract_id)
 OR wb_has_permission('SETTLEMENTS') OR wb_has_permission('REFUNDS'));
CREATE POLICY payment_add ON payments FOR INSERT WITH CHECK(EXISTS(SELECT FROM contracts WHERE id=contract_id AND client_id=wb_actor() AND amount=payments.amount));
CREATE POLICY payment_change ON payments FOR UPDATE USING(EXISTS(SELECT FROM contracts WHERE id=contract_id AND client_id=wb_actor()));
ALTER TABLE settlements ENABLE ROW LEVEL SECURITY;
CREATE POLICY settlement_read ON settlements FOR SELECT USING(wb_participant(contract_id)
 OR wb_has_permission('SETTLEMENTS') OR wb_has_permission('REFUNDS'));
CREATE POLICY settlement_add ON settlements FOR INSERT WITH CHECK(EXISTS(
 SELECT FROM contracts c JOIN payments p ON c.id=p.contract_id
 WHERE c.id=settlements.contract_id AND p.id=settlements.payment_id AND c.client_id=wb_actor()
 AND c.status='COMPLETED' AND p.status='RELEASED' AND p.amount=settlements.amount AND c.fee_rate=settlements.fee_rate));
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY reviews_read ON reviews FOR SELECT USING(true);
CREATE POLICY review_add ON reviews FOR INSERT WITH CHECK(author_id=wb_actor() AND EXISTS(
 SELECT FROM contracts c WHERE c.id=contract_id AND status='COMPLETED' AND
 ((c.client_id=author_id AND c.freelancer_id=target_id) OR (c.freelancer_id=author_id AND c.client_id=target_id))));
