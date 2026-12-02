CREATE TRIGGER IF NOT EXISTS p6_evidence_no_update BEFORE UPDATE ON p6_meta
WHEN OLD.key LIKE 'verified-report:%' OR OLD.key LIKE 'approval-protocol:%'
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_EVIDENCE'); END;
CREATE TRIGGER IF NOT EXISTS p6_evidence_no_delete BEFORE DELETE ON p6_meta
WHEN OLD.key LIKE 'verified-report:%' OR OLD.key LIKE 'approval-protocol:%'
BEGIN SELECT RAISE(ABORT,'IMMUTABLE_EVIDENCE'); END;
