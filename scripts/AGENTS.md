
# scripts rules

- vps-security-hardening.sql mirrors the hosted security migration and stays the last step of apply-migrations-vps.sh, because earlier sync scripts re-grant every public function; server-only RPCs stay revoked from browser roles and role lookups answer only about the caller.
- VPS deploys build into dist, copy the result to a release folder under releases.local and switch through scripts/vps-switch-release.sh (health-checked helper process on the backup port behind the nginx upstream, graceful stop of the old one); never delete or rebuild the folder the live process serves, because customers are working during updates. Earlier hashed client files are carried into the new release and the page reloads once on a missing chunk.
