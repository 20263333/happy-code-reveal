# Component rules

- Shared dialog, alert, drawer and sheet content defaults to viewport-bounded vertical scrolling; custom full-height views may retain inner scrolling, so long forms stay reachable on short screens.
- Kiosk scheme fullscreen targets only the scheme viewport, fits the image by its natural aspect ratio and retains a fixed-screen fallback when the native API is denied; exit controls and Escape restore the inline view without remounting pins.
- AI welcome reads only the authenticated user's stored name; a tab-scoped sign-in marker prevents navigation, reload and token-refresh repeats. Playback denial exposes replay of the same audio, never another generation; greeting failures must not block entry.
