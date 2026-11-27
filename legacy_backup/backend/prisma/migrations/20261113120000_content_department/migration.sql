ALTER TABLE `content` ADD COLUMN `department` VARCHAR(50) NULL;

CREATE INDEX `idx_content_department` ON `content`(`department`);
