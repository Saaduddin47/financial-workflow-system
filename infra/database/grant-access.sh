#!/bin/sh
# Gives the app its own database account. It cannot change tables, or edit the audit log.
set -eu

psql --quiet --set ON_ERROR_STOP=1 --set database="$PGDATABASE" << 'SQL'
\getenv password APP_DB_PASSWORD
SELECT 'CREATE ROLE finance_app LOGIN'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'finance_app') \gexec
ALTER ROLE finance_app PASSWORD :'password';

REVOKE ALL ON DATABASE :"database" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"database" TO finance_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO finance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO finance_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO finance_app;
-- Covers tables of later migrations, where nothing runs this script again.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO finance_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO finance_app;
REVOKE UPDATE, DELETE ON "AuditLog" FROM finance_app;
REVOKE ALL ON "_prisma_migrations" FROM finance_app;
SQL
