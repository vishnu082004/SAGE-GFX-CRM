-- Consolidate legacy department names while preserving all employee, service,
-- project, and task rows. Unknown populated departments abort for manual review.
INSERT INTO `departments` (`name`, `description`, `created_at`, `updated_at`)
SELECT 'SMM', 'Social media management', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
WHERE NOT EXISTS (SELECT 1 FROM `departments` WHERE `name` = 'SMM');
INSERT INTO `departments` (`name`, `description`, `created_at`, `updated_at`)
SELECT 'SEO', 'Search engine optimisation', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
WHERE NOT EXISTS (SELECT 1 FROM `departments` WHERE `name` = 'SEO');
INSERT INTO `departments` (`name`, `description`, `created_at`, `updated_at`)
SELECT 'Web Development', 'Websites, web apps, maintenance', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
WHERE NOT EXISTS (SELECT 1 FROM `departments` WHERE `name` = 'Web Development');
INSERT INTO `departments` (`name`, `description`, `created_at`, `updated_at`)
SELECT 'Designing', 'Visual design and creative production', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
WHERE NOT EXISTS (SELECT 1 FROM `departments` WHERE `name` = 'Designing');
INSERT INTO `departments` (`name`, `description`, `created_at`, `updated_at`)
SELECT 'Cinematographer', 'Video production and cinematography', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
WHERE NOT EXISTS (SELECT 1 FROM `departments` WHERE `name` = 'Cinematographer');

-- Explicitly map known historical names. Keep department IDs on all related
-- records by moving their foreign keys before removing duplicate department rows.
UPDATE `users` u JOIN `departments` old ON old.id = u.department_id
JOIN `departments` target ON target.name = CASE LOWER(TRIM(old.name))
  WHEN 'marketing' THEN 'SMM' WHEN 'meta ads' THEN 'SMM'
  WHEN 'google ads' THEN 'SEO' WHEN 'development' THEN 'Web Development'
  WHEN 'design' THEN 'Designing' WHEN 'graphic design' THEN 'Designing'
  WHEN 'video / reel editing' THEN 'Cinematographer' WHEN 'video editing' THEN 'Cinematographer'
  WHEN 'video and reel editing' THEN 'Cinematographer' WHEN 'video & reel editing' THEN 'Cinematographer'
  ELSE old.name END
SET u.department_id = target.id
WHERE LOWER(TRIM(old.name)) NOT IN ('smm','seo','web development','designing','cinematographer');

UPDATE `services` s JOIN `departments` old ON old.id = s.department_id
JOIN `departments` target ON target.name = CASE LOWER(TRIM(old.name))
  WHEN 'marketing' THEN 'SMM' WHEN 'meta ads' THEN 'SMM'
  WHEN 'google ads' THEN 'SEO' WHEN 'development' THEN 'Web Development'
  WHEN 'design' THEN 'Designing' WHEN 'graphic design' THEN 'Designing'
  WHEN 'video / reel editing' THEN 'Cinematographer' WHEN 'video editing' THEN 'Cinematographer'
  WHEN 'video and reel editing' THEN 'Cinematographer' WHEN 'video & reel editing' THEN 'Cinematographer'
  ELSE old.name END
SET s.department_id = target.id
WHERE LOWER(TRIM(old.name)) NOT IN ('smm','seo','web development','designing','cinematographer');

UPDATE `projects` p JOIN `departments` old ON old.id = p.department_id
JOIN `departments` target ON target.name = CASE LOWER(TRIM(old.name))
  WHEN 'marketing' THEN 'SMM' WHEN 'meta ads' THEN 'SMM'
  WHEN 'google ads' THEN 'SEO' WHEN 'development' THEN 'Web Development'
  WHEN 'design' THEN 'Designing' WHEN 'graphic design' THEN 'Designing'
  WHEN 'video / reel editing' THEN 'Cinematographer' WHEN 'video editing' THEN 'Cinematographer'
  WHEN 'video and reel editing' THEN 'Cinematographer' WHEN 'video & reel editing' THEN 'Cinematographer'
  ELSE old.name END
SET p.department_id = target.id
WHERE LOWER(TRIM(old.name)) NOT IN ('smm','seo','web development','designing','cinematographer');

UPDATE `tasks` t JOIN `departments` old ON old.id = t.department_id
JOIN `departments` target ON target.name = CASE LOWER(TRIM(old.name))
  WHEN 'marketing' THEN 'SMM' WHEN 'meta ads' THEN 'SMM'
  WHEN 'google ads' THEN 'SEO' WHEN 'development' THEN 'Web Development'
  WHEN 'design' THEN 'Designing' WHEN 'graphic design' THEN 'Designing'
  WHEN 'video / reel editing' THEN 'Cinematographer' WHEN 'video editing' THEN 'Cinematographer'
  WHEN 'video and reel editing' THEN 'Cinematographer' WHEN 'video & reel editing' THEN 'Cinematographer'
  ELSE old.name END
SET t.department_id = target.id
WHERE LOWER(TRIM(old.name)) NOT IN ('smm','seo','web development','designing','cinematographer');

-- Content mirrors a department name rather than holding a department FK.
UPDATE `content` SET `department` = CASE LOWER(TRIM(`department`))
  WHEN 'smm' THEN 'SMM' WHEN 'marketing' THEN 'SMM' WHEN 'meta ads' THEN 'SMM'
  WHEN 'seo' THEN 'SEO' WHEN 'google ads' THEN 'SEO'
  WHEN 'web development' THEN 'Web Development' WHEN 'development' THEN 'Web Development'
  WHEN 'designing' THEN 'Designing' WHEN 'design' THEN 'Designing' WHEN 'graphic design' THEN 'Designing'
  WHEN 'cinematographer' THEN 'Cinematographer' WHEN 'video / reel editing' THEN 'Cinematographer'
  WHEN 'video editing' THEN 'Cinematographer' WHEN 'video and reel editing' THEN 'Cinematographer'
  WHEN 'video & reel editing' THEN 'Cinematographer'
  ELSE `department` END
WHERE `department` IS NOT NULL;

-- Department names without a known mapping must not silently orphan records.
CREATE TEMPORARY TABLE `department_migration_guard` (`must_be_one` INT NOT NULL CHECK (`must_be_one` = 1));
INSERT INTO `department_migration_guard` (`must_be_one`)
SELECT 0 FROM `departments` d
WHERE LOWER(TRIM(d.name)) NOT IN ('smm','seo','web development','designing','cinematographer',
  'marketing','meta ads','google ads','development','design','graphic design',
  'video / reel editing','video editing','video and reel editing','video & reel editing')
  AND (EXISTS (SELECT 1 FROM `users` u WHERE u.department_id = d.id)
    OR EXISTS (SELECT 1 FROM `services` s WHERE s.department_id = d.id)
    OR EXISTS (SELECT 1 FROM `projects` p WHERE p.department_id = d.id)
    OR EXISTS (SELECT 1 FROM `tasks` t WHERE t.department_id = d.id))
LIMIT 1;

DELETE FROM `departments`
WHERE name NOT IN ('SMM','SEO','Web Development','Designing','Cinematographer');
