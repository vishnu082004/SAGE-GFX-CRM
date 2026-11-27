-- Preserve manually entered Google Sheet client names even when they do not
-- reference a CRM client. Existing content rows remain NULL until next sync.
ALTER TABLE `content`
  ADD COLUMN `client_name` VARCHAR(150) NULL;
