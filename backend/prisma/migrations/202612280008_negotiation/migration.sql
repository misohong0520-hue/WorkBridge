ALTER TYPE "ProjectStatus" ADD VALUE 'CANCELLED';
ALTER TYPE "ContractStatus" ADD VALUE 'ENDED';
ALTER TYPE "ContractStatus" ADD VALUE 'CANCELLED';
ALTER TABLE projects ADD COLUMN cancelled_at timestamptz(3), ADD COLUMN cancellation_reason text;
ALTER TABLE offers ADD COLUMN rejected_at timestamptz(3), ADD CONSTRAINT offer_single_response CHECK (accepted_at IS NULL OR rejected_at IS NULL);
ALTER TABLE contracts ADD COLUMN ended_at timestamptz(3), ADD COLUMN end_reason text;
ALTER TABLE contracts ADD CONSTRAINT contract_end_state CHECK (
 (status::text IN ('ENDED','CANCELLED')) = (ended_at IS NOT NULL)
 AND (ended_at IS NULL) = (end_reason IS NULL)
);
-- 기존 협상과 서명은 보존하되 종료된 협상만 유일성 검사에서 제외한다.
CREATE UNIQUE INDEX contracts_one_current ON contracts(project_id) WHERE ended_at IS NULL;
DROP INDEX contracts_project_id_key;
