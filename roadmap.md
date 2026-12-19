# Roadmap

## New Year decoration
- [x] Falling snow without blocking clicks; gold 2026/7 badge immediately before Sales, calendar-based movement ending at Tajikistan midnight. Pause control and reduced-motion support.
- [x] Three date-rule tests pass; signed-in temporary-user browser check with fictional company responses verifies badge before Sales, non-blocking snow, pause/resume, reduced motion, 390px without page overflow and the 2027 switch at Tajikistan midnight. No company data changed.

## Word-style template editor
- [x] «Таҳрир дар барнома» on every template card opens a Word-style editor (menus, fonts, tables, images, page setup, rulers) for the company's own file or the built-in sample; tag panel inserts {{tags}} at the cursor; saving is owner-only and refused when a tag is broken; Word download of the current text. Added the two template fields missing in Cloud (schedule, expense receipt). Signed-in temporary-owner check passed: type → insert tag → save → reload → download → contract filled from the saved file (all 30 original tags kept) → schedule template opens → phone without page overflow → template removed. Temporary company, tariff, profile and file removed. Ten rule tests pass.
- [ ] Editor buttons are in Russian only (no Tajik wording yet); on a phone the page is wider than the screen and scrolls sideways inside the editor. The owner's own Word files with stamps or complex layout were not tried — needs their real template. VPS needs the server update.

## Personalized spoken AI welcome
- [x] Owner selects female/male on employee creation and existing staff cards; protected company-scoped save, profile column with direct-write guard and matching VPS sync. Female/male candidate selection is pure; no name guessing or default gender. Twenty-one tests pass; real temporary-owner female/male save and reload verified, direct self-profile bypass denied, desktop/phone form sends explicit choice (creation RPC simulated); temporary profile/company removed.
- [ ] Approve the new warm female/male samples before activating either voice; rejected original disabled, greeting remains text-only while approval is pending.
- [x] Short «Хуш омадед, [name]!» from the authenticated profile, first given name, once per tab/sign-in; navigation, refresh and token refresh do not repeat it. No extra spoken sentences or changes to access gates.
- [x] Real speech generation/playback and mascot speaking verified with a temporary profile; reload/chat opening do not repeat. Phone autoplay-denial replay uses the same recorded audio; dismissal and no horizontal overflow verified. Sixteen rule/mascot tests pass; build OK. Temporary profile removed.
- [ ] Owner should approve Tajik pronunciation by listening to the sample: transcription did not reliably recognize the short clip, so exact pronunciation is not confirmed.
- [ ] Owner VPS playback remains unverified; requires deployment and configured Lovable AI Gateway access on that server.

## Kiosk apartment status and buyer
- [x] Isolate dynamic status labels from reused translation nodes; add buyer names from tenant-scoped non-cancelled sales to scheme cards, tooltips and chessboard.
- [x] Three buyer-rule tests pass. Browser-only fictional fixtures verify free → sold → installment → reserved → free, buyer changes/removal, red sold badge, reload and phone visibility. Read the ordinary project cards, modal, 3D pick path, external apartment DTO and VPS cancellation functions; isolate the ordinary card's changing status text too. No existing sales or customers were changed.
- [ ] Verify on the owner's VPS — requires their server update; apartment №52 is not present in Cloud.

## Kiosk scheme pin persistence
- [x] Confirmed missing projects.scheme_pins in Cloud and applied the existing additive VPS SQL as a Cloud migration; retained project permissions and tenant filtering.
- [x] Both pin writers verify a returned row; selected-block cache updates on save, editing drafts survive refetches, and switching blocks remounts the editor. The VPS scheme prerequisite now fails loudly rather than continuing after SQL errors.
- [x] Four tests passed; real temporary-company browser save/reopen, another floor, network-failure draft retention and reload passed. Database read-back confirmed saved coordinates; only the sample image signing response was simulated. Temporary records removed.
- [ ] Owner's VPS deployment and reproduction — no authenticated server connection is available here.

## Nine-state AI mascot
- [x] Adapt the uploaded SVG states and connect to real chat activity, preserving existing AI functions.
- [x] Seventeen unit tests passed; temporary-account browser check covered all nine states, image send, simulated microphone/transcription, inactivity/wake, reduced motion and 390px layout with no page errors. Responses were browser-only fictional data; no real company records or model calls were changed. VPS not exercised.

## AI chat images
- [x] Added one JPG/PNG/WebP photo (upload up to 6 MB, locally resized to at most 1 MB), selection/removal, image-only submit, tenant/user-protected history text envelope, and real image parts for the existing model/provider paths. No public storage URL or schema change.
- [x] Fifteen tests passed for image validation/history/model payload and existing AI errors. Temporary-account browser checks at 1280/390px passed for select/remove, image-only payload, sent preview/reload with simulated history, and preserving photo/text after network failure. Real GPT-5.4 vision read the fictional screenshot error (-500 TJS) and suggested a positive amount. Live company-history persistence and the owner’s VPS were not exercised.


## Profile icon and reference-style AI chat
- [x] Icon-only profile, rounded agent launcher and spacious chat; existing history, credits, voice and confirmation actions retained, no unrelated reference features added.
- [x] Temporary-account browser checks passed at 1280/1064/390px: icon-only profile/preferences, launcher, input/send availability, expand/minimize, close/Escape, simulated message/markdown and history clearing. Fictional browser-only responses; no real AI call or company writes. Full lint still reports existing project-wide formatting/type-style findings; build typecheck is clean.

## Two-row department menu
- [x] Left sidebar replaced with departments above their submenus, sharing the existing filtered links and access checks; legacy sidebar renderer retained for the owner's requested rollback.
- [x] Browser check with a temporary signed-in account and fictional browser-only company responses passed: all six departments, overflow links, profile/settings/logout menu, navigation and reload, 1280/1064/390px with no horizontal page overflow. No company rows written.

## Complete the remaining construction controls
- [x] Rotation, PDF rebar review and the previously unchecked stage/expense fields completed and browser-tested; 81 tests pass across seven files.
- [x] Temporary company, blocks, stages, expenses, role, profile and tariff removed after checks.
- [ ] Verify on the owner's structural drawing — requires their PDF, especially for scanned/ambiguous schedules and drawing-specific beam/stair geometry.
- [ ] Deploy on the owner's VPS — deployment scripts include the accounting SQL; no authenticated VPS connection is available here.

## Accounting links, stage plan and building distance
- [x] A floor delivery note can be posted through the warehouse (ticked by default for new notes): one receipt plus one issue to the block with the note's price, corrected and removed together with the note. Signed-in owner check: 5 m³ at 700 → one receipt, one issue, block stock 5; corrected to 6 → still one of each with 6; removed → none left. Existing notes stay unposted.
- [x] A floor payout to a brigade can be posted through expenses and cash (ticked by default): one block expense (category «masters», floor and monolith stage filled in) and one cash-out in the block's register; removing the payout removes both. Signed-in check: 200 → one expense and one cash operation of 200, removed → none.
- [x] Plan / done / spent / left per stage in the block card («Материал» tab), with spending without a stage as its own line; plan amount in the stage form, optional stage in the expense form. Checked signed-in with a 1000 plan and a 200 payout → 800 left. Both fields now clicked through with a temporary owner: stage plan 1200 saved, expense 50 attached to monolith and shown in the block stage table.
- [x] Rebar weight helper in the element form (diameter × length × count). Checked: Ø12 × 6 m × 100 → 0.533 t.
- [x] «Расположение» shows the clear distance to the nearest building by overall size, follows X/Z while typing, and warns when buildings run into each other. Checked: 14 m automatic, 0 at X=14, 2 m overlap warning at X=16.
- [x] Fixed on the way: removing the only receipt of a warehouse item failed with a database error (reproduced with a temporary receipt, fixed, re-run passed).
- [x] 79 tests pass across the touched files; temporary company, blocks, register, tariff and test user rows removed.
- [x] Turning a block by a saved angle on the site (-180 to 180 degrees), including ground, pit, foundation, frame, plates, walls, labels and mark-pick covers in 3D and flat fallback. Distance uses oriented building bounds. Signed-in temporary-owner check: 90 degrees saved and survived reload; mobile controls have no horizontal overflow.
- [x] Local PDF rebar import in the element calculator: explicit diameter / length with units / count → editable source-backed review → confirm → use weight → existing element save. Signed-in check: Ø12 × 6 m × 100 → 0.533 t; unconfirmed rows do not change the element quantity. Scanned drawings and ambiguous table columns are not guessed; verifying the owner's drawing waits on their PDF.
- [ ] Deploy on VPS (scripts/vps-construction-block-sync.sql carries all of the above) — awaiting the owner's server update; not verified there.

## Separate touching 3D blocks
- [x] Reproduced exactly 0 m between neighbouring ground plates; automatic ground/plot separation is now 0.5 m in both grid directions, and saved X/Z placement can bring the ground plates fully together (0 m). Added owner-only saved X/Z placement per block, including blocks without an uploaded scheme, shared by monitoring, construction and the block card. After the 0.5 m refinement, 56 tests passed; a signed-in browser check confirmed the automatic 50 cm view, saved adjoining placement X=0.5/Z=0 after reload, screenshots of both states and no page/console errors. Earlier desktop/phone placement checks also passed. Temporary company, blocks, floors, profile, role and tariff were removed and read back as zero.
- [ ] Deploy separated blocks and placement controls on VPS — awaiting the owner's server update.

## Button audit — construction, block card and monitoring
- [x] Audited construction overview, block navigation, stage/task create/edit/progress/delete and photo upload/delete; block tabs/stages/floors/groups, element quantities/status/read-back/photo, register, delivery CRUD, level lock/unlock, rates and floor payout (600 accrued / 200 paid / 400 balance); monitoring periods/filter/refresh/KPI links/charts/timeline/3D; scheme upload/editor/save/reopen/remove. Temporary owner/company/projects/tariff removed. No page errors. PDF extraction and actual 3D mark picking / mark-all were source-reviewed, not exercised in this audit.
- [x] No button failure requiring app changes was reproduced: initial failed assertions were loading waits or incomplete-volume expectations; rerun confirmed filters, locks and full-volume pay. Finance was exercised in construction journals, not new sales/receipts in monitoring.
- [x] Prepared Tajik explanations for all control groups, read-only links, owner actions and verification limitations; VPS itself remains unverified.
- [ ] Five temporary storage images remain: the authenticated storage deletion returned success but read-back still found the objects, and the temporary owner/company has now been removed; requires privileged storage deletion. No real company records were changed.

## Block card (SuControl «Ход строительства» → block)
- [x] Fixed the block overview card hit area: clicking its body now opens /construction/$id, while floor disclosure and stage editing remain independent. Signed-in temporary-owner checks passed at 1064px and 390px, including keyboard opening and loaded block content; 17 existing tests pass. Test company, block and tariff removed.
- [x] SuControl block page walked read-only with the test account: header totals, Работа / Материал / Оплата tabs, stage chips, level buttons with per-level percent, per-element status with rebar/concrete volumes, materials-and-rates tables, photo report per element, readiness reconciliation (plan vs delivery notes), brigade accruals per floor with rate per m³, payouts, object passport, element register from drawings, material acceptance journal, gallery by floor.
- [x] First delivery: /construction/$id opened from the block card — totals, three tabs, stage chips, floor buttons coloured by readiness, every column / stiffening wall / plate / wall of a floor as a clickable element (owner marks, «mark all»), stage history and photos, expenses by category and by floor, block materials, worker payments, block 3D. Three new tests; signed-in desktop/phone check with temporary records (removed) passed, including mark → reload → unmark.
- [x] Fixed on the way: a mark saved on the construction page or the block card looked lost after an immediate reload, because loaded data is kept for a minute.
- [x] Revisited SuControl block card read-only: work/floor elements, readiness, materials, payments and full object menu. Added saved per-element concrete/rebar, axes/names/notes, three-state status, rebar/concrete photos, floor delivery journal with corrections/deletion, plan/execution/delivery reconciliation, floor rates/brigade accruals/payouts, level names and database-enforced locks. Existing access preserved. Forty-eight tests pass including repeatable VPS SQL, locked writers and staff isolation. Signed-in owner flow passed: volume → work → reload → done → photo → rate → delivery → payout (600 accrued / 200 paid / 400 remaining) → lock → reload; phone overflow zero, no page errors. Temporary records and photo removed.
- [ ] Drawing-specific PDF rebar weight calculations, exact beam/stair geometry and per-element focused 3D — require the owner's structural drawing; only text-bearing PDF mark extraction and editable register are delivered, not automatic weight calculation or drawing-specific geometry.
- [x] Construction deliveries and floor payouts now post to the warehouse and to expenses/cash on request (see «Accounting links» above).
- [ ] Deploy the block card on VPS — awaiting the owner's server update.

## Complete block framing
- [x] Shared monitoring/construction camera fits tall blocks, roof captions and pits around the full model centre; flat fallback no longer starts over-zoomed. Fifty-four tests pass, including 1/16/32-floor projection bounds. Isolated live-browser views of a 24-floor block passed at 1064px, 1810px and 390px in 3D and flat mode, with rotation, wheel zoom and pit/reset checked; no page errors or overflow. No company records changed.
- [ ] Deploy complete block framing on VPS — awaiting the owner's server update.

## Walls recognised from the scheme
- [x] Exterior and interior walls are recognised as separate editable segments and saved inside projects.footprint; 3D and flat views use built concrete grey, work yellow and unbuilt dark grey. Thirty-six tests pass. The owner's uploaded plan was recognised in the signed-in UI (76 walls), one manual wall was added and saved (77 per floor, 308 over four floors), and a fresh mobile read-back passed with no page errors or horizontal overflow. Temporary records were removed.
- [ ] Deploy scheme wall recognition on VPS — awaiting the owner's server update.

## Scheme editor
- [x] Enlarged the scheme dialog to nearly the full screen; added wheel/button/pinch zoom, pan, direct corner marking and zoom-correct corner dragging. Twenty-three tests and desktop/mobile browser checks passed, including touch pinch and tap marking. Recognition was deliberately unavailable in the isolated browser check; saved-outline rules and server code were unchanged.
- [ ] Deploy enlarged scheme editor on VPS — awaiting the owner's server update.

## Construction progress
- [x] Remove the SuControl-inspired repayment page, menu entries and dedicated reads; preserve original payments and construction.
- [x] Add SuControl-inspired construction overview with block filters, stages, existing tasks/photos dialog and recorded history.
- [x] Ten tests and signed-in desktop/mobile checks passed: block/stage/history display, customer schedule, month filtering and opening original project payment tab. No page errors or horizontal page overflow. Temporary company records removed.
- [x] Rebuild «Ход строительства» in the SuControl layout after re-walking it with the test account: title with «Приёмка материалов» and «Галерея» per block, two-column block cards with status badge, progress ring and every stage as a thin bar, block total from recorded expenses, combined 3D of the shown blocks, «Деньги площадки» (expenses by category, by block with share, warehouse stock). Six tests and a signed-in desktop/mobile check with temporary records (cleaned up) passed. Not copied: per-stage volumes (m³, tonnes) and per-stage material/payment split — the ERP does not record expenses against a stage; colours stay Binosoz's own. Gallery was checked only as an empty block.
- [ ] Deploy construction changes and repayment-page removal on VPS — awaiting owner's server update. These are adapted ERP views, not an exact visual copy of SuControl.

## Automatic SMS archive
- [x] Save every outgoing SMS through one checked archive path, including manual/customer receipt sends; four tests pass for success, provider failure and archive failures. Real database write/read and signed-in archive display passed with a simulated provider, without sending external SMS; temporary records removed.
- [ ] Deploy automatic SMS archive on VPS — awaiting the owner's server update; historical unrecorded SMS cannot be reconstructed from the ERP.

## SuControl-inspired improvements — delivered one at a time
- [x] 3D from an uploaded plan (owner chose automatic recognition, free for now): «Схема» button in the monitoring 3D card for the owner, outline recognised from a JPG/PNG plan, corners corrected by dragging, saved per block and drawn per floor; 21 tests and a signed-in browser check with a sample L-shaped plan passed (temporary records cleaned up). PDF and AutoCAD files are not accepted yet.
- [ ] Scheme recognition on the VPS — awaiting deployment; it uses the AI key already configured on that server, not checked there.
- [x] Owner reported /monitoring stopped working: not reproduced with a temporary company (page and 3D opened, records cleaned up); loading hardened so a row without a date or a thrown read leaves only its own figure unavailable and the server log names the failed read; the block list is sent in the request body and a failure in the 3D section no longer hides the figures; seventeen tests and a signed-in browser check passed.
- [x] Owner's screenshot shows the 3D card failing on their server while figures stay visible; not reproduced here with temporary records (cleaned up), so the card now prints the technical reason in small print and a browser without 3D support gets a note instead of an empty box; both browser cases checked.
- [x] Same guard added to the facade 3D of the block page, public page and kiosk (shared wrapper); the note path there was read, not run, because no test model exists.
- [ ] 3D on the owner's computer — cause found from the owner's screenshot: the browser refuses to create a WebGL context ("WebGL unavailable"), unrelated to the uploaded scheme; the card now also prints the browser's own reason. Waits on the owner switching on graphics acceleration or opening the page in another browser/device.
- [x] Keep «Блоки в 3D» visible on /monitoring: floors and stage history load apart from money figures, a block without floors is drawn as a named empty plot, and a browser that cannot draw 3D gets a note; sixteen tests and a signed-in check with temporary records (cleaned up) passed. SuControl was walked section by section and reported to the owner.
- [ ] Confirm the 3D on the owner's own account after the server update — awaiting the owner's deployment and a screenshot if it is still missing.
- [x] Rebuild «Блоки в 3D» after a second, closer review of SuControl: frame model with slabs, columns and core walls per real floor, built parts solid, floor in work orange, future floors translucent, floor numbers and block names, month slider with play that replays sales, receipts and recorded stage progress; fourteen tests and signed-in desktop/mobile checks passed with temporary records cleaned up.
- [x] Rebuild /monitoring in the SuControl layout: day/week chips, five summary cards, per-block table with area and overdue, cashflow chart with balance, expected receipts, sales and receipts histograms, procedural 3D of blocks; twelve tests and signed-in desktop/mobile checks passed with temporary records cleaned up.
- Not copied from SuControl monitoring: partner shares, concrete volume per month, the real building outline and PLATFORM.TJ change log — no matching records in the ERP yet.
- [x] Move monitoring to /monitoring with menu navigation and the existing ЖК/block filter; dashboard access preserved, twelve tests and signed-in desktop/mobile checks passed with temporary records cleaned up.
- [x] First delivery: all-block monitoring on the dashboard, construction progress and monthly confirmed receipts/expenses using existing ERP records only; seven tests and signed-in desktop/mobile checks passed.
- [ ] Install monitoring page on VPS — awaiting the owner's server deployment.
- Next deliveries: connect work execution to recorded costs; daily comparisons; construction history in 3D; apartment plans in printed documents. These are follow-up stages, not claims of completed functionality.

- [x] Озод кардани рақами шартнома ва хона баъди ҳазфи муштарӣ ё қатъи шартнома; санҷишҳои база ва ҳар ду амал дар ҳисоби ҷудогона гузаштанд
- [ ] Навсозии озодкунии хона ва рақами шартнома дар VPS — интизори иҷрои фармони навсозӣ аз ҷониби соҳиб

- [x] Ислоҳи се амали интихобшудаи нусхабардорӣ ва барқароркунӣ бе фармонҳои динамикӣ; ZIP ва барқароркунии лоиҳаҳо бо ҳисоби санҷишӣ санҷида шуданд, маълумоти намунавӣ пок шуд

- [x] Ислоҳи ду иҷозати интихобшудаи содироти база; ду санҷиши иҷозат гузашт ва скан ислоҳро тасдиқ кард
- [ ] Татбиқи ҳифзи содирот, нусхабардорӣ ва барқароркунии база дар VPS — интизори иҷрои навсозии сервер аз ҷониби соҳиб

- [x] Ислоҳи хатогиҳои намоиш дар бартер, шартнома, огоҳиномаҳо ва танзимоти Telegram/WhatsApp; 54 санҷиш гузашт, build OK ва саҳифаи даромад бе хатои намоиш кушода шуд

- [x] Илова кардани ҳамаи 22 теги фиристодашуда ба шартномаҳо ва чекҳо
- [x] Илова кардани шаблони DOCX-и чек; боргузорӣ, нигоҳдорӣ ва зеркашии чеки пуршуда бо ҳисоби соҳиби санҷишӣ

- [x] Ислоҳи хатогии RLS ҳангоми захираи шаблон ва боркунии файли DOCX-и шартнома (server function + admin storage/db + RLS policies)
- [ ] Иҷрои навсозӣ дар VPS ва санҷиши захираи шартнома ва боркунии .docx — интизори иҷрои фармон аз ҷониби соҳиби сервер

- [x] Такмили диалоги «Блоки нав»: интихоби ихтиёрии ошёнаи мағоза (агар 1 бошад квартираҳо аз ошёнаи 2 ҳисоб мешаванд) ва воридкунии худкори масоҳати хонаҳо барои ҳамаи ошёнаҳо
- [ ] Навсозии VPS ва санҷиши сохтани блоку масоҳатҳо дар сервер — интизори иҷрои фармон аз ҷониби соҳиби сервер

- [x] Ислоҳи CRM ва қабулшавии паёмҳои Wappi ба ширкати дуруст
- [x] Санҷиши паём → муштарӣ → чат → воронка бо ҳисоби соҳиби санҷишӣ ва омода кардани фармони VPS
- [ ] Навсозии VPS ва иваз кардани суроғаи қабул дар Wappi — интизори соҳиби сервер

- [x] Шарҳи бехатари AI HTTP 429, қатъи такрори худкори маҳдудият/маблағ ва нигоҳ доштани паёми корбар; 27 санҷиш, ҷавоби воқеии ёрдамчӣ ва ду ҳолати нокомии намунавӣ санҷида шуданд
- [ ] Санҷиши сабаби 429 дар VPS — интизори навсозӣ ва натиҷаи санҷиши соҳиби сервер

- [x] Васеъ кардани ёрдамчии AI: қисматҳои ширкат, ҳисоботи моҳона, рақамгузорӣ ва масоҳати хонаҳо
- [x] Тасдиқи тағйироти AI ва ҷудокунии қатъии ширкатҳо; 24 санҷиш ва ҳисобот/тасдиқ/бекоркунӣ дар ҳисоби соҳиби санҷишӣ
- [ ] Насб ва санҷиши ёрдамчии AI дар VPS — интизори иҷрои фармони навсозӣ аз ҷониби соҳиби сервер

- [x] Ислоҳи бор шудани рӯйхати лоиҳаҳо («Не удалось загрузить проекты») ва санҷиши иловаи лоиҳа бо ҳисоби соҳиби санҷишӣ
- [x] Омода кардани фармони навсозии VPS барои лоиҳаҳо
- [ ] Санҷиши рӯйхати лоиҳаҳо дар VPS — интизори иҷрои фармони навсозӣ аз ҷониби соҳиби сервер

- [x] Омода кардани таъмири consume_scan_credit барои VPS ва санҷидани ҳисобкунии кредит бе тағйири бақияҳо
- [ ] Иҷрои таъмир ва санҷиши паспорт дар VPS — интизори иҷрои фармон аз ҷониби соҳиби сервер

- [x] Ислоҳи ҳаракати уфуқӣ ва ҷойгиршавии тасвирҳо дар вебсайти телефон, санҷиши RU/TG/EN

- [x] Аксҳои вебсайт ва логотипро ба файли дохилии барнома гузарондан, то дар VPS бидуни хизматрасонии Lovable кушода шаванд
- [x] Иҷозати хондани «Суратҳои сайт»-ро дар базаи VPS ҳамоҳанг кардан
- [x] Иваз кардани аксҳои холии вебсайт бо аксҳои пур аз маълумоти намунавӣ дар RU/TG/EN ва санҷидани намоиши онҳо

- [x] Навсозии худкори 5-сонияро фаъол ва намоён кардан
- [x] Ҳисобҳои вазнини дашбордро дар сервер ҷамъбаст кардан
- [x] Дархостҳои рассрочка ва тақсимоти шариконро сабуктар кардан
- [x] Дастрасии умумии binosoz.tj-ро дар телефон ва планшет санҷидан
- [x] Танзимоти намунавии VPS-ро бо HTTPS ва суроғаи дохилии база мувофиқ кардан
- [x] Синхронизатсияи 3-сонияи маблағи карточкаи «Шарики фурӯш»-ро барқарор кардан
- [x] Синхронизатсияи 3-сонияро аз браузер ба раванди доимии VPS гузарондан
- [x] Тарифҳо, дархости сайт ва намоиши он дар Super Admin
- [x] Вебсайти бисёрзабона (RU/TG/EN) бо аниматсияҳо ва модулҳои намоишӣ
- [x] Истифодабарандагони Binosoz.tj дар вебсайт (аз Super Admin)
- [x] Build-и VPS-ро дуруст кардан (vite.config.vps.ts) — node-adapter кор мекунад
- [x] Барномаро дар VPS deploy кардан (роҳнамо: docs/vps-deploy-guide.md)
- [x] Фиристодан ва намоиши чеки обунаро тавассути санҷиши серверӣ ислоҳ кардан
- [x] Намоиши фаврии лоиҳаи навсохташударо дар рӯйхати лоиҳаҳо ислоҳ кардан
- [x] Пайвастҳои база ва ҳуқуқҳои блок, ошёна, фурӯш ва пардохтро дар VPS барқарор кардан
- [x] Ҳангоми сохтани блок ошёнаҳо ва хонаҳоро аз рӯи шумораи воридшуда худкор сохтан
- [x] Пайвастшавӣ ва ташхиси сканери паспортро дар VPS ислоҳ кардан
- [x] Ҷудокунии қатъии маълумоти ҳар ширкат дар тамоми барнома ва базаи VPS

## Google Sheets copy per company
- [x] Built: one spreadsheet per company in the app owner's Google (customers incl. passport/address, contracts, payments, expenses, warehouse stock/receipts/issues), Super Admin tab «Google Sheets» with per-company and all-company refresh, nightly refresh hook, relay for the self-hosted server; five layout/relay tests pass.
- [ ] First real spreadsheet — blocked: Google answered 403 "The caller does not have permission" when creating a spreadsheet through the connected account (connection itself verifies, scopes are listed as granted). Waits on the owner checking that this Google account can create spreadsheets, or connecting another account. The admin tab was not exercised in a browser because of this.
- [ ] Publish the hosted app (the self-hosted server reaches Google through it) and deploy the VPS — waits on the owner.

## 3D like SuControl
- [x] Owner sent a SuControl screenshot: every wall drawn on its own (outer walls with a window, then corridor and between-flat walls), laid wall by wall from the masonry stage with a «Стены: done / total» counter; basement as a storey of windowed walls; pit without earthen sides — dark ground plate with an opening and a dark slab at the pit floor. 28 tests pass; 3D checked in an isolated browser view (whole site, pit from above and below). Block cards on «Ход строительства» made compact (three per row on wide screens) — not viewed in a browser.
- [x] Owner chose marking each wall by hand: «Отметить стены» in the 3D of «Ход строительства» (company owner only), click a wall to mark/unmark, saved per block with the date; the first mark keeps the walls the masonry percent had laid; monitoring shows the same marks and replays them by month. Works in the flat fallback too. 29 tests pass; clicking checked in an isolated browser view in 3D and flat. Saving with a real signed-in owner was not exercised.
- [ ] Deploy wall marking on VPS (adds projects.wall_marks through the schema sync) — awaiting the owner's server update. Staff other than the owner cannot mark walls yet.
- [x] Add basement retaining walls, a floor following the block outline, and a localized basement label in the shared 3D model and flat fallback. Future basements stay translucent; no extra above-ground floors or database records are added. Twenty-eight tests pass; above/below pit focus, uploaded outline and wheel zoom checked in an isolated browser view on desktop and mobile with no page errors. VPS awaits the owner's deployment.
- [x] Pit and foundation below ground, outer walls rising with the masonry stage, automatic turning with a stop button, deep zoom to the cursor (3D and the flat fallback); checked in a browser with sample blocks.
- [x] Rebuilt the pit after a fresh SuControl comparison: wide sloping earthen sides instead of vertical boxes, separate footing pads and ground beams instead of a solid orange slab, and a «Котлован» focus button that chooses the least-built visible excavation. Wheel zoom, reset, the flat fallback and a 390px touch viewport were browser-checked without page errors or horizontal overflow; 23 model tests pass.
- [x] Pit redone again to match SuControl as actually seen: one thin green ground plate with an opening over each pit, a light straight-sided see-through tub under it, nothing solid beneath, free orbit under the ground, a wheel that keeps flying forward instead of stalling near the target, and a three-step button (pit from above, pit from below, whole site). The flat fallback also turns under the ground and has the same three-step button. Browser-checked in 3D and the flat fallback; 23 model tests pass.
- [ ] Deploy the redesigned pit and pit zoom on VPS — awaiting the owner's server update.
- [x] Owner said the pit had vanished: it was a pale flat rectangle and absent for blocks with no progress. Now every block with floors stands in an earthen pit with sloping sides, wider than the building; foundation translucent until recorded. Browser-checked in 3D and the flat fallback and on /monitoring and /construction with temporary records (removed).

## Monitoring cards and standard stages
- [x] «Потрачено на стройку» and «Остаток в кассе» open a breakdown on hover/focus (balance card also on tap): expenses by category, received minus spent with partner payouts apart; follows the day/week chips. Signed-in browser check with temporary records (removed).
- [x] Block card previews the nine standard stages (Котлован … Благоустройство) when a block has none; «Изменить этапы» offers one button that creates them. Checked signed-in: created for one block, the other kept the preview.
- [ ] Deploy these on VPS — awaiting the owner's server update. Not copied from SuControl: per-stage volumes and material/payment split, and balance lines for transfers the ERP does not record.
