# Architecture rules

- Scheme editing uses a shared zoom/pan surface with SVG screen-matrix inversion for pointer coordinates, so marked corners remain image-relative at every zoom level.

- Construction is a frontend view of existing stages/history; inherit projects access and module gates and use paged tenant reads with separate joins, because presenting construction must not expand staff access.
- The construction page shows money (block totals, site money, stock value) only to people who may already open /expenses, and reads floors, outlines, expenses and stock as separate degrading reads, because the page inherits /projects access and a failed money read must not hide stages.

- All outgoing OSON SMS entry points use the shared archive dispatcher: persist a tenant-scoped pending record before sending and check the result update, because provider calls cannot be rolled back or safely retried after a storage failure.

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
- The monitoring 3D view is a procedural frame generated in a pure model module from real floor counts, apartment counts and stage progress; its month history comes only from recorded stage updates, sales and confirmed receipts, so the picture never shows construction the ERP has no record of. Every block with floors shows its pit (owner's wish); its foundation stays translucent until a pit stage or the frame has progress, and outer walls come only from a masonry-named stage (patterns in block-monitoring.ts).
- The monitoring 3D reads floors and stage history separately from money and draws every block (without floors: a named empty plot), so a failed finance read cannot hide it.
- Monitoring loads through a POST server function and every read degrades on its own (logged as [monitoring] without row contents), because the VPS proxy rejects long addresses and VPS columns may be empty.
- Every 3D view mounts through the draw guard in src/components/3d/draw-guard.tsx, so a browser without 3D shows a note with its cause; monitoring then paints the same model on a 2D canvas (monitoring-flat-model.ts).
- A block's projects.footprint stores its outline and individual wall segments as image-fraction coordinates; recognition never saves, only the company owner confirms through server functions, and monitoring uses a separate degrading read because recognition is approximate and older servers may lack the column. Recognition uses Lovable AI Gateway where configured and the self-hosted OCR provider otherwise, without automatic repeats.
- Google Sheets holds only a rewritten copy of each company's records (one spreadsheet per company, platform-owner account, Super Admin only); the hosted app calls the connector gateway and a self-hosted server goes through the hosted secret-protected relay limited to an allowlist of spreadsheet calls, because the VPS has no connector keys and the ERP database must stay the only source of truth. Values are written RAW so cell text never runs as a formula.
- Monitoring card breakdowns: one extra expense read after the other waves, degrading to a note.
- DEFAULT_STAGES is only previewed; rows are created solely by the stages-panel button, because viewing must not write records.
- Hand marks live in projects.wall_marks ("floor:wall" walls, "floor:mN" frame pieces, "floor:p" plates → date), saved through the caller's client in a degrading read; each kind replaces its own percent.
- VPS nginx gzips app files and JSON via scripts/vps-nginx-gzip.sh on deploy, never text/event-stream (live AI replies).
- Company Word templates are edited in the browser with @eigenpal/docx-editor-react, loaded lazily on /contracts/editor/$kind only and kept out of the persisted query cache; saving reuses the owner-checked upload function after checkTemplateDocx passes, because a template with a broken tag would stop every contract built from it.
