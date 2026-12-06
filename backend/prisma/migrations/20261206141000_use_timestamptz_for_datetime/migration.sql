-- ==============================================================================
-- Migración idempotente: convertir columnas TIMESTAMP(3) sin zona horaria a
-- TIMESTAMPTZ(6) interpretando los valores existentes como UTC.
-- Permite que clientes SQL (Supabase, pgAdmin, DBeaver) y sesiones configuradas
-- con TIMEZONE = 'America/Argentina/Buenos_Aires' muestren los horarios en UTC-3
-- manteniendo intacto el instante UTC almacenado por Prisma.
-- ==============================================================================

DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT *
    FROM (
      VALUES
        ('users', 'self_control_enabled_at'),
        ('users', 'deactivation_requested_at'),
        ('users', 'created_at'),
        ('users', 'updated_at'),
        ('devices', 'last_seen_at'),
        ('devices', 'created_at'),
        ('devices', 'updated_at'),
        ('device_pairings', 'expires_at'),
        ('device_pairings', 'created_at'),
        ('protection_configs', 'updated_at'),
        ('device_status', 'last_heartbeat_at'),
        ('blocklists', 'created_at'),
        ('blocklists', 'updated_at'),
        ('allowed_sites', 'created_at'),
        ('allowed_sites', 'updated_at'),
        ('blocklist_domains', 'created_at'),
        ('blocklist_apps', 'created_at'),
        ('blocklist_apps', 'updated_at'),
        ('blocked_events', 'blocked_at'),
        ('security_events', 'occurred_at'),
        ('security_events', 'read_at'),
        ('audit_logs', 'created_at'),
        ('pasatiempo_sessions', 'completed_at'),
        ('pasatiempo_sessions', 'created_at'),
        ('pasatiempo_sessions', 'updated_at'),
        ('app_usage_snapshots', 'updated_at'),
        ('app_usage_snapshots', 'created_at'),
        ('anti_uninstall_codes', 'expires_at'),
        ('anti_uninstall_codes', 'created_at')
    ) AS cols(table_name, column_name)
  LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = rec.table_name
        AND column_name = rec.column_name
        AND data_type = 'timestamp without time zone'
    ) THEN
      EXECUTE format(
        'ALTER TABLE "public".%I ALTER COLUMN %I TYPE TIMESTAMPTZ(6) USING %I AT TIME ZONE ''UTC''',
        rec.table_name,
        rec.column_name,
        rec.column_name
      );
    END IF;
  END LOOP;
END $$;
