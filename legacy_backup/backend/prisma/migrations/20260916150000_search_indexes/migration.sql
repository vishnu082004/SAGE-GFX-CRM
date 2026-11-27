-- DropIndex
DROP INDEX `idx_comm_date` ON `communications`;

-- CreateIndex
CREATE INDEX `idx_comm_client_date` ON `communications`(`client_id`, `comm_date`);

-- CreateIndex
CREATE INDEX `idx_comm_date_time` ON `communications`(`comm_date`, `comm_time`, `id`);

-- CreateIndex
CREATE INDEX `idx_projects_created_at` ON `projects`(`created_at`);

-- CreateIndex
CREATE INDEX `idx_projects_updated_at` ON `projects`(`updated_at`);

-- CreateIndex
CREATE INDEX `idx_tasks_updated_at` ON `tasks`(`updated_at`);

-- CreateIndex
CREATE INDEX `idx_users_name` ON `users`(`name`);


-- DropIndex (after idx_comm_client_date exists, which now backs the client FK)
DROP INDEX `idx_comm_client` ON `communications`;
