
# src/lib rules

- Server functions that use the service-role client take the company from the caller's stored records and check every request-supplied id against it (helpers in account-guard.server.ts); a role alone never authorises, because roles are global and ids are guessable.
- Staff-account entry points reuse an existing sign-in account only through assertReusableAccount (already an ordinary member of the same company), because typing an email proves nothing about owning it.
- Shared keys (partner webhook, Wappi) come only from env or platform settings and public hooks reject requests without them; never add a literal fallback.
- Print windows escape every stored value with esc from print.ts; uploaded photos pass checkedPhoto (image-bytes.ts) before storage.
