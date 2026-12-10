
# scripts rules

- vps-security-hardening.sql mirrors the hosted security migration and stays the last step of apply-migrations-vps.sh, because earlier sync scripts re-grant every public function; server-only RPCs stay revoked from browser roles and role lookups answer only about the caller.
