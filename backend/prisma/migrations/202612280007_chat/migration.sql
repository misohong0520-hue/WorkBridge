CREATE TABLE chat_messages (
  id text PRIMARY KEY,
  contract_id text NOT NULL REFERENCES contracts(id) ON DELETE CASCADE ON UPDATE CASCADE,
  sender_id text NOT NULL,
  request_id text NOT NULL,
  sequence integer NOT NULL CHECK (sequence > 0),
  text text NOT NULL CHECK (char_length(text) <= 2000),
  offer_id text REFERENCES offers(id) ON DELETE SET NULL ON UPDATE CASCADE,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX chat_messages_contract_id_sequence_key ON chat_messages(contract_id,sequence);
CREATE UNIQUE INDEX chat_messages_contract_id_sender_id_request_id_key ON chat_messages(contract_id,sender_id,request_id);
CREATE UNIQUE INDEX chat_messages_offer_id_key ON chat_messages(offer_id);

CREATE TABLE chat_attachments (
  id text PRIMARY KEY,
  message_id text NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE ON UPDATE CASCADE,
  object_key text NOT NULL,
  content_type text NOT NULL CHECK(content_type IN ('application/pdf','image/jpeg','image/webp','image/png')),
  size integer NOT NULL CHECK (size BETWEEN 1 AND 5242880)
);
CREATE UNIQUE INDEX chat_attachments_message_id_key ON chat_attachments(message_id);
CREATE UNIQUE INDEX chat_attachments_object_key_key ON chat_attachments(object_key);

CREATE TABLE chat_reads (
  contract_id text NOT NULL REFERENCES contracts(id) ON DELETE CASCADE ON UPDATE CASCADE,
  user_id text NOT NULL,
  sequence integer NOT NULL CHECK (sequence > 0),
  PRIMARY KEY (contract_id, user_id)
);

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_reads ENABLE ROW LEVEL SECURITY;

CREATE POLICY chat_message_participant ON chat_messages FOR SELECT USING (
  EXISTS(SELECT 1 FROM contracts c WHERE c.id = chat_messages.contract_id
     AND current_setting('app.user_id',true) IN (c.client_id,c.freelancer_id))
);
CREATE POLICY chat_message_sender ON chat_messages FOR INSERT WITH CHECK (
  sender_id = current_setting('app.user_id',true)
  AND EXISTS(SELECT 1 FROM contracts c WHERE c.id = chat_messages.contract_id
    AND sender_id IN (c.client_id,c.freelancer_id)
    AND c.status::text NOT IN ('COMPLETED','CANCELLED','ENDED','REFUNDED'))
  AND (offer_id IS NULL OR EXISTS(SELECT 1 FROM offers o WHERE o.id = chat_messages.offer_id
    AND o.contract_id = chat_messages.contract_id AND o.author_id = chat_messages.sender_id))
);
CREATE POLICY chat_attachment_participant ON chat_attachments FOR SELECT USING (
  EXISTS(SELECT 1 FROM chat_messages m WHERE m.id = chat_attachments.message_id)
);
CREATE POLICY chat_attachment_sender ON chat_attachments FOR INSERT WITH CHECK (
  EXISTS(SELECT 1 FROM chat_messages m WHERE m.id = chat_attachments.message_id
    AND m.sender_id = current_setting('app.user_id',true))
);
CREATE POLICY chat_read_participant ON chat_reads FOR SELECT USING (
  EXISTS(SELECT 1 FROM contracts c WHERE c.id = chat_reads.contract_id
    AND current_setting('app.user_id',true) IN (c.client_id,c.freelancer_id))
);
CREATE POLICY chat_read_insert ON chat_reads FOR INSERT WITH CHECK (
  user_id = current_setting('app.user_id',true)
  AND EXISTS(SELECT 1 FROM chat_messages m WHERE m.contract_id=chat_reads.contract_id AND m.sequence=chat_reads.sequence)
);
CREATE POLICY chat_read_update ON chat_reads FOR UPDATE USING (
  user_id = current_setting('app.user_id',true)
) WITH CHECK (
  user_id = current_setting('app.user_id',true)
  AND EXISTS(SELECT 1 FROM chat_messages m WHERE m.contract_id=chat_reads.contract_id AND m.sequence=chat_reads.sequence)
);
GRANT SELECT, INSERT ON chat_messages, chat_attachments, chat_reads TO workbridge_app;
GRANT UPDATE(sequence) ON chat_reads TO workbridge_app;
