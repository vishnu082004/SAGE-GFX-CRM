CREATE TABLE `account_credential_tokens` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `user_id` INTEGER NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `purpose` ENUM('invitation', 'password_reset') NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `consumed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `account_credential_tokens_token_hash_key` (`token_hash`),
  INDEX `idx_credential_tokens_user_purpose_expiry` (`user_id`, `purpose`, `expires_at`),
  PRIMARY KEY (`id`),
  CONSTRAINT `account_credential_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `roles` (`name`, `description`, `created_at`, `updated_at`)
VALUES ('department_manager', 'Department-scoped team and content management', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE `description` = VALUES(`description`), `updated_at` = CURRENT_TIMESTAMP(3);

INSERT INTO `departments` (`name`, `description`, `created_at`, `updated_at`) VALUES
  ('Design', 'Visual design and creative production', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('Development', 'Software and web development', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('Marketing', 'Marketing operations and campaigns', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE `description` = VALUES(`description`), `updated_at` = CURRENT_TIMESTAMP(3);
