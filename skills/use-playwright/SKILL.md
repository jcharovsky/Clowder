---
name: clowder-use-playwright
description: Operate browser interfaces through Playwright when the host permits it. Use the supported computer-use tool for native-only surfaces.
---

# Use Playwright

Use the browser and computer-use interfaces permitted by the host. Prefer their Playwright locators for browser work when available. Apply the dedicated Chrome setup below when the host permits launching Playwright and connecting over CDP. Reuse the browser session supplied by the host when it manages browser access. Follow explicit tool or browser requests and host requirements for native actions, sign-in, and manual takeover.

1. Reuse the live Playwright browser when available. Otherwise use `chromium.launchPersistentContext` with `headless: false`, `viewport: null`, and a dedicated profile at `~/Library/Application Support/Codex/Playwright`. Setting `viewport: null` makes the page follow Chrome's actual window on the current display. Omitting it gives Playwright's fixed 1280 × 720 viewport. Apply explicit viewport or screen emulation only for a requested device or test size. Keep the user's regular Chrome profile separate.
2. Open 1 full-screen window on the current display. Use CDP `Browser.getWindowForTarget` and `Browser.setWindowBounds` with `windowState: 'fullscreen'`. Activate the task tab and verify that its page follows the window using `window.innerWidth` and `window.innerHeight`. If a reused window still has a fixed emulated viewport, reopen the dedicated profile with `viewport: null` and verify again. Keep the window open and let the user work elsewhere.
3. Check which tabs are already open in the dedicated window and reuse them for the same app or service. Open another tab only when the task needs a separate page to stay open. Let the user complete sign-in or MFA and verify that each tab reached its authenticated page. Keep authentication in that profile.
4. Drive the tabs through Playwright locators, downloads, screenshots, and video. Keep action timeouts short and preserve the running browser after login. Recheck the page after a timeout before retrying.
5. Use macOS controls for an explicitly requested desktop action or an approved fallback when Playwright cannot reach the surface.
