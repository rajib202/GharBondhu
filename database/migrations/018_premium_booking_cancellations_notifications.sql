-- =============================================================================
-- GharBondhu Migration 018:
--   Premium Booking Payments, Cancellation Policies & Liabilities,
--   Provider Inability Audit, and Configurable SMTP Email Notifications
-- Compatible with MySQL 8.0+ / MariaDB 10.6+
-- Strictly additive & idempotent. Does NOT execute DROP TABLE or reset data.
-- =============================================================================

-- 1. Extend cancellation_policy_rules with fee_type, city_id, service_id, free_window_hours
SET @has_cpr := (
  SELECT COUNT(*) FROM information_schema.tables
  WHERE table_schema = DATABASE() AND table_name = 'cancellation_policy_rules'
);

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'cancellation_policy_rules' AND column_name = 'fee_type');
SET @sql := IF(@has_cpr = 1 AND @c = 0, "ALTER TABLE cancellation_policy_rules ADD COLUMN fee_type ENUM('percent', 'flat') NOT NULL DEFAULT 'percent' AFTER min_hours_before", 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'cancellation_policy_rules' AND column_name = 'city_id');
SET @sql := IF(@has_cpr = 1 AND @c = 0, 'ALTER TABLE cancellation_policy_rules ADD COLUMN city_id BIGINT UNSIGNED NULL AFTER applies_to_status', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'cancellation_policy_rules' AND column_name = 'service_id');
SET @sql := IF(@has_cpr = 1 AND @c = 0, 'ALTER TABLE cancellation_policy_rules ADD COLUMN service_id BIGINT UNSIGNED NULL AFTER city_id', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'cancellation_policy_rules' AND column_name = 'free_window_hours');
SET @sql := IF(@has_cpr = 1 AND @c = 0, 'ALTER TABLE cancellation_policy_rules ADD COLUMN free_window_hours SMALLINT UNSIGNED NOT NULL DEFAULT 6 AFTER min_hours_before', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @idx := (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'cancellation_policy_rules' AND index_name = 'idx_cpr_scope');
SET @sql := IF(@has_cpr = 1 AND @idx = 0, 'ALTER TABLE cancellation_policy_rules ADD INDEX idx_cpr_scope (is_active, city_id, service_id, applies_to_status, priority)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Payment & Minimum Advance Policy Rules (configurable by Super Admin)
CREATE TABLE IF NOT EXISTS payment_policy_rules (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  rule_key VARCHAR(64) NOT NULL,
  name VARCHAR(140) NOT NULL,
  city_id BIGINT UNSIGNED NULL,
  service_id BIGINT UNSIGNED NULL,
  advance_type ENUM('none', 'flat', 'percent') NOT NULL DEFAULT 'none',
  advance_value DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  advance_compulsory TINYINT(1) NOT NULL DEFAULT 0,
  pay_on_site_allowed TINYINT(1) NOT NULL DEFAULT 1,
  upi_manual_allowed TINYINT(1) NOT NULL DEFAULT 1,
  online_allowed TINYINT(1) NOT NULL DEFAULT 0,
  platform_fee_flat DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  platform_fee_percent DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  description VARCHAR(360) NOT NULL DEFAULT '',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  priority INT NOT NULL DEFAULT 100,
  updated_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ppr_key (rule_key),
  INDEX idx_ppr_scope (is_active, city_id, service_id, priority),
  CONSTRAINT fk_ppr_city FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE SET NULL,
  CONSTRAINT fk_ppr_service FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE SET NULL,
  CONSTRAINT fk_ppr_updater FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO payment_policy_rules
  (rule_key, name, city_id, service_id, advance_type, advance_value, advance_compulsory, pay_on_site_allowed, upi_manual_allowed, online_allowed, platform_fee_flat, platform_fee_percent, description, is_active, priority)
VALUES
  ('default_global', 'Standard Marketplace Checkout', NULL, NULL, 'none', 0.00, 0, 1, 1, 0, 0.00, 0.00, 'Customers may pay on site after inspection/completion or pay via manual UPI QR.', 1, 100);

-- 3. Extend bookings with payment, idempotency & cancellation audit snapshots
SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'idempotency_key');
SET @sql := IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN idempotency_key VARCHAR(80) NULL AFTER booking_code', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @idx := (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'bookings' AND index_name = 'uq_bookings_customer_idem');
SET @sql := IF(@idx = 0, 'ALTER TABLE bookings ADD UNIQUE KEY uq_bookings_customer_idem (customer_id, idempotency_key)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'selected_payment_method');
SET @sql := IF(@c = 0, "ALTER TABLE bookings ADD COLUMN selected_payment_method ENUM('upi_manual', 'cash', 'online') NOT NULL DEFAULT 'cash' AFTER pricing_type", 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'payment_status');
SET @sql := IF(@c = 0, "ALTER TABLE bookings ADD COLUMN payment_status ENUM('unpaid', 'pending', 'partially_paid', 'paid', 'payment_verification_pending', 'failed', 'refund_pending', 'partially_refunded', 'refunded') NOT NULL DEFAULT 'unpaid' AFTER selected_payment_method", 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'minimum_advance_amount');
SET @sql := IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN minimum_advance_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER payment_status', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'advance_paid_amount');
SET @sql := IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN advance_paid_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER minimum_advance_amount', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'remaining_payable_amount');
SET @sql := IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN remaining_payable_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER advance_paid_amount', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'platform_fee_amount');
SET @sql := IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN platform_fee_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER remaining_payable_amount', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'cancellation_reason_code');
SET @sql := IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN cancellation_reason_code VARCHAR(64) NULL AFTER unresolved_reason', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'cancellation_reason_text');
SET @sql := IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN cancellation_reason_text VARCHAR(500) NULL AFTER cancellation_reason_code', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'cancelled_by_user_id');
SET @sql := IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN cancelled_by_user_id BIGINT UNSIGNED NULL AFTER cancellation_reason_text', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'cancelled_by_role');
SET @sql := IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN cancelled_by_role VARCHAR(24) NULL AFTER cancelled_by_user_id', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'cancellation_fee_amount');
SET @sql := IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN cancellation_fee_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER cancelled_by_role', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bookings' AND column_name = 'refundable_amount');
SET @sql := IF(@c = 0, 'ALTER TABLE bookings ADD COLUMN refundable_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER cancellation_fee_amount', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. Structured Booking Cancellation Events (customer, provider inability-to-fulfil, admin)
CREATE TABLE IF NOT EXISTS booking_cancellation_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT UNSIGNED NOT NULL,
  actor_user_id BIGINT UNSIGNED NOT NULL,
  actor_role ENUM('customer', 'partner', 'city_admin', 'admin') NOT NULL,
  cancellation_type ENUM('customer_cancel', 'provider_unable', 'admin_cancel') NOT NULL,
  reason_code VARCHAR(64) NOT NULL,
  reason_label VARCHAR(160) NOT NULL,
  reason_text VARCHAR(500) NOT NULL DEFAULT '',
  rule_name VARCHAR(140) NOT NULL DEFAULT '',
  fee_applied DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  refund_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  liability_created DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  was_paid TINYINT(1) NOT NULL DEFAULT 0,
  idempotency_key VARCHAR(100) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_bce_idempotency (idempotency_key),
  INDEX idx_bce_booking (booking_id, created_at),
  INDEX idx_bce_type (cancellation_type, created_at),
  CONSTRAINT fk_bce_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
  CONSTRAINT fk_bce_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Unpaid Customer Cancellation Liabilities (clear settlement & waiver workflow)
CREATE TABLE IF NOT EXISTS customer_cancellation_liabilities (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  city_id BIGINT UNSIGNED NULL,
  amount DECIMAL(10,2) NOT NULL,
  paid_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  reason_code VARCHAR(64) NOT NULL,
  reason_text VARCHAR(500) NOT NULL DEFAULT '',
  status ENUM('outstanding', 'invoiced', 'paid', 'waived', 'disputed') NOT NULL DEFAULT 'outstanding',
  invoice_id BIGINT UNSIGNED NULL,
  payment_reference VARCHAR(120) NULL,
  waiver_reason VARCHAR(360) NULL,
  waived_by BIGINT UNSIGNED NULL,
  waived_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ccl_booking (booking_id),
  INDEX idx_ccl_customer_status (customer_id, status),
  INDEX idx_ccl_city_status (city_id, status),
  CONSTRAINT fk_ccl_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ccl_customer FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ccl_city FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE SET NULL,
  CONSTRAINT fk_ccl_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE SET NULL,
  CONSTRAINT fk_ccl_waiver FOREIGN KEY (waived_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Super Admin Configurable Email / SMTP Settings & Preferences & Audit Logs
CREATE TABLE IF NOT EXISTS email_notification_settings (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  smtp_enabled TINYINT(1) NOT NULL DEFAULT 0,
  smtp_host VARCHAR(180) NOT NULL DEFAULT '',
  smtp_port SMALLINT UNSIGNED NOT NULL DEFAULT 587,
  smtp_secure TINYINT(1) NOT NULL DEFAULT 0,
  smtp_user VARCHAR(180) NOT NULL DEFAULT '',
  smtp_pass_enc TEXT NULL,
  from_email VARCHAR(180) NOT NULL DEFAULT '',
  from_name VARCHAR(140) NOT NULL DEFAULT 'GharBondhu Notifications',
  events_json JSON NULL,
  updated_by BIGINT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ens_updater FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO email_notification_settings
  (id, smtp_enabled, smtp_host, smtp_port, smtp_secure, smtp_user, from_email, from_name)
VALUES
  (1, 0, '', 587, 0, '', '', 'GharBondhu Notifications');

CREATE TABLE IF NOT EXISTS user_notification_preferences (
  user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  email_enabled TINYINT(1) NOT NULL DEFAULT 1,
  in_app_enabled TINYINT(1) NOT NULL DEFAULT 1,
  event_overrides_json JSON NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_unp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_notification_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dedup_key VARCHAR(120) NULL,
  recipient_user_id BIGINT UNSIGNED NULL,
  recipient_email VARCHAR(180) NOT NULL,
  recipient_role VARCHAR(24) NULL,
  city_id BIGINT UNSIGNED NULL,
  event_type VARCHAR(64) NOT NULL,
  subject VARCHAR(240) NOT NULL,
  body_preview VARCHAR(360) NOT NULL DEFAULT '',
  status ENUM('queued', 'sent', 'failed', 'skipped_disabled', 'skipped_unconfigured') NOT NULL DEFAULT 'queued',
  attempt_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  last_error VARCHAR(360) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at DATETIME NULL,
  UNIQUE KEY uq_enl_dedup (dedup_key),
  INDEX idx_enl_status_created (status, created_at),
  INDEX idx_enl_event_city (event_type, city_id, created_at),
  CONSTRAINT fk_enl_user FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_enl_city FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
