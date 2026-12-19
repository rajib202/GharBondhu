-- =============================================================================
-- GharBondhu Read-Only Pre-Flight & Post-Migration SQL Verification Script
-- Safe to run on staging or production (SELECT / SHOW queries only; ZERO writes).
-- =============================================================================

-- 1. Server version & SQL mode (verify ONLY_FULL_GROUP_BY status)
SELECT VERSION() AS mysql_version, @@sql_mode AS active_sql_mode, @@time_zone AS server_tz;

-- 2. Existing table inventory
SHOW TABLES;

-- 3. Applied migration tracking baseline
SELECT filename, applied_at FROM schema_migrations ORDER BY filename ASC;

-- 4. Legacy location review flags (must be preserved, never guessed)
SELECT 'partner_profiles' AS tbl, COUNT(*) AS needs_review
  FROM partner_profiles WHERE needs_location_review = 1
UNION ALL
SELECT 'properties', COUNT(*) FROM properties WHERE needs_location_review = 1
UNION ALL
SELECT 'bookings', COUNT(*) FROM bookings WHERE needs_location_review = 1;

-- 5. Pre-migration 005 orphan reference audit (non-zero counts cause FK skip)
SELECT 'partner_profiles.city_id' AS fk_column, COUNT(*) AS orphan_count
  FROM partner_profiles t LEFT JOIN cities r ON r.id = t.city_id
  WHERE t.city_id IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'properties.city_id', COUNT(*)
  FROM properties t LEFT JOIN cities r ON r.id = t.city_id
  WHERE t.city_id IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'properties.service_area_id', COUNT(*)
  FROM properties t LEFT JOIN service_areas r ON r.id = t.service_area_id
  WHERE t.service_area_id IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'bookings.city_id', COUNT(*)
  FROM bookings t LEFT JOIN cities r ON r.id = t.city_id
  WHERE t.city_id IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'bookings.service_area_id', COUNT(*)
  FROM bookings t LEFT JOIN service_areas r ON r.id = t.service_area_id
  WHERE t.service_area_id IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'notifications.city_id', COUNT(*)
  FROM notifications t LEFT JOIN cities r ON r.id = t.city_id
  WHERE t.city_id IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'complaints.city_id', COUNT(*)
  FROM complaints t LEFT JOIN cities r ON r.id = t.city_id
  WHERE t.city_id IS NOT NULL AND r.id IS NULL;

-- 6. Seed baseline check (confirm idempotent counts, no duplicate slugs)
SELECT 'services_total' AS metric, COUNT(*) AS val FROM services
UNION ALL SELECT 'services_distinct_slugs', COUNT(DISTINCT slug) FROM services
UNION ALL SELECT 'plans_total', COUNT(*) FROM subscription_plans
UNION ALL SELECT 'cities_active', COUNT(*) FROM cities WHERE is_active = 1
UNION ALL SELECT 'commission_rules_active', COUNT(*) FROM platform_commission_rules WHERE is_active = 1
UNION ALL SELECT 'legacy_partner_commissions', COUNT(*) FROM partner_commissions;

-- 7. Post-migration 005 index & foreign key verification
SELECT table_name, index_name, GROUP_CONCAT(column_name ORDER BY seq_in_index) AS columns_list
FROM information_schema.statistics
WHERE table_schema = DATABASE()
  AND table_name IN ('partner_profiles', 'properties', 'bookings', 'notifications', 'complaints')
  AND index_name IN (
    'idx_partner_profiles_city',
    'idx_properties_city', 'idx_properties_service_area', 'idx_properties_city_customer',
    'idx_bookings_city', 'idx_bookings_service_area', 'idx_bookings_city_status',
    'idx_notifications_city', 'idx_complaints_city'
  )
GROUP BY table_name, index_name
ORDER BY table_name, index_name;

SELECT table_name, constraint_name, column_name, referenced_table_name, referenced_column_name
FROM information_schema.key_column_usage
WHERE table_schema = DATABASE()
  AND constraint_name IN (
    'fk_partner_profiles_city',
    'fk_properties_city', 'fk_properties_service_area',
    'fk_bookings_city', 'fk_bookings_service_area',
    'fk_notifications_city', 'fk_complaints_city'
  )
ORDER BY table_name, constraint_name;
