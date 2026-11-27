-- Activity logs are an audit trail: rows may be added, never changed or removed.
--
-- Enforced in the database, not just by the absence of an API endpoint, so no
-- application bug, script, or ad-hoc query can quietly rewrite history.
--
-- Two narrow exceptions:
--   * user_id may be set to NULL (the ON DELETE SET NULL behaviour when an
--     employee record is removed) — every other column must stay identical.
--     Cascaded FK actions do not fire triggers in MySQL; this also covers an
--     explicit application update doing the same thing.
--   * A deliberate purge (test cleanup, or a retention job run by a DBA) must
--     first run `SET @sage_allow_activity_purge = 1` on its own connection.

CREATE TRIGGER `trg_activity_logs_no_delete`
BEFORE DELETE ON `activity_logs`
FOR EACH ROW
BEGIN
  IF COALESCE(@sage_allow_activity_purge, 0) <> 1 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'activity_logs is append-only: audit records cannot be deleted';
  END IF;
END;

CREATE TRIGGER `trg_activity_logs_no_update`
BEFORE UPDATE ON `activity_logs`
FOR EACH ROW
BEGIN
  IF NOT (
        NEW.`id` = OLD.`id`
    AND NEW.`action` <=> OLD.`action`
    AND NEW.`entity_type` <=> OLD.`entity_type`
    AND NEW.`entity_id` <=> OLD.`entity_id`
    AND NEW.`description` <=> OLD.`description`
    AND NEW.`ip_address` <=> OLD.`ip_address`
    AND NEW.`created_at` <=> OLD.`created_at`
    AND (NEW.`user_id` <=> OLD.`user_id` OR NEW.`user_id` IS NULL)
  ) THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'activity_logs is append-only: audit records cannot be modified';
  END IF;
END;
