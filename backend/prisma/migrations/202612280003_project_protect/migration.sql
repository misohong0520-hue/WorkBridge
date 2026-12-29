-- 기존 공고를 그대로 유지한다. 삭제 시 원본과 북마크·견적 이력을 보존한다.
ALTER TABLE projects ADD COLUMN deleted_at TIMESTAMPTZ(3);
