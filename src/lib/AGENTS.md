
# src/lib rules

- Server functions that use the service-role client take the company from the caller's stored records and check every request-supplied id against it (helpers in account-guard.server.ts); a role alone never authorises, because roles are global and ids are guessable.
- Staff-account entry points reuse an existing sign-in account only through assertReusableAccount (already an ordinary member of the same company), because typing an email proves nothing about owning it.
- Shared keys (partner webhook, Wappi) come only from env or platform settings and public hooks reject requests without them; never add a literal fallback.
- Print windows escape every stored value with esc from print.ts; uploaded photos pass checkedPhoto (image-bytes.ts) before storage.
- The block card (/construction/$id) lists floor elements from the same scene model the picture is drawn from (block-card.ts) and marks them with the same keys, because a second geometry would let the list and the picture disagree.
- A saved hand mark is also written into the loaded copies of the block card and the construction page (wall-marks-cache.ts), because loaded data survives a page reload for a minute and would otherwise show the marks as they were before the save.
- Construction details separate engineering, delivery and financial records; database guards serialize floor locks and mark updates, because incomplete drawing quantities must never become actual construction quantities or money.
