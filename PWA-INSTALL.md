# A Day Out There — CJ & Val

The app opens with a personal invitation for Val. Its picnic guide, activity progress, promises, checklists, and personal memory notes work offline after the first visit. The shared Memory Wall needs an internet connection when Supabase is enabled. Until Supabase is configured, pins and small photos stay in a private local preview on the device.

Browsers only allow service workers and app installation from a secure website (HTTPS) or `localhost`; opening `index.html` directly as a file will not install it.

## Install on a phone

1. Put the site files, including `index.html`, `manifest.webmanifest`, `sw.js`, `icon.svg`, `memory-board.css`, `memory-board.js`, and `supabase-config.js`, together on an HTTPS static host.
2. Open the HTTPS address on the phone once while online and let the page finish loading.
3. On Android, use the browser’s **Install app** or **Add to Home screen** option. On iPhone, open the page in Safari, tap **Share**, then **Add to Home Screen**.
4. Open the installed app once while online; its page is then cached for offline use. Activity completion and checklist state stay in that browser on that phone.

The page is static and has no external runtime dependencies. See `SUPABASE-SETUP.md` to connect the shared Memory Wall.
