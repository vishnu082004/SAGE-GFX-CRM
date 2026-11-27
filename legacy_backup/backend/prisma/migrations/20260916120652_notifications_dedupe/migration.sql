-- AlterTable
ALTER TABLE `notifications` ADD COLUMN `dedupe_key` VARCHAR(120) NULL,
    MODIFY `type` ENUM('new_task', 'task_assigned', 'reassignment', 'deadline_approaching', 'overdue', 'approval_update', 'revision_request', 'production_task', 'task_completed') NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX `notifications_dedupe_key_key` ON `notifications`(`dedupe_key`);

-- CreateIndex
CREATE INDEX `idx_notif_user_created` ON `notifications`(`user_id`, `created_at`);

