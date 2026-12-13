# Component rules

- Shared dialog, alert, drawer and sheet content defaults to viewport-bounded vertical scrolling; custom full-height views may retain inner scrolling, so long forms stay reachable on short screens.
- Kiosk scheme fullscreen targets only the scheme viewport, fits the image by its natural aspect ratio and retains a fixed-screen fallback when the native API is denied; exit controls and Escape restore the inline view without remounting pins.
