-- Migration 019: Native Push Notification Device Tokens & Delivery Audit Logs
-- Additive and idempotent. Does NOT modify migrations 001-018 or any existing tables.
--
-- Requirements satisfied:
--   - Multiple Android (FCM) & iOS (APNs via FCM) devices per authenticated user
--   - Unique token deduplication via SHA-256 token_hash (safe key length on MySQL 8 & MariaDB 10.6+)
--   - Device status lifecycle (active / inactive / invalid), registration & last_used timestamps
--   - Event + recipient + device deduplication in push_notification_logs
--   - Foreign keys match existing BIGINT UNSIGNED primary keys (users.id, cities.id)
--
-- Rollback considerations (manual emergency rollback ONLY — do NOT run in production without backup):
--   1. DROP TABLE IF EXISTS push_notification_logs;
--   2. DROP TABLE IF EXISTS user_push_device_tokens;
--   Because these tables are strictly additive, dropping them will NOT affect bookings, users,
--   payments, cancellations, or email notifications.

CREATE TABLE IF NOT EXISTS user_push_device_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  platform ENUM('android', 'ios', 'web') NOT NULL,
  token_hash CHAR(64) NOT NULL,
  device_token VARCHAR(512) NOT NULL,
  device_label VARCHAR(120) NULL,
  app_version VARCHAR(32) NULL,
  status ENUM('active', 'inactive', 'invalid') NOT NULL DEFAULT 'active',
  invalid_reason VARCHAR(160) NULL,
  registered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_updt_token_hash (token_hash),
  INDEX idx_updt_user_status (user_id, status),
  INDEX idx_updt_platform_status (platform, status),
  CONSTRAINT fk_updt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS push_notification_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dedup_key VARCHAR(160) NULL,
  recipient_user_id BIGINT UNSIGNED NULL,
  recipient_role VARCHAR(24) NULL,
  city_id BIGINT UNSIGNED NULL,
  device_token_id BIGINT UNSIGNED NULL,
  platform VARCHAR(16) NULL,
  event_type VARCHAR(64) NOT NULL,
  title VARCHAR(160) NOT NULL,
  body VARCHAR(400) NOT NULL DEFAULT '',
  route VARCHAR(200) NULL,
  provider_message_id VARCHAR(180) NULL,
  status ENUM('queued', 'sent', 'failed', 'invalid_token', 'skipped_unconfigured', 'skipped_disabled', 'skipped_no_device') NOT NULL DEFAULT 'queued',
  last_error VARCHAR(320) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at DATETIME NULL,
  UNIQUE KEY uq_pnl_dedup (dedup_key),
  INDEX idx_pnl_status_created (status, created_at),
  INDEX idx_pnl_event_city (event_type, city_id, created_at),
  INDEX idx_pnl_user_created (recipient_user_id, created_at),
  CONSTRAINT fk_pnl_user FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_pnl_city FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE SET NULL,
  CONSTRAINT fk_pnl_device FOREIGN KEY (device_token_id) REFERENCES user_push_device_tokens(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
