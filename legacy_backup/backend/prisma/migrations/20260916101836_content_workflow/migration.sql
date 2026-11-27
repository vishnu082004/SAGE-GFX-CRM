/*
  Warnings:

  - You are about to alter the column `status` on the `content` table. The data in that column could be lost. The data in that column will be cast from `Enum(EnumId(7))` to `Enum(EnumId(7))`.
  - You are about to alter the column `approval_status` on the `content` table. The data in that column could be lost. The data in that column will be cast from `Enum(EnumId(8))` to `Enum(EnumId(8))`.

*/
-- AlterTable
ALTER TABLE `content` ADD COLUMN `post_link` VARCHAR(500) NULL,
    MODIFY `status` ENUM('planning', 'plan_review', 'plan_changes_requested', 'plan_approved', 'in_production', 'smm_review', 'final_review', 'revision_requested', 'approved', 'published', 'cancelled') NOT NULL DEFAULT 'planning',
    MODIFY `approval_status` ENUM('not_sent', 'pending', 'approved', 'changes_requested') NOT NULL DEFAULT 'not_sent';

-- AlterTable
ALTER TABLE `revisions` ADD COLUMN `kind` ENUM('plan', 'final') NOT NULL DEFAULT 'final';
