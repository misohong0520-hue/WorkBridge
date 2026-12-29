CREATE UNIQUE INDEX one_selected ON applications (project_id) WHERE status='ACCEPTED';
CREATE UNIQUE INDEX payments_one_active ON payments (contract_id)
WHERE status IN ('READY','CONFIRMING','UNKNOWN','HELD','RELEASED');
ALTER TABLE projects ADD CHECK (budget BETWEEN 0 AND 1000000000 AND duration BETWEEN 1 AND 3650);
ALTER TABLE applications ADD CHECK (amount BETWEEN 1 AND 1000000000 AND duration BETWEEN 1 AND 3650);
ALTER TABLE reviews ADD CHECK (rating BETWEEN 1 AND 5 AND author_id <> target_id);
ALTER TABLE offers ADD CHECK (amount > 0 AND duration > 0);
ALTER TABLE payments ADD CHECK (amount > 0);
ALTER TABLE settlements ADD CHECK (amount > 0);
ALTER TABLE contracts ADD CHECK (client_id <> freelancer_id);

ALTER TABLE bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_bookmarks ON bookmarks USING (user_id = current_setting('app.user_id',true))
 WITH CHECK (user_id = current_setting('app.user_id',true));
CREATE POLICY read_notifications ON notifications FOR SELECT USING (recipient_id = current_setting('app.user_id',true));
CREATE POLICY update_notifications ON notifications FOR UPDATE USING (recipient_id = current_setting('app.user_id',true))
 WITH CHECK (recipient_id = current_setting('app.user_id',true));
CREATE POLICY insert_notifications ON notifications FOR INSERT WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO workbridge_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON users,accounts,sessions,verifications,profiles,portfolio_items,projects,applications,bookmarks,contracts,offers,signatures,payments,settlements,reviews,deliveries,estimates TO workbridge_app;
GRANT SELECT,INSERT,UPDATE(read_at) ON notifications TO workbridge_app;
