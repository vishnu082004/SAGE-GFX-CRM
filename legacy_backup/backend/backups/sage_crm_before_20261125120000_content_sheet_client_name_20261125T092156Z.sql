-- MySQL dump 10.13  Distrib 8.0.46, for Win64 (x86_64)
--
-- Host: localhost    Database: sage_crm
-- ------------------------------------------------------
-- Server version	8.0.46

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Current Database: `sage_crm`
--

CREATE DATABASE /*!32312 IF NOT EXISTS*/ `sage_crm` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;

USE `sage_crm`;

--
-- Table structure for table `_prisma_migrations`
--

DROP TABLE IF EXISTS `_prisma_migrations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `_prisma_migrations` (
  `id` varchar(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `checksum` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `finished_at` datetime(3) DEFAULT NULL,
  `migration_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `logs` text COLLATE utf8mb4_unicode_ci,
  `rolled_back_at` datetime(3) DEFAULT NULL,
  `started_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `applied_steps_count` int unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `_prisma_migrations`
--

LOCK TABLES `_prisma_migrations` WRITE;
/*!40000 ALTER TABLE `_prisma_migrations` DISABLE KEYS */;
INSERT INTO `_prisma_migrations` VALUES ('50e9436d-27e1-4384-a584-08db68973300','ca88593e11971825582572977b41a4394f8f047a1fde2e6218c996fa4291ce10','2026-11-10 07:13:34.631','20260916120652_notifications_dedupe',NULL,NULL,'2026-11-10 07:13:34.528',1),('52c59d55-12d1-4943-b0f9-eab2dba026c7','27e3af34dbc37ab11de70b64e635d326f81e61124ec9cf2bd814c3dd30f7b13d','2026-11-23 06:50:07.111','20261123120000_canonical_departments',NULL,NULL,'2026-11-23 06:50:07.021',1),('9315c3d2-cde6-48fc-a889-e9ea267137ee','ec8b163d8070f58f828197b37122b0c65ec6cc1d78590bcc4558e67145cc77ee','2026-11-20 09:16:54.423','20261120120000_employee_invitation_tokens',NULL,NULL,'2026-11-20 09:16:53.974',1),('97e751a2-0369-4982-a5f4-88afa83d53a1','2b144045d8b589483c8e77bf55e31018718951f9851be11e0be1077d5096bd7c','2026-11-14 04:17:10.283','20261113120000_content_department',NULL,NULL,'2026-11-14 04:17:09.590',1),('ee77c2f0-403e-4305-9982-63f084f98584','b7ee0da54290f9b59279eb7ab7136dde9a4077615b3c764edb63c988b22ea051','2026-11-10 07:13:34.526','20260916101836_content_workflow',NULL,NULL,'2026-11-10 07:13:34.410',1),('f0bc82de-fc3a-4d52-a8d1-3016a091c6e5','6f06d0cf8ddde4bab388133e76af5e584b0a83f8200c2fd13f63b0b4241584f3','2026-11-10 07:13:34.839','20260916150000_search_indexes',NULL,NULL,'2026-11-10 07:13:34.653',1),('f9790594-a1d4-4af9-adf8-302f059545ea','dfd52ef5726b3c0eeda43f373e9f92687ac054ece7a384e4b3f6530dd8d862cf','2026-11-10 07:13:34.407','20260915121818_phase2_initial_schema',NULL,NULL,'2026-11-10 07:13:31.917',1),('fc9b41ad-c3c3-4b88-ae0c-1efc57bcfb73','34c55760708fdd44ee0beb58f347515503efaff409abe97dbb925ffe9c494ba9','2026-11-10 07:13:34.650','20260916122451_activity_logs_append_only',NULL,NULL,'2026-11-10 07:13:34.634',1);
/*!40000 ALTER TABLE `_prisma_migrations` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `account_credential_tokens`
--

DROP TABLE IF EXISTS `account_credential_tokens`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `account_credential_tokens` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `token_hash` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `purpose` enum('invitation','password_reset') COLLATE utf8mb4_unicode_ci NOT NULL,
  `expires_at` datetime(3) NOT NULL,
  `consumed_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `account_credential_tokens_token_hash_key` (`token_hash`),
  KEY `idx_credential_tokens_user_purpose_expiry` (`user_id`,`purpose`,`expires_at`),
  CONSTRAINT `account_credential_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `account_credential_tokens`
--

LOCK TABLES `account_credential_tokens` WRITE;
/*!40000 ALTER TABLE `account_credential_tokens` DISABLE KEYS */;
/*!40000 ALTER TABLE `account_credential_tokens` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `activity_logs`
--

DROP TABLE IF EXISTS `activity_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `activity_logs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int DEFAULT NULL,
  `action` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `entity_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `entity_id` int DEFAULT NULL,
  `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ip_address` varchar(45) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_activity_entity` (`entity_type`,`entity_id`),
  KEY `idx_activity_user` (`user_id`),
  KEY `idx_activity_action` (`action`),
  KEY `idx_activity_created_at` (`created_at`),
  CONSTRAINT `activity_logs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=2427 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `activity_logs`
--

LOCK TABLES `activity_logs` WRITE;
/*!40000 ALTER TABLE `activity_logs` DISABLE KEYS */;
INSERT INTO `activity_logs` VALUES (1,1,'ATTENDANCE_LOGIN','attendance',1,'System Administrator logged in (work date 2026-11-10)','::1','2026-11-10 07:55:35.224'),(2,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',1,'Missed logout: System Administrator\'s session was auto-closed after 57 min (last activity)',NULL,'2026-11-11 04:54:01.891'),(3,1,'ATTENDANCE_LOGIN','attendance',2,'System Administrator logged in (work date 2026-11-11)','::1','2026-11-11 04:56:04.189'),(4,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',2,'Missed logout: System Administrator\'s session was auto-closed after 167 min (last activity)',NULL,'2026-11-11 14:46:01.040'),(5,1,'ATTENDANCE_LOGIN','attendance',3,'System Administrator logged in (work date 2026-11-12)','::1','2026-11-12 04:14:38.261'),(6,1,'ATTENDANCE_LOGOUT','attendance',3,'System Administrator logged out after 80 min','::1','2026-11-12 05:35:08.588'),(7,1,'ATTENDANCE_LOGIN','attendance',4,'System Administrator logged in (work date 2026-11-12)','::1','2026-11-12 05:35:26.596'),(8,1,'ATTENDANCE_LOGOUT','attendance',4,'System Administrator logged out after 36 min','::1','2026-11-12 06:11:33.833'),(9,1,'ATTENDANCE_LOGIN','attendance',5,'System Administrator logged in (work date 2026-11-12)','::1','2026-11-12 06:12:58.268'),(10,1,'ATTENDANCE_LOGOUT','attendance',5,'System Administrator logged out after 1 min','::1','2026-11-12 06:14:49.160'),(11,1,'ATTENDANCE_LOGIN','attendance',6,'System Administrator logged in (work date 2026-11-12)','::1','2026-11-12 06:15:31.064'),(12,1,'ATTENDANCE_LOGOUT','attendance',6,'System Administrator logged out after 7 min','::1','2026-11-12 06:22:45.010'),(13,1,'ATTENDANCE_LOGIN','attendance',7,'System Administrator logged in (work date 2026-11-12)','::1','2026-11-12 06:22:53.203'),(14,1,'ATTENDANCE_LOGIN','attendance',8,'System Administrator logged in (work date 2026-11-12)','::1','2026-11-12 09:50:02.086'),(15,1,'ATTENDANCE_LOGIN','attendance',9,'System Administrator logged in (work date 2026-11-12)','::1','2026-11-12 10:41:36.215'),(16,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',7,'Missed logout: System Administrator\'s session was auto-closed after 205 min (last activity)',NULL,'2026-11-13 04:24:15.642'),(17,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',8,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-13 04:24:15.668'),(18,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',9,'Missed logout: System Administrator\'s session was auto-closed after 132 min (last activity)',NULL,'2026-11-13 04:24:15.684'),(19,1,'ATTENDANCE_LOGIN','attendance',10,'System Administrator logged in (work date 2026-11-13)','::1','2026-11-13 04:25:38.068'),(20,1,'ATTENDANCE_LOGIN','attendance',11,'System Administrator logged in (work date 2026-11-13)','::1','2026-11-13 06:49:29.173'),(29,1,'ATTENDANCE_LOGIN','attendance',16,'System Administrator logged in (work date 2026-11-13)','::1','2026-11-13 06:49:39.104'),(58,1,'ATTENDANCE_LOGIN','attendance',21,'System Administrator logged in (work date 2026-11-13)','::1','2026-11-13 06:49:55.899'),(119,1,'ATTENDANCE_LOGIN','attendance',24,'System Administrator logged in (work date 2026-11-13)','::1','2026-11-13 06:50:05.894'),(124,1,'ATTENDANCE_LOGIN','attendance',28,'System Administrator logged in (work date 2026-11-13)','::1','2026-11-13 06:50:13.343'),(137,1,'ATTENDANCE_LOGIN','attendance',43,'System Administrator logged in (work date 2026-11-13)','127.0.0.1','2026-11-13 06:50:31.066'),(141,1,'ATTENDANCE_LOGIN','attendance',47,'System Administrator logged in (work date 2026-11-13)','127.0.0.1','2026-11-13 06:53:35.617'),(160,1,'ATTENDANCE_LOGIN','attendance',51,'System Administrator logged in (work date 2026-11-13)','127.0.0.1','2026-11-13 06:53:46.355'),(206,1,'ATTENDANCE_LOGIN','attendance',52,'System Administrator logged in (work date 2026-11-13)','127.0.0.1','2026-11-13 06:54:40.648'),(225,1,'ATTENDANCE_LOGIN','attendance',56,'System Administrator logged in (work date 2026-11-13)','127.0.0.1','2026-11-13 06:54:51.687'),(271,1,'ATTENDANCE_LOGIN','attendance',57,'System Administrator logged in (work date 2026-11-13)','::1','2026-11-13 06:56:43.796'),(280,1,'ATTENDANCE_LOGIN','attendance',62,'System Administrator logged in (work date 2026-11-13)','127.0.0.1','2026-11-13 07:55:21.297'),(299,1,'ATTENDANCE_LOGIN','attendance',66,'System Administrator logged in (work date 2026-11-13)','127.0.0.1','2026-11-13 07:55:28.882'),(345,1,'ATTENDANCE_LOGIN','attendance',67,'System Administrator logged in (work date 2026-11-13)','127.0.0.1','2026-11-13 07:56:44.496'),(364,1,'ATTENDANCE_LOGIN','attendance',71,'System Administrator logged in (work date 2026-11-13)','127.0.0.1','2026-11-13 07:56:55.459'),(410,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',10,'Missed logout: System Administrator\'s session was auto-closed after 369 min (last activity)',NULL,'2026-11-14 04:16:32.182'),(411,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',11,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.199'),(412,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',16,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.205'),(413,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',21,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.212'),(414,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',24,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.217'),(415,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',28,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.222'),(416,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',43,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.227'),(417,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',47,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.233'),(418,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',51,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.238'),(419,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',52,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.243'),(420,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',56,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.248'),(421,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',57,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.264'),(422,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',62,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.274'),(423,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',66,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.286'),(424,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',67,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.301'),(425,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',71,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-14 04:16:32.310'),(426,1,'ATTENDANCE_LOGIN','attendance',72,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 04:16:34.183'),(430,1,'ATTENDANCE_LOGIN','attendance',76,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 04:17:29.553'),(449,1,'ATTENDANCE_LOGIN','attendance',80,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 04:17:36.857'),(497,1,'ATTENDANCE_LOGIN','attendance',81,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 04:20:11.905'),(498,1,'ATTENDANCE_LOGIN','attendance',82,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 04:20:36.260'),(517,1,'ATTENDANCE_LOGIN','attendance',86,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 04:20:43.012'),(587,1,'ATTENDANCE_LOGIN','attendance',91,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 04:25:35.821'),(606,1,'ATTENDANCE_LOGIN','attendance',95,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 04:25:42.868'),(655,1,'ATTENDANCE_LOGIN','attendance',96,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 04:29:34.369'),(674,1,'ATTENDANCE_LOGIN','attendance',100,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 04:29:41.362'),(725,1,'ATTENDANCE_LOGIN','attendance',101,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:04:29.476'),(744,1,'ATTENDANCE_LOGIN','attendance',105,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:04:36.657'),(795,1,'ATTENDANCE_LOGIN','attendance',106,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:19:41.272'),(815,1,'ATTENDANCE_LOGIN','attendance',111,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:19:48.494'),(866,1,'ATTENDANCE_LOGIN','attendance',112,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 05:20:42.721'),(875,1,'ATTENDANCE_LOGIN','attendance',117,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 05:20:47.272'),(904,1,'ATTENDANCE_LOGIN','attendance',122,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 05:20:55.088'),(965,1,'ATTENDANCE_LOGIN','attendance',125,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 05:21:01.091'),(970,1,'ATTENDANCE_LOGIN','attendance',129,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 05:21:04.235'),(983,1,'ATTENDANCE_LOGIN','attendance',144,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:21:12.688'),(1003,1,'ATTENDANCE_LOGIN','attendance',149,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:21:21.660'),(1054,1,'ATTENDANCE_LOGIN','attendance',150,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 05:22:31.659'),(1055,1,'ATTENDANCE_LOGIN','attendance',151,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:52:13.865'),(1056,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 05:52:14.332'),(1058,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 05:52:14.923'),(1059,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 05:52:15.374'),(1060,1,'ATTENDANCE_LOGIN','attendance',153,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:52:16.924'),(1061,1,'ATTENDANCE_LOGIN','attendance',154,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:53:20.104'),(1062,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 05:53:20.555'),(1064,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 05:53:21.140'),(1065,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 05:53:21.580'),(1066,1,'ATTENDANCE_LOGIN','attendance',156,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:53:23.135'),(1067,1,'ATTENDANCE_LOGIN','attendance',157,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:55:00.696'),(1068,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 05:55:01.213'),(1070,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 05:55:01.779'),(1071,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 05:55:02.301'),(1072,1,'ATTENDANCE_LOGIN','attendance',159,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:55:04.111'),(1073,1,'ATTENDANCE_LOGIN','attendance',160,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:55:40.405'),(1074,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 05:55:40.946'),(1076,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 05:55:41.561'),(1077,1,'ATTENDANCE_LOGIN','attendance',162,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:55:47.289'),(1078,1,'ATTENDANCE_LOGIN','attendance',163,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:58:00.490'),(1079,1,'ATTENDANCE_LOGIN','attendance',164,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:59:26.908'),(1099,1,'ATTENDANCE_LOGIN','attendance',169,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 05:59:36.228'),(1150,1,'ATTENDANCE_LOGIN','attendance',170,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 06:01:13.122'),(1151,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 06:01:13.575'),(1153,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 06:01:14.208'),(1154,1,'ATTENDANCE_LOGIN','attendance',172,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 06:01:20.005'),(1155,1,'ATTENDANCE_LOGIN','attendance',173,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 06:02:38.901'),(1156,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 06:02:39.407'),(1158,1,'LOGIN_FAILED','user',1,'Failed login for admin: wrong password','127.0.0.1','2026-11-14 06:02:40.058'),(1159,1,'ATTENDANCE_LOGIN','attendance',175,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 06:02:45.808'),(1160,1,'ATTENDANCE_LOGIN','attendance',176,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 06:04:56.387'),(1161,1,'ATTENDANCE_LOGIN','attendance',177,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 06:08:35.550'),(1162,1,'ATTENDANCE_LOGIN','attendance',178,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 06:31:00.339'),(1182,1,'ATTENDANCE_LOGIN','attendance',183,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 06:31:16.747'),(1233,1,'ATTENDANCE_LOGIN','attendance',184,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 07:15:01.852'),(1253,1,'ATTENDANCE_LOGIN','attendance',189,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 07:15:09.465'),(1304,1,'ATTENDANCE_LOGIN','attendance',190,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 09:08:20.566'),(1313,1,'ATTENDANCE_LOGIN','attendance',195,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 09:08:35.795'),(1342,1,'ATTENDANCE_LOGIN','attendance',200,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 09:09:02.305'),(1403,1,'ATTENDANCE_LOGIN','attendance',203,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 09:09:16.776'),(1408,1,'ATTENDANCE_LOGIN','attendance',207,'System Administrator logged in (work date 2026-11-14)','::1','2026-11-14 09:09:22.992'),(1421,1,'ATTENDANCE_LOGIN','attendance',222,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 09:09:39.538'),(1441,1,'ATTENDANCE_LOGIN','attendance',227,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 09:09:48.962'),(1493,1,'ATTENDANCE_LOGIN','attendance',229,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 09:11:58.985'),(1513,1,'ATTENDANCE_LOGIN','attendance',234,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 09:12:08.800'),(1564,1,'ATTENDANCE_LOGIN','attendance',235,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 09:38:39.637'),(1584,1,'ATTENDANCE_LOGIN','attendance',240,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 09:38:57.026'),(1635,1,'ATTENDANCE_LOGIN','attendance',241,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 10:27:32.953'),(1655,1,'ATTENDANCE_LOGIN','attendance',246,'System Administrator logged in (work date 2026-11-14)','127.0.0.1','2026-11-14 10:27:49.532'),(1706,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',72,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.776'),(1707,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',76,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.802'),(1708,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',80,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.809'),(1709,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',81,'Missed logout: System Administrator\'s session was auto-closed after 60 min (last activity)',NULL,'2026-11-16 05:02:18.814'),(1710,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',82,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.819'),(1711,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',86,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.827'),(1712,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',91,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.833'),(1713,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',95,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.846'),(1714,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',96,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.858'),(1715,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',100,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.869'),(1716,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',101,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.879'),(1717,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',105,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.887'),(1718,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',106,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.898'),(1719,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',111,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.904'),(1720,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',112,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.908'),(1721,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',117,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.913'),(1722,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',122,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.917'),(1723,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',125,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.920'),(1724,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',129,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.925'),(1725,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',144,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.928'),(1726,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',149,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.933'),(1727,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',150,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.936'),(1728,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',151,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.939'),(1729,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',153,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.943'),(1730,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',154,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.947'),(1731,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',156,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.951'),(1732,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',157,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.954'),(1733,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',159,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.958'),(1734,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',160,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.962'),(1735,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',162,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.966'),(1736,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',163,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.970'),(1737,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',164,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.974'),(1738,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',169,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.979'),(1739,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',170,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.983'),(1740,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',172,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.986'),(1741,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',173,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.989'),(1742,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',175,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.994'),(1743,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',176,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:18.997'),(1744,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',177,'Missed logout: System Administrator\'s session was auto-closed after 260 min (last activity)',NULL,'2026-11-16 05:02:19.001'),(1745,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',178,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.005'),(1746,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',183,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.009'),(1747,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',184,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.014'),(1748,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',189,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.018'),(1749,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',190,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.022'),(1750,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',195,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.026'),(1751,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',200,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.030'),(1752,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',203,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.033'),(1753,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',207,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.037'),(1754,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',222,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.042'),(1755,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',227,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.047'),(1756,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',229,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.050'),(1757,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',234,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.054'),(1758,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',235,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.059'),(1759,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',240,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.062'),(1760,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',241,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.066'),(1761,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',246,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-16 05:02:19.069'),(1762,1,'ATTENDANCE_LOGIN','attendance',247,'System Administrator logged in (work date 2026-11-16)','::1','2026-11-16 05:14:35.755'),(1763,1,'ATTENDANCE_LOGIN','attendance',248,'System Administrator logged in (work date 2026-11-16)','::1','2026-11-16 07:25:48.754'),(1772,1,'ATTENDANCE_LOGIN','attendance',253,'System Administrator logged in (work date 2026-11-16)','::1','2026-11-16 07:25:59.079'),(1801,1,'ATTENDANCE_LOGIN','attendance',258,'System Administrator logged in (work date 2026-11-16)','::1','2026-11-16 07:26:17.792'),(1862,1,'ATTENDANCE_LOGIN','attendance',261,'System Administrator logged in (work date 2026-11-16)','::1','2026-11-16 07:26:28.997'),(1867,1,'ATTENDANCE_LOGIN','attendance',265,'System Administrator logged in (work date 2026-11-16)','::1','2026-11-16 07:26:36.414'),(1880,1,'ATTENDANCE_LOGIN','attendance',280,'System Administrator logged in (work date 2026-11-16)','127.0.0.1','2026-11-16 07:26:52.066'),(1900,1,'ATTENDANCE_LOGIN','attendance',285,'System Administrator logged in (work date 2026-11-16)','127.0.0.1','2026-11-16 07:27:05.864'),(1952,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',247,'Missed logout: System Administrator\'s session was auto-closed after 317 min (last activity)',NULL,'2026-11-18 04:07:25.978'),(1953,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',248,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-18 04:07:26.041'),(1954,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',253,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-18 04:07:26.216'),(1955,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',258,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-18 04:07:26.256'),(1956,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',261,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-18 04:07:26.281'),(1957,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',265,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-18 04:07:26.306'),(1958,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',280,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-18 04:07:26.340'),(1959,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',285,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-18 04:07:26.350'),(1960,1,'ATTENDANCE_LOGIN','attendance',287,'System Administrator logged in (work date 2026-11-18)','::1','2026-11-18 04:16:10.996'),(1961,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',287,'Missed logout: System Administrator\'s session was auto-closed after 259 min (last activity)',NULL,'2026-11-20 04:47:14.395'),(1962,1,'ATTENDANCE_LOGIN','attendance',288,'System Administrator logged in (work date 2026-11-20)','::1','2026-11-20 04:57:39.380'),(1963,1,'ATTENDANCE_LOGIN','attendance',289,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 06:52:49.792'),(1983,1,'ATTENDANCE_LOGIN','attendance',294,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 06:52:57.249'),(2034,1,'ATTENDANCE_LOGIN','attendance',295,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 06:56:26.015'),(2035,1,'ATTENDANCE_LOGIN','attendance',296,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 06:56:29.070'),(2055,1,'ATTENDANCE_LOGIN','attendance',301,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 06:56:36.187'),(2106,1,'ATTENDANCE_LOGIN','attendance',302,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 07:02:42.358'),(2107,1,'CREATE_CONTENT','content',366,'Planned \"CRM_INTEGRATION_TEST_20261120\"','127.0.0.1','2026-11-20 07:02:49.694'),(2108,1,'UPDATE_CONTENT','content',366,'Updated \"CRM_INTEGRATION_TEST_UPDATED_20261120\": topic, client','127.0.0.1','2026-11-20 07:03:00.106'),(2109,1,'DELETE_CONTENT','content',366,'Deleted \"CRM_INTEGRATION_TEST_UPDATED_20261120\"','127.0.0.1','2026-11-20 07:03:09.451'),(2110,1,'ATTENDANCE_LOGIN','attendance',303,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 07:03:28.700'),(2111,1,'ATTENDANCE_LOGIN','attendance',304,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 07:05:40.025'),(2112,1,'CREATE_CONTENT','content',367,'Planned \"CRM_INTEGRATION_TEST_20261120\"','127.0.0.1','2026-11-20 07:05:47.084'),(2113,1,'UPDATE_CONTENT','content',367,'Updated \"CRM_INTEGRATION_TEST_UPDATED_20261120\": topic, client','127.0.0.1','2026-11-20 07:05:58.006'),(2114,1,'DELETE_CONTENT','content',367,'Deleted \"CRM_INTEGRATION_TEST_UPDATED_20261120\"','127.0.0.1','2026-11-20 07:06:07.892'),(2115,1,'ATTENDANCE_LOGIN','attendance',305,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 07:20:20.872'),(2135,1,'ATTENDANCE_LOGIN','attendance',310,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 07:20:31.830'),(2186,1,'ATTENDANCE_LOGIN','attendance',311,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 07:21:24.367'),(2187,1,'ATTENDANCE_LOGIN','attendance',312,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 07:21:30.525'),(2207,1,'ATTENDANCE_LOGIN','attendance',317,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 07:21:40.032'),(2258,1,'ATTENDANCE_LOGIN','attendance',318,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 07:22:13.598'),(2278,1,'ATTENDANCE_LOGIN','attendance',323,'System Administrator logged in (work date 2026-11-20)','127.0.0.1','2026-11-20 07:22:23.036'),(2329,1,'ATTENDANCE_LOGIN','attendance',324,'System Administrator logged in (work date 2026-11-20)','::1','2026-11-20 09:07:08.547'),(2330,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',288,'Missed logout: System Administrator\'s session was auto-closed after 240 min (last activity)',NULL,'2026-11-23 04:25:08.110'),(2331,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',289,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.172'),(2332,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',294,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.201'),(2333,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',295,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.217'),(2334,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',296,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.237'),(2335,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',301,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.258'),(2336,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',302,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.293'),(2337,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',303,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.305'),(2338,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',304,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.324'),(2339,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',305,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.340'),(2340,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',310,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.372'),(2341,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',311,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.389'),(2342,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',312,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.409'),(2343,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',317,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.435'),(2344,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',318,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.461'),(2345,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',323,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-23 04:25:08.481'),(2346,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',324,'Missed logout: System Administrator\'s session was auto-closed after 78 min (last activity)',NULL,'2026-11-23 04:25:08.493'),(2347,1,'ATTENDANCE_LOGIN','attendance',325,'System Administrator logged in (work date 2026-11-23)','::1','2026-11-23 04:25:55.976'),(2349,1,'ATTENDANCE_LOGIN','attendance',327,'System Administrator logged in (work date 2026-11-23)','::1','2026-11-23 06:08:49.691'),(2350,1,'ATTENDANCE_LOGIN','attendance',328,'System Administrator logged in (work date 2026-11-23)','::1','2026-11-23 08:13:33.366'),(2411,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',325,'Missed logout: System Administrator\'s session was auto-closed after 75 min (last activity)',NULL,'2026-11-24 04:21:55.459'),(2412,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',327,'Missed logout: System Administrator\'s session was auto-closed after 152 min (last activity)',NULL,'2026-11-24 04:21:55.509'),(2413,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',328,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-24 04:21:55.523'),(2414,1,'ATTENDANCE_LOGIN','attendance',331,'System Administrator logged in (work date 2026-11-24)','::1','2026-11-24 04:24:04.848'),(2415,1,'ATTENDANCE_LOGIN','attendance',332,'System Administrator logged in (work date 2026-11-24)','127.0.0.1','2026-11-24 05:02:45.452'),(2416,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',331,'Missed logout: System Administrator\'s session was auto-closed after 155 min (last activity)',NULL,'2026-11-25 04:57:56.740'),(2417,NULL,'ATTENDANCE_AUTO_CLOSED','attendance',332,'Missed logout: System Administrator\'s session was auto-closed after 0 min (last activity)',NULL,'2026-11-25 04:57:56.784'),(2418,1,'ATTENDANCE_LOGIN','attendance',333,'System Administrator logged in (work date 2026-11-25)','::1','2026-11-25 04:59:13.160'),(2419,1,'CREATE_CONTENT','content',424,'Planned \"test\"','::1','2026-11-25 05:08:33.174'),(2420,1,'ATTENDANCE_LOGIN','attendance',334,'System Administrator logged in (work date 2026-11-25)','127.0.0.1','2026-11-25 06:38:47.262'),(2421,1,'ATTENDANCE_LOGIN','attendance',335,'System Administrator logged in (work date 2026-11-25)','127.0.0.1','2026-11-25 06:39:46.651'),(2422,1,'ATTENDANCE_LOGIN','attendance',336,'System Administrator logged in (work date 2026-11-25)','127.0.0.1','2026-11-25 06:42:32.438'),(2423,1,'ATTENDANCE_LOGIN','attendance',337,'System Administrator logged in (work date 2026-11-25)','127.0.0.1','2026-11-25 07:08:33.151'),(2424,1,'ATTENDANCE_LOGIN','attendance',338,'System Administrator logged in (work date 2026-11-25)','127.0.0.1','2026-11-25 07:22:02.758'),(2425,1,'ATTENDANCE_LOGIN','attendance',339,'System Administrator logged in (work date 2026-11-25)','127.0.0.1','2026-11-25 07:22:47.293'),(2426,1,'ATTENDANCE_LOGIN','attendance',340,'System Administrator logged in (work date 2026-11-25)','127.0.0.1','2026-11-25 07:36:11.512');
/*!40000 ALTER TABLE `activity_logs` ENABLE KEYS */;
UNLOCK TABLES;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_general_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 DEFINER=`root`@`localhost`*/ /*!50003 TRIGGER `trg_activity_logs_no_update` BEFORE UPDATE ON `activity_logs` FOR EACH ROW BEGIN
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
END */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_general_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50017 DEFINER=`root`@`localhost`*/ /*!50003 TRIGGER `trg_activity_logs_no_delete` BEFORE DELETE ON `activity_logs` FOR EACH ROW BEGIN
  IF COALESCE(@sage_allow_activity_purge, 0) <> 1 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'activity_logs is append-only: audit records cannot be deleted';
  END IF;
END */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;

--
-- Table structure for table `attendance`
--

DROP TABLE IF EXISTS `attendance`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `attendance` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `login_at` datetime(3) NOT NULL,
  `logout_at` datetime(3) DEFAULT NULL,
  `duration_minutes` int DEFAULT NULL,
  `session_status` enum('open','closed','auto_closed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'open',
  `work_date` date NOT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_attendance_user_date` (`user_id`,`work_date`),
  KEY `idx_attendance_date` (`work_date`),
  KEY `idx_attendance_session_status` (`session_status`),
  CONSTRAINT `attendance_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=341 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `attendance`
--

LOCK TABLES `attendance` WRITE;
/*!40000 ALTER TABLE `attendance` DISABLE KEYS */;
INSERT INTO `attendance` VALUES (1,1,'2026-11-10 07:55:35.143','2026-11-10 08:52:49.853',57,'auto_closed','2026-11-10','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-10 07:55:35.187','2026-11-11 04:54:01.859'),(2,1,'2026-11-11 04:56:04.166','2026-11-11 07:43:04.858',167,'auto_closed','2026-11-11','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-11 04:56:04.181','2026-11-11 14:46:00.892'),(3,1,'2026-11-12 04:14:38.209','2026-11-12 05:35:08.549',80,'closed','2026-11-12',NULL,'2026-11-12 04:14:38.223','2026-11-12 05:35:08.571'),(4,1,'2026-11-12 05:35:26.585','2026-11-12 06:11:33.757',36,'closed','2026-11-12',NULL,'2026-11-12 05:35:26.589','2026-11-12 06:11:33.812'),(5,1,'2026-11-12 06:12:58.252','2026-11-12 06:14:49.141',1,'closed','2026-11-12',NULL,'2026-11-12 06:12:58.257','2026-11-12 06:14:49.144'),(6,1,'2026-11-12 06:15:31.049','2026-11-12 06:22:44.999',7,'closed','2026-11-12',NULL,'2026-11-12 06:15:31.053','2026-11-12 06:22:45.001'),(7,1,'2026-11-12 06:22:53.187','2026-11-12 09:48:45.219',205,'auto_closed','2026-11-12','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-12 06:22:53.196','2026-11-13 04:24:15.620'),(8,1,'2026-11-12 09:50:02.059','2026-11-12 09:50:02.068',0,'auto_closed','2026-11-12','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-12 09:50:02.068','2026-11-13 04:24:15.666'),(9,1,'2026-11-12 10:41:36.152','2026-11-12 12:54:03.015',132,'auto_closed','2026-11-12','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-12 10:41:36.174','2026-11-13 04:24:15.682'),(10,1,'2026-11-13 04:25:38.050','2026-11-13 10:35:28.269',369,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 04:25:38.055','2026-11-14 04:16:32.172'),(11,1,'2026-11-13 06:49:29.160','2026-11-13 06:49:29.167',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 06:49:29.167','2026-11-14 04:16:32.197'),(16,1,'2026-11-13 06:49:39.096','2026-11-13 06:49:39.100',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 06:49:39.100','2026-11-14 04:16:32.203'),(21,1,'2026-11-13 06:49:55.889','2026-11-13 06:49:55.892',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 06:49:55.892','2026-11-14 04:16:32.211'),(24,1,'2026-11-13 06:50:05.882','2026-11-13 06:50:05.885',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 06:50:05.885','2026-11-14 04:16:32.216'),(28,1,'2026-11-13 06:50:13.332','2026-11-13 06:50:13.336',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 06:50:13.336','2026-11-14 04:16:32.221'),(43,1,'2026-11-13 06:50:31.056','2026-11-13 06:50:31.060',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 06:50:31.060','2026-11-14 04:16:32.226'),(47,1,'2026-11-13 06:53:35.606','2026-11-13 06:53:35.610',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 06:53:35.610','2026-11-14 04:16:32.232'),(51,1,'2026-11-13 06:53:46.347','2026-11-13 06:53:46.351',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 06:53:46.351','2026-11-14 04:16:32.237'),(52,1,'2026-11-13 06:54:40.624','2026-11-13 06:54:40.630',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 06:54:40.630','2026-11-14 04:16:32.242'),(56,1,'2026-11-13 06:54:51.675','2026-11-13 06:54:51.680',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 06:54:51.680','2026-11-14 04:16:32.247'),(57,1,'2026-11-13 06:56:43.783','2026-11-13 06:56:43.787',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 06:56:43.787','2026-11-14 04:16:32.253'),(62,1,'2026-11-13 07:55:21.278','2026-11-13 07:55:21.281',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 07:55:21.281','2026-11-14 04:16:32.272'),(66,1,'2026-11-13 07:55:28.877','2026-11-13 07:55:28.879',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 07:55:28.879','2026-11-14 04:16:32.282'),(67,1,'2026-11-13 07:56:44.478','2026-11-13 07:56:44.486',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 07:56:44.486','2026-11-14 04:16:32.298'),(71,1,'2026-11-13 07:56:55.451','2026-11-13 07:56:55.454',0,'auto_closed','2026-11-13','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-13 07:56:55.454','2026-11-14 04:16:32.308'),(72,1,'2026-11-14 04:16:34.176','2026-11-14 04:16:34.178',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 04:16:34.178','2026-11-16 05:02:18.766'),(76,1,'2026-11-14 04:17:29.537','2026-11-14 04:17:29.543',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 04:17:29.543','2026-11-16 05:02:18.800'),(80,1,'2026-11-14 04:17:36.847','2026-11-14 04:17:36.851',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 04:17:36.851','2026-11-16 05:02:18.806'),(81,1,'2026-11-14 04:20:11.874','2026-11-14 05:21:10.853',60,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 04:20:11.885','2026-11-16 05:02:18.813'),(82,1,'2026-11-14 04:20:36.254','2026-11-14 04:20:36.256',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 04:20:36.256','2026-11-16 05:02:18.818'),(86,1,'2026-11-14 04:20:43.008','2026-11-14 04:20:43.010',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 04:20:43.010','2026-11-16 05:02:18.825'),(91,1,'2026-11-14 04:25:35.815','2026-11-14 04:25:35.818',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 04:25:35.818','2026-11-16 05:02:18.832'),(95,1,'2026-11-14 04:25:42.862','2026-11-14 04:25:42.865',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 04:25:42.865','2026-11-16 05:02:18.841'),(96,1,'2026-11-14 04:29:34.357','2026-11-14 04:29:34.361',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 04:29:34.361','2026-11-16 05:02:18.855'),(100,1,'2026-11-14 04:29:41.358','2026-11-14 04:29:41.360',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 04:29:41.360','2026-11-16 05:02:18.866'),(101,1,'2026-11-14 05:04:29.456','2026-11-14 05:04:29.460',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:04:29.460','2026-11-16 05:02:18.877'),(105,1,'2026-11-14 05:04:36.651','2026-11-14 05:04:36.653',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:04:36.653','2026-11-16 05:02:18.885'),(106,1,'2026-11-14 05:19:41.260','2026-11-14 05:19:41.262',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:19:41.262','2026-11-16 05:02:18.895'),(111,1,'2026-11-14 05:19:48.488','2026-11-14 05:19:48.489',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:19:48.489','2026-11-16 05:02:18.903'),(112,1,'2026-11-14 05:20:42.702','2026-11-14 05:20:42.712',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:20:42.712','2026-11-16 05:02:18.907'),(117,1,'2026-11-14 05:20:47.267','2026-11-14 05:20:47.270',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:20:47.270','2026-11-16 05:02:18.912'),(122,1,'2026-11-14 05:20:55.081','2026-11-14 05:20:55.084',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:20:55.084','2026-11-16 05:02:18.917'),(125,1,'2026-11-14 05:21:01.086','2026-11-14 05:21:01.088',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:21:01.088','2026-11-16 05:02:18.920'),(129,1,'2026-11-14 05:21:04.232','2026-11-14 05:21:04.234',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:21:04.234','2026-11-16 05:02:18.924'),(144,1,'2026-11-14 05:21:12.683','2026-11-14 05:21:12.685',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:21:12.685','2026-11-16 05:02:18.928'),(149,1,'2026-11-14 05:21:21.650','2026-11-14 05:21:21.652',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:21:21.652','2026-11-16 05:02:18.932'),(150,1,'2026-11-14 05:22:31.655','2026-11-14 05:22:31.657',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:22:31.657','2026-11-16 05:02:18.935'),(151,1,'2026-11-14 05:52:13.853','2026-11-14 05:52:13.856',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:52:13.856','2026-11-16 05:02:18.939'),(153,1,'2026-11-14 05:52:16.917','2026-11-14 05:52:16.920',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:52:16.920','2026-11-16 05:02:18.942'),(154,1,'2026-11-14 05:53:20.089','2026-11-14 05:53:20.095',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:53:20.095','2026-11-16 05:02:18.946'),(156,1,'2026-11-14 05:53:23.127','2026-11-14 05:53:23.130',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:53:23.130','2026-11-16 05:02:18.950'),(157,1,'2026-11-14 05:55:00.683','2026-11-14 05:55:00.687',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:55:00.687','2026-11-16 05:02:18.954'),(159,1,'2026-11-14 05:55:04.089','2026-11-14 05:55:04.096',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:55:04.096','2026-11-16 05:02:18.957'),(160,1,'2026-11-14 05:55:40.389','2026-11-14 05:55:40.396',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:55:40.396','2026-11-16 05:02:18.961'),(162,1,'2026-11-14 05:55:47.276','2026-11-14 05:55:47.281',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:55:47.281','2026-11-16 05:02:18.965'),(163,1,'2026-11-14 05:58:00.465','2026-11-14 05:58:00.474',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:58:00.474','2026-11-16 05:02:18.969'),(164,1,'2026-11-14 05:59:26.897','2026-11-14 05:59:26.901',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:59:26.901','2026-11-16 05:02:18.973'),(169,1,'2026-11-14 05:59:36.222','2026-11-14 05:59:36.224',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 05:59:36.224','2026-11-16 05:02:18.977'),(170,1,'2026-11-14 06:01:13.108','2026-11-14 06:01:13.114',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 06:01:13.114','2026-11-16 05:02:18.982'),(172,1,'2026-11-14 06:01:19.995','2026-11-14 06:01:19.999',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 06:01:19.999','2026-11-16 05:02:18.985'),(173,1,'2026-11-14 06:02:38.891','2026-11-14 06:02:38.896',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 06:02:38.896','2026-11-16 05:02:18.989'),(175,1,'2026-11-14 06:02:45.800','2026-11-14 06:02:45.803',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 06:02:45.803','2026-11-16 05:02:18.992'),(176,1,'2026-11-14 06:04:56.372','2026-11-14 06:04:56.380',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 06:04:56.380','2026-11-16 05:02:18.997'),(177,1,'2026-11-14 06:08:35.480','2026-11-14 10:29:05.874',260,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 06:08:35.491','2026-11-16 05:02:19.000'),(178,1,'2026-11-14 06:31:00.302','2026-11-14 06:31:00.309',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 06:31:00.309','2026-11-16 05:02:19.004'),(183,1,'2026-11-14 06:31:16.737','2026-11-14 06:31:16.739',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 06:31:16.739','2026-11-16 05:02:19.008'),(184,1,'2026-11-14 07:15:01.823','2026-11-14 07:15:01.827',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 07:15:01.827','2026-11-16 05:02:19.013'),(189,1,'2026-11-14 07:15:09.459','2026-11-14 07:15:09.462',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 07:15:09.462','2026-11-16 05:02:19.017'),(190,1,'2026-11-14 09:08:20.539','2026-11-14 09:08:20.553',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 09:08:20.553','2026-11-16 05:02:19.021'),(195,1,'2026-11-14 09:08:35.786','2026-11-14 09:08:35.791',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 09:08:35.791','2026-11-16 05:02:19.025'),(200,1,'2026-11-14 09:09:02.293','2026-11-14 09:09:02.297',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 09:09:02.297','2026-11-16 05:02:19.029'),(203,1,'2026-11-14 09:09:16.770','2026-11-14 09:09:16.772',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 09:09:16.772','2026-11-16 05:02:19.033'),(207,1,'2026-11-14 09:09:22.984','2026-11-14 09:09:22.988',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 09:09:22.988','2026-11-16 05:02:19.036'),(222,1,'2026-11-14 09:09:39.520','2026-11-14 09:09:39.527',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 09:09:39.527','2026-11-16 05:02:19.041'),(227,1,'2026-11-14 09:09:48.936','2026-11-14 09:09:48.947',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 09:09:48.947','2026-11-16 05:02:19.046'),(229,1,'2026-11-14 09:11:58.975','2026-11-14 09:11:58.977',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 09:11:58.977','2026-11-16 05:02:19.049'),(234,1,'2026-11-14 09:12:08.794','2026-11-14 09:12:08.796',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 09:12:08.796','2026-11-16 05:02:19.053'),(235,1,'2026-11-14 09:38:39.607','2026-11-14 09:38:39.612',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 09:38:39.612','2026-11-16 05:02:19.057'),(240,1,'2026-11-14 09:38:57.015','2026-11-14 09:38:57.018',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 09:38:57.018','2026-11-16 05:02:19.062'),(241,1,'2026-11-14 10:27:32.917','2026-11-14 10:27:32.926',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 10:27:32.926','2026-11-16 05:02:19.065'),(246,1,'2026-11-14 10:27:49.524','2026-11-14 10:27:49.526',0,'auto_closed','2026-11-14','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-14 10:27:49.526','2026-11-16 05:02:19.069'),(247,1,'2026-11-16 05:14:35.747','2026-11-16 10:31:51.248',317,'auto_closed','2026-11-16','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-16 05:14:35.750','2026-11-18 04:07:25.946'),(248,1,'2026-11-16 07:25:48.713','2026-11-16 07:25:48.735',0,'auto_closed','2026-11-16','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-16 07:25:48.735','2026-11-18 04:07:26.035'),(253,1,'2026-11-16 07:25:59.073','2026-11-16 07:25:59.076',0,'auto_closed','2026-11-16','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-16 07:25:59.076','2026-11-18 04:07:26.204'),(258,1,'2026-11-16 07:26:17.782','2026-11-16 07:26:17.787',0,'auto_closed','2026-11-16','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-16 07:26:17.787','2026-11-18 04:07:26.241'),(261,1,'2026-11-16 07:26:28.990','2026-11-16 07:26:28.993',0,'auto_closed','2026-11-16','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-16 07:26:28.993','2026-11-18 04:07:26.272'),(265,1,'2026-11-16 07:26:36.404','2026-11-16 07:26:36.407',0,'auto_closed','2026-11-16','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-16 07:26:36.407','2026-11-18 04:07:26.298'),(280,1,'2026-11-16 07:26:52.046','2026-11-16 07:26:52.056',0,'auto_closed','2026-11-16','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-16 07:26:52.056','2026-11-18 04:07:26.332'),(285,1,'2026-11-16 07:27:05.855','2026-11-16 07:27:05.860',0,'auto_closed','2026-11-16','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-16 07:27:05.860','2026-11-18 04:07:26.347'),(287,1,'2026-11-18 04:16:10.976','2026-11-18 08:35:21.764',259,'auto_closed','2026-11-18','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-18 04:16:10.980','2026-11-20 04:47:14.378'),(288,1,'2026-11-20 04:57:39.366','2026-11-20 08:58:24.927',240,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 04:57:39.369','2026-11-23 04:25:08.063'),(289,1,'2026-11-20 06:52:49.773','2026-11-20 06:52:49.776',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 06:52:49.776','2026-11-23 04:25:08.163'),(294,1,'2026-11-20 06:52:57.243','2026-11-20 06:52:57.246',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 06:52:57.246','2026-11-23 04:25:08.190'),(295,1,'2026-11-20 06:56:26.004','2026-11-20 06:56:26.010',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 06:56:26.010','2026-11-23 04:25:08.213'),(296,1,'2026-11-20 06:56:29.065','2026-11-20 06:56:29.067',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 06:56:29.067','2026-11-23 04:25:08.231'),(301,1,'2026-11-20 06:56:36.181','2026-11-20 06:56:36.183',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 06:56:36.183','2026-11-23 04:25:08.249'),(302,1,'2026-11-20 07:02:42.349','2026-11-20 07:02:42.354',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 07:02:42.354','2026-11-23 04:25:08.289'),(303,1,'2026-11-20 07:03:28.691','2026-11-20 07:03:28.694',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 07:03:28.694','2026-11-23 04:25:08.300'),(304,1,'2026-11-20 07:05:40.014','2026-11-20 07:05:40.018',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 07:05:40.018','2026-11-23 04:25:08.316'),(305,1,'2026-11-20 07:20:20.857','2026-11-20 07:20:20.860',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 07:20:20.860','2026-11-23 04:25:08.337'),(310,1,'2026-11-20 07:20:31.820','2026-11-20 07:20:31.823',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 07:20:31.823','2026-11-23 04:25:08.348'),(311,1,'2026-11-20 07:21:24.342','2026-11-20 07:21:24.352',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 07:21:24.352','2026-11-23 04:25:08.381'),(312,1,'2026-11-20 07:21:30.518','2026-11-20 07:21:30.521',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 07:21:30.521','2026-11-23 04:25:08.401'),(317,1,'2026-11-20 07:21:40.017','2026-11-20 07:21:40.019',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 07:21:40.019','2026-11-23 04:25:08.425'),(318,1,'2026-11-20 07:22:13.583','2026-11-20 07:22:13.587',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 07:22:13.587','2026-11-23 04:25:08.451'),(323,1,'2026-11-20 07:22:23.027','2026-11-20 07:22:23.030',0,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 07:22:23.030','2026-11-23 04:25:08.475'),(324,1,'2026-11-20 09:07:08.494','2026-11-20 10:25:58.402',78,'auto_closed','2026-11-20','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-20 09:07:08.508','2026-11-23 04:25:08.491'),(325,1,'2026-11-23 04:25:55.940','2026-11-23 05:41:32.435',75,'auto_closed','2026-11-23','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-23 04:25:55.955','2026-11-24 04:21:55.429'),(327,1,'2026-11-23 06:08:49.641','2026-11-23 08:41:38.163',152,'auto_closed','2026-11-23','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-23 06:08:49.652','2026-11-24 04:21:55.501'),(328,1,'2026-11-23 08:13:33.265','2026-11-23 08:13:33.344',0,'auto_closed','2026-11-23','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-23 08:13:33.344','2026-11-24 04:21:55.516'),(331,1,'2026-11-24 04:24:04.822','2026-11-24 06:59:57.432',155,'auto_closed','2026-11-24','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-24 04:24:04.828','2026-11-25 04:57:56.719'),(332,1,'2026-11-24 05:02:45.438','2026-11-24 05:02:45.443',0,'auto_closed','2026-11-24','Auto-closed: no logout was recorded. Logout time set to the last recorded activity.','2026-11-24 05:02:45.443','2026-11-25 04:57:56.781'),(333,1,'2026-11-25 04:59:13.142',NULL,NULL,'open','2026-11-25',NULL,'2026-11-25 04:59:13.147','2026-11-25 09:18:08.593'),(334,1,'2026-11-25 06:38:47.235',NULL,NULL,'open','2026-11-25',NULL,'2026-11-25 06:38:47.253','2026-11-25 06:38:47.253'),(335,1,'2026-11-25 06:39:46.636',NULL,NULL,'open','2026-11-25',NULL,'2026-11-25 06:39:46.644','2026-11-25 06:39:46.644'),(336,1,'2026-11-25 06:42:32.429',NULL,NULL,'open','2026-11-25',NULL,'2026-11-25 06:42:32.435','2026-11-25 06:42:32.435'),(337,1,'2026-11-25 07:08:33.126',NULL,NULL,'open','2026-11-25',NULL,'2026-11-25 07:08:33.130','2026-11-25 07:08:33.130'),(338,1,'2026-11-25 07:22:02.739',NULL,NULL,'open','2026-11-25',NULL,'2026-11-25 07:22:02.745','2026-11-25 07:22:02.745'),(339,1,'2026-11-25 07:22:47.277',NULL,NULL,'open','2026-11-25',NULL,'2026-11-25 07:22:47.280','2026-11-25 07:22:47.280'),(340,1,'2026-11-25 07:36:11.504',NULL,NULL,'open','2026-11-25',NULL,'2026-11-25 07:36:11.506','2026-11-25 07:36:11.506');
/*!40000 ALTER TABLE `attendance` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `client_services`
--

DROP TABLE IF EXISTS `client_services`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `client_services` (
  `id` int NOT NULL AUTO_INCREMENT,
  `client_id` int NOT NULL,
  `service_id` int NOT NULL,
  `start_date` date DEFAULT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_client_service` (`client_id`,`service_id`),
  KEY `idx_client_services_service` (`service_id`),
  CONSTRAINT `client_services_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `client_services_service_id_fkey` FOREIGN KEY (`service_id`) REFERENCES `services` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `client_services`
--

LOCK TABLES `client_services` WRITE;
/*!40000 ALTER TABLE `client_services` DISABLE KEYS */;
/*!40000 ALTER TABLE `client_services` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `clients`
--

DROP TABLE IF EXISTS `clients`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `clients` (
  `id` int NOT NULL AUTO_INCREMENT,
  `client_code` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `contact_person` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `phone` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `email` varchar(150) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `address` text COLLATE utf8mb4_unicode_ci,
  `status` enum('active','inactive','on_hold','completed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'active',
  `start_date` date DEFAULT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `clients_client_code_key` (`client_code`),
  KEY `idx_clients_status` (`status`),
  KEY `idx_clients_name` (`name`)
) ENGINE=InnoDB AUTO_INCREMENT=109 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `clients`
--

LOCK TABLES `clients` WRITE;
/*!40000 ALTER TABLE `clients` DISABLE KEYS */;
/*!40000 ALTER TABLE `clients` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `communications`
--

DROP TABLE IF EXISTS `communications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `communications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `client_id` int NOT NULL,
  `project_id` int DEFAULT NULL,
  `content_id` int DEFAULT NULL,
  `comm_type` enum('whatsapp','phone','email','meeting','other') COLLATE utf8mb4_unicode_ci NOT NULL,
  `message` text COLLATE utf8mb4_unicode_ci,
  `added_by` int DEFAULT NULL,
  `comm_date` date NOT NULL,
  `comm_time` time DEFAULT NULL,
  `follow_up_date` date DEFAULT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_comm_project` (`project_id`),
  KEY `idx_comm_content` (`content_id`),
  KEY `idx_comm_added_by` (`added_by`),
  KEY `idx_comm_follow_up` (`follow_up_date`),
  KEY `idx_comm_client_date` (`client_id`,`comm_date`),
  KEY `idx_comm_date_time` (`comm_date`,`comm_time`,`id`),
  CONSTRAINT `communications_added_by_fkey` FOREIGN KEY (`added_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `communications_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `communications_content_id_fkey` FOREIGN KEY (`content_id`) REFERENCES `content` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `communications_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `communications`
--

LOCK TABLES `communications` WRITE;
/*!40000 ALTER TABLE `communications` DISABLE KEYS */;
/*!40000 ALTER TABLE `communications` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `content`
--

DROP TABLE IF EXISTS `content`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `content` (
  `id` int NOT NULL AUTO_INCREMENT,
  `sheet_row_id` int NOT NULL,
  `client_id` int DEFAULT NULL,
  `content_date` date DEFAULT NULL,
  `content_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `content_topic` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `caption` text COLLATE utf8mb4_unicode_ci,
  `platform` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `assigned_to` int DEFAULT NULL,
  `designer_id` int DEFAULT NULL,
  `status` enum('planning','plan_review','plan_changes_requested','plan_approved','in_production','smm_review','final_review','revision_requested','approved','published','cancelled') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'planning',
  `approval_status` enum('not_sent','pending','approved','changes_requested') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'not_sent',
  `feedback` text COLLATE utf8mb4_unicode_ci,
  `revision_count` int NOT NULL DEFAULT '0',
  `design_deadline` date DEFAULT NULL,
  `final_deadline` date DEFAULT NULL,
  `published_date` date DEFAULT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `last_synced_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  `post_link` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `department` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `content_sheet_row_id_key` (`sheet_row_id`),
  KEY `idx_content_client` (`client_id`),
  KEY `idx_content_status` (`status`),
  KEY `idx_content_approval_status` (`approval_status`),
  KEY `idx_content_date` (`content_date`),
  KEY `idx_content_assigned_to` (`assigned_to`),
  KEY `idx_content_designer` (`designer_id`),
  KEY `idx_content_final_deadline` (`final_deadline`),
  KEY `idx_content_department` (`department`),
  CONSTRAINT `content_assigned_to_fkey` FOREIGN KEY (`assigned_to`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `content_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `content_designer_id_fkey` FOREIGN KEY (`designer_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=426 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `content`
--

LOCK TABLES `content` WRITE;
/*!40000 ALTER TABLE `content` DISABLE KEYS */;
INSERT INTO `content` VALUES (422,1,NULL,'2026-11-25',NULL,'Sample Content Test',NULL,'Instagram',NULL,NULL,'planning','not_sent',NULL,0,NULL,NULL,NULL,NULL,'2026-11-25 04:59:20.708','2026-11-25 04:59:20.712','2026-11-25 04:59:20.712',NULL,NULL),(423,2,NULL,'2026-11-28',NULL,' sample',NULL,'facebook',NULL,NULL,'planning','not_sent',NULL,0,NULL,NULL,NULL,NULL,'2026-11-25 05:02:52.661','2026-11-25 05:02:52.664','2026-11-25 05:02:52.664',NULL,NULL),(424,3,NULL,'2026-11-30',NULL,'test',NULL,'Instagram',1,NULL,'planning','not_sent',NULL,0,NULL,NULL,NULL,NULL,'2026-11-25 05:08:33.154','2026-11-25 05:08:33.156','2026-11-25 05:08:33.156',NULL,'SMM'),(425,4,NULL,'2026-11-26',NULL,'kala kaviya',NULL,'whatsapp',NULL,NULL,'planning','not_sent',NULL,0,NULL,NULL,NULL,NULL,'2026-11-25 06:42:35.367','2026-11-25 06:42:35.371','2026-11-25 06:42:35.371',NULL,NULL);
/*!40000 ALTER TABLE `content` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `content_history`
--

DROP TABLE IF EXISTS `content_history`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `content_history` (
  `id` int NOT NULL AUTO_INCREMENT,
  `content_id` int NOT NULL,
  `changed_by` int DEFAULT NULL,
  `field_name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `old_value` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `new_value` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `changed_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_content_history_content` (`content_id`),
  KEY `idx_content_history_user` (`changed_by`),
  CONSTRAINT `content_history_changed_by_fkey` FOREIGN KEY (`changed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `content_history_content_id_fkey` FOREIGN KEY (`content_id`) REFERENCES `content` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=1971 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `content_history`
--

LOCK TABLES `content_history` WRITE;
/*!40000 ALTER TABLE `content_history` DISABLE KEYS */;
INSERT INTO `content_history` VALUES (1967,422,NULL,'created',NULL,'Imported from Google Sheets','2026-11-25 04:59:20.712'),(1968,423,NULL,'created',NULL,'Imported from Google Sheets','2026-11-25 05:02:52.664'),(1969,424,1,'created',NULL,'Planned on 2026-11-30','2026-11-25 05:08:33.156'),(1970,425,NULL,'created',NULL,'Imported from Google Sheets','2026-11-25 06:42:35.371');
/*!40000 ALTER TABLE `content_history` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `departments`
--

DROP TABLE IF EXISTS `departments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `departments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `departments_name_key` (`name`)
) ENGINE=InnoDB AUTO_INCREMENT=20 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `departments`
--

LOCK TABLES `departments` WRITE;
/*!40000 ALTER TABLE `departments` DISABLE KEYS */;
INSERT INTO `departments` VALUES (1,'Web Development','Websites, web apps, maintenance','2026-11-10 07:14:02.835','2026-11-10 07:14:02.835'),(2,'SEO','Search engine optimisation','2026-11-10 07:14:02.844','2026-11-10 07:14:02.844'),(3,'SMM','Social media management','2026-11-10 07:14:02.853','2026-11-10 07:14:02.853'),(18,'Designing','Visual design and creative production','2026-11-23 12:20:07.037','2026-11-23 12:20:07.037'),(19,'Cinematographer','Video production and cinematography','2026-11-23 12:20:07.042','2026-11-23 12:20:07.042');
/*!40000 ALTER TABLE `departments` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `notifications`
--

DROP TABLE IF EXISTS `notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `title` varchar(150) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `message` text COLLATE utf8mb4_unicode_ci,
  `type` enum('new_task','task_assigned','reassignment','deadline_approaching','overdue','approval_update','revision_request','production_task','task_completed') COLLATE utf8mb4_unicode_ci NOT NULL,
  `related_task_id` int DEFAULT NULL,
  `related_content_id` int DEFAULT NULL,
  `is_read` tinyint(1) NOT NULL DEFAULT '0',
  `read_at` datetime(3) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `dedupe_key` varchar(120) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `notifications_dedupe_key_key` (`dedupe_key`),
  KEY `idx_notif_user_read` (`user_id`,`is_read`),
  KEY `idx_notif_task` (`related_task_id`),
  KEY `idx_notif_content` (`related_content_id`),
  KEY `idx_notif_created_at` (`created_at`),
  KEY `idx_notif_user_created` (`user_id`,`created_at`),
  CONSTRAINT `notifications_related_content_id_fkey` FOREIGN KEY (`related_content_id`) REFERENCES `content` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `notifications_related_task_id_fkey` FOREIGN KEY (`related_task_id`) REFERENCES `tasks` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `notifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=294 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `notifications`
--

LOCK TABLES `notifications` WRITE;
/*!40000 ALTER TABLE `notifications` DISABLE KEYS */;
/*!40000 ALTER TABLE `notifications` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `project_members`
--

DROP TABLE IF EXISTS `project_members`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `project_members` (
  `id` int NOT NULL AUTO_INCREMENT,
  `project_id` int NOT NULL,
  `user_id` int NOT NULL,
  `role_in_project` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `assigned_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_project_member` (`project_id`,`user_id`),
  KEY `idx_project_members_user` (`user_id`),
  CONSTRAINT `project_members_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `project_members_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=21 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `project_members`
--

LOCK TABLES `project_members` WRITE;
/*!40000 ALTER TABLE `project_members` DISABLE KEYS */;
/*!40000 ALTER TABLE `project_members` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `projects`
--

DROP TABLE IF EXISTS `projects`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `projects` (
  `id` int NOT NULL AUTO_INCREMENT,
  `project_code` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `client_id` int NOT NULL,
  `name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `department_id` int DEFAULT NULL,
  `start_date` date DEFAULT NULL,
  `end_date` date DEFAULT NULL,
  `priority` enum('low','medium','high','urgent') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'medium',
  `status` enum('not_started','in_progress','pending_approval','revision_required','completed','on_hold','cancelled') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'not_started',
  `description` text COLLATE utf8mb4_unicode_ci,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `created_by` int DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  `completed_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `projects_project_code_key` (`project_code`),
  KEY `idx_projects_client` (`client_id`),
  KEY `idx_projects_status` (`status`),
  KEY `idx_projects_department` (`department_id`),
  KEY `idx_projects_created_by` (`created_by`),
  KEY `idx_projects_end_date` (`end_date`),
  KEY `idx_projects_created_at` (`created_at`),
  KEY `idx_projects_updated_at` (`updated_at`),
  CONSTRAINT `projects_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `projects_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `projects_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=20 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `projects`
--

LOCK TABLES `projects` WRITE;
/*!40000 ALTER TABLE `projects` DISABLE KEYS */;
/*!40000 ALTER TABLE `projects` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `revisions`
--

DROP TABLE IF EXISTS `revisions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `revisions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `content_id` int DEFAULT NULL,
  `task_id` int DEFAULT NULL,
  `revision_number` int NOT NULL,
  `feedback` text COLLATE utf8mb4_unicode_ci,
  `submitted_by` int DEFAULT NULL,
  `assigned_to` int DEFAULT NULL,
  `status` enum('open','in_progress','completed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'open',
  `created_date` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  `completion_date` datetime(3) DEFAULT NULL,
  `kind` enum('plan','final') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'final',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_revision` (`content_id`,`task_id`,`revision_number`),
  KEY `idx_revisions_content` (`content_id`),
  KEY `idx_revisions_task` (`task_id`),
  KEY `idx_revisions_assignee_status` (`assigned_to`,`status`),
  KEY `idx_revisions_submitted_by` (`submitted_by`),
  CONSTRAINT `revisions_assigned_to_fkey` FOREIGN KEY (`assigned_to`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `revisions_content_id_fkey` FOREIGN KEY (`content_id`) REFERENCES `content` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `revisions_submitted_by_fkey` FOREIGN KEY (`submitted_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `revisions_task_id_fkey` FOREIGN KEY (`task_id`) REFERENCES `tasks` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=50 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `revisions`
--

LOCK TABLES `revisions` WRITE;
/*!40000 ALTER TABLE `revisions` DISABLE KEYS */;
/*!40000 ALTER TABLE `revisions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `roles`
--

DROP TABLE IF EXISTS `roles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `roles` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `roles_name_key` (`name`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `roles`
--

LOCK TABLES `roles` WRITE;
/*!40000 ALTER TABLE `roles` DISABLE KEYS */;
INSERT INTO `roles` VALUES (1,'admin','Full access to every module and setting','2026-11-10 07:14:02.813','2026-11-10 07:24:40.476'),(2,'employee','Access limited to assigned work','2026-11-10 07:14:02.828','2026-11-10 07:24:40.573'),(3,'department_manager','Department-scoped team and content management','2026-11-20 14:46:54.344','2026-11-20 14:46:54.344');
/*!40000 ALTER TABLE `roles` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `services`
--

DROP TABLE IF EXISTS `services`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `services` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `department_id` int DEFAULT NULL,
  `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `services_name_key` (`name`),
  KEY `idx_services_department` (`department_id`),
  CONSTRAINT `services_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `services`
--

LOCK TABLES `services` WRITE;
/*!40000 ALTER TABLE `services` DISABLE KEYS */;
/*!40000 ALTER TABLE `services` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `task_comments`
--

DROP TABLE IF EXISTS `task_comments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `task_comments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `task_id` int NOT NULL,
  `user_id` int DEFAULT NULL,
  `comment` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_comments_task` (`task_id`),
  KEY `idx_comments_user` (`user_id`),
  CONSTRAINT `task_comments_task_id_fkey` FOREIGN KEY (`task_id`) REFERENCES `tasks` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `task_comments_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=16 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `task_comments`
--

LOCK TABLES `task_comments` WRITE;
/*!40000 ALTER TABLE `task_comments` DISABLE KEYS */;
/*!40000 ALTER TABLE `task_comments` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `task_history`
--

DROP TABLE IF EXISTS `task_history`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `task_history` (
  `id` int NOT NULL AUTO_INCREMENT,
  `task_id` int NOT NULL,
  `changed_by` int DEFAULT NULL,
  `field_name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `old_value` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `new_value` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `changed_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_history_task` (`task_id`),
  KEY `idx_history_user` (`changed_by`),
  KEY `idx_history_changed_at` (`changed_at`),
  CONSTRAINT `task_history_changed_by_fkey` FOREIGN KEY (`changed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `task_history_task_id_fkey` FOREIGN KEY (`task_id`) REFERENCES `tasks` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=528 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `task_history`
--

LOCK TABLES `task_history` WRITE;
/*!40000 ALTER TABLE `task_history` DISABLE KEYS */;
/*!40000 ALTER TABLE `task_history` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `tasks`
--

DROP TABLE IF EXISTS `tasks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tasks` (
  `id` int NOT NULL AUTO_INCREMENT,
  `task_code` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `title` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `client_id` int DEFAULT NULL,
  `project_id` int DEFAULT NULL,
  `department_id` int DEFAULT NULL,
  `assignee_id` int DEFAULT NULL,
  `created_by` int DEFAULT NULL,
  `parent_task_id` int DEFAULT NULL,
  `content_id` int DEFAULT NULL,
  `start_date` date DEFAULT NULL,
  `due_date` date DEFAULT NULL,
  `due_time` time DEFAULT NULL,
  `priority` enum('low','medium','high','urgent') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'medium',
  `status` enum('to_do','in_progress','waiting','pending_approval','revision_required','completed','cancelled') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'to_do',
  `description` text COLLATE utf8mb4_unicode_ci,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  `completed_at` datetime(3) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `tasks_task_code_key` (`task_code`),
  KEY `idx_tasks_assignee_status` (`assignee_id`,`status`),
  KEY `idx_tasks_due` (`due_date`),
  KEY `idx_tasks_client` (`client_id`),
  KEY `idx_tasks_project` (`project_id`),
  KEY `idx_tasks_parent` (`parent_task_id`),
  KEY `idx_tasks_department` (`department_id`),
  KEY `idx_tasks_content` (`content_id`),
  KEY `idx_tasks_created_by` (`created_by`),
  KEY `idx_tasks_status` (`status`),
  KEY `idx_tasks_updated_at` (`updated_at`),
  CONSTRAINT `tasks_assignee_id_fkey` FOREIGN KEY (`assignee_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `tasks_client_id_fkey` FOREIGN KEY (`client_id`) REFERENCES `clients` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `tasks_content_id_fkey` FOREIGN KEY (`content_id`) REFERENCES `content` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `tasks_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `tasks_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `tasks_parent_task_id_fkey` FOREIGN KEY (`parent_task_id`) REFERENCES `tasks` (`id`),
  CONSTRAINT `tasks_project_id_fkey` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3254 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `tasks`
--

LOCK TABLES `tasks` WRITE;
/*!40000 ALTER TABLE `tasks` DISABLE KEYS */;
/*!40000 ALTER TABLE `tasks` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `users`
--

DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `employee_code` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `username` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `mobile` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `password_hash` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `role_id` int NOT NULL,
  `department_id` int DEFAULT NULL,
  `designation` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `profile_image` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `joining_date` date DEFAULT NULL,
  `status` enum('active','inactive') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'active',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `users_username_key` (`username`),
  UNIQUE KEY `users_email_key` (`email`),
  UNIQUE KEY `users_employee_code_key` (`employee_code`),
  KEY `idx_users_role` (`role_id`),
  KEY `idx_users_department` (`department_id`),
  KEY `idx_users_status` (`status`),
  KEY `idx_users_name` (`name`),
  CONSTRAINT `users_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `users_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=243 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `users`
--

LOCK TABLES `users` WRITE;
/*!40000 ALTER TABLE `users` DISABLE KEYS */;
INSERT INTO `users` VALUES (1,'ADM001','System Administrator','admin','admin@sagegfx.local',NULL,'$2a$12$c9qrAOXW4vQ71oRdbFlijejTJUSBVc8gUul7oRvTBlW.0UwFJKokq',1,NULL,'Administrator',NULL,NULL,'active','2026-11-10 07:14:03.225','2026-11-10 07:14:03.225');
/*!40000 ALTER TABLE `users` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping events for database 'sage_crm'
--

--
-- Dumping routines for database 'sage_crm'
--
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-11-25 14:51:59
