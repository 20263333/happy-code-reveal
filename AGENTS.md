# Architecture rules

- Contract numbers are scoped per block (project_id), with company scope only as a fallback when no project is known, because the owner wants each block to number from 1; readers, the manual duplicate check, database triggers and the live-sales unique index must share that scope. Contract-number readers exclude cancelled sales and reuse the first free positive number; database triggers release apartments on sale cancellation/deletion and customer cascades only when no live sale remains, so all entry points share lifecycle handling without overwriting historical contract numbers.

- Full-database export_table_sql and export_table_list RPCs are service-role-only; keep browser and PUBLIC execution revoked in Cloud and VPS deployments because exports bypass tenant RLS.

- Company backup and Super Admin trash RPCs compile static SQL branches from the installed schema during migration sync, never execute caller-built SQL at runtime, and retain authenticated role/tenant checks; rerun the sync after backup table schema changes so column lists stay current.

- Keep self-hosted integration schema extensions in deployment-schema.ts instead of editing generated Cloud types; reuse the same authenticated client so session and RLS remain unchanged.

- Website product screenshots use locale-specific immutable asset pointers and labeled fictional demonstration records, never live company data, so presentations remain populated without exposing private information or altering company records.
- Normalize server-signed storage URLs with fixStorageUrl at browser consumption points, including cached kiosk media and print images, because VPS signing may return an internal origin.
- Passport OCR resolves credentials only on the server and prioritizes configured OpenAI credentials by default; explicit provider overrides remain supported so hosted and VPS deployments can select their provider securely.
- VPS scan-credit RPC repair is transactional and server-only, invoked by the migration sync script; preserve balances and lock the company row to prevent concurrent overspending.
- Project listings resolve company identity with the authenticated client and always scope roots/blocks to that company; optional statistics and image failures cannot hide projects, and unavailable statistics are not shown as zero.
- Company AI tools use authenticated owner checks, explicit tenant-scoped queries and an allowlisted module registry; AI writes require durable user-bound confirmation, while apartment batches apply atomically without changing sale snapshots.
- AI service errors share a safe code-based classifier across chat, transcription and scanners; quota/rate-limit denials stop app retries and preserve user input because provider limits are separate from ERP credits and raw error bodies may contain private data.
- Wappi deliveries expand all batch events into a private durable inbox and tenant-scoped transactional CRM processing; recovery runs on subsequent deliveries and outgoing send completion, and callback URLs use the current site origin instead of a fixed project host.
- CRM customer, manager and sale reads are separate tenant-scoped queries so missing VPS foreign-key metadata cannot hide the entire funnel.
- Contract and receipt placeholders share a typed tag registry; document prices use sale snapshots, receipt payment tags stay distinct from the total sale value, and company Word receipt templates reuse protected contract-template storage with a tested server-derived tenant-owner predicate.
- Google sign-in uses the Lovable managed broker only against the Lovable Cloud backend; a self-hosted backend URL uses its own Google provider through the backend client, because the broker path does not exist on the VPS.
- Receipt QR codes are generated locally and embedded before printing; never send receipt payloads to an external QR service, so private data stays local and offline printing works.
- VPS payment-trigger schema prerequisites must be added idempotently before installing the trigger; additive repairs never recalculate historical payment records.
- Block monitoring takes money totals from dashboard_company_stats through the authenticated tenant client and reads area, overdue, expected and daily figures as paged, company-scoped queries with the same eligibility (live sales, confirmed payments); reads run in waves of at most six and failed metrics show as unavailable, so figures match the dashboard, stay within server limits and never alter records.
- Block monitoring lives at /monitoring and inherits dashboard page/module access unless explicitly overridden; separating presentation must not expand existing staff access.
- The monitoring 3D view is a procedural frame generated in a pure model module from real floor counts, apartment counts and stage progress; its month history comes only from recorded stage updates, sales and confirmed receipts, so the picture never shows construction the ERP has no record of.
- The monitoring 3D reads floor counts and stage history separately from money figures and draws every block (one without floors as a named empty plot), because a failed finance read or missing floors must not hide the picture.
- Monitoring loads through a POST server function and every read degrades on its own (failed or malformed rows make only that figure unavailable, logged as [monitoring] without row contents), because a long block list in the address is rejected by the VPS proxy and VPS columns may allow empty values the Cloud schema forbids.
