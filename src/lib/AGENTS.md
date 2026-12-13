
# src/lib rules

- Kiosk buyer names come from separate tenant-scoped live-sale/customer reads, never cancelled history; dynamic scheme status labels are keyed by apartment and status so the DOM translator cannot reuse a previous apartment's label.

- Both scheme-pin writers use persistSchemePins with their original authenticated/tenant client and check the returned row; kiosk drafts survive refetches while editing and saved pins update the selected block cache, because an empty update must not look successful.

- Server functions that use the service-role client take the company from the caller's stored records and check every request-supplied id against it (helpers in account-guard.server.ts); a role alone never authorises, because roles are global and ids are guessable.
- Staff-account entry points reuse an existing sign-in account only through assertReusableAccount (already an ordinary member of the same company), because typing an email proves nothing about owning it.
- Shared keys (partner webhook, Wappi) come only from env or platform settings and public hooks reject requests without them; never add a literal fallback.
- Print windows escape every stored value with esc from print.ts; uploaded photos pass checkedPhoto (image-bytes.ts) before storage.
- The block card (/construction/$id) lists floor elements from the same scene model the picture is drawn from (block-card.ts) and marks them with the same keys, because a second geometry would let the list and the picture disagree.
- A saved hand mark is also written into the loaded copies of the block card and the construction page (wall-marks-cache.ts), because loaded data survives a page reload for a minute and would otherwise show the marks as they were before the save.
- Construction details separate engineering, delivery and financial records; database guards serialize floor locks and mark updates, because incomplete drawing quantities must never become actual construction quantities or money.
- Floor delivery notes and brigade payouts reach the warehouse, expenses and cash only through database triggers on their own rows (opt-in flag, link ids set by the trigger, never by the caller), so one record makes exactly one accounting entry and its correction or removal reverses it; a posted delivery moves quantities only, money is posted by the payout.
- Stage plan (project_stages.budget) and expenses.stage_id are read apart from the required reads and written only when set, because an older server may lack the columns; spending without a stage is shown on its own line, never spread over stages.
- The distance between buildings comes from siteLayout, the same placement buildScene draws from, so the number and the picture cannot disagree.

- Block placement stores an optional angle in projects.footprint.position; both renderers, mark-pick covers, edges and oriented-building distance use the shared plan rotation, so rotating never changes element identities.
- PDF rebar candidates are extracted locally only from explicit diameter, length units and count, then reviewed before entering the calculator; no drawing dimensions or missing quantities are guessed.

- AI chat photos use one byte-validated, browser-resized image per message in a versioned text envelope under existing tenant/user RLS; decode legacy text unchanged and send only the last two prior images to inference, so hosted and VPS history work without schema divergence or public image URLs.

- The AI mascot is a React/SVG adaptation of the owner’s nine-state HTML; a pure activity resolver drives launcher and chat together, with transient text-response expressions and reduced-motion support, because animations must reflect real work without changing AI transport or implying audio playback.
- Employee welcome voice comes from owner-set profiles.welcome_gender via tenant-checked staff functions, never name inference or editable auth metadata; unknown gender stays silent and rejected/candidate voices stay disabled until the owner approves their samples.
