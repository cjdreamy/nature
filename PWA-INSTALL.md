# A Day Out There — CJ & Val

The app opens with a personal invitation for Val and works offline after its first successful visit. Activity progress, promises, checklists, and memory notes stay in the browser’s local storage on that phone. Browsers only allow service workers and app installation from a secure website (HTTPS) or `localhost`; opening `index.html` directly as a file will not install it.

## Install on a phone

1. Put `index.html`, `manifest.webmanifest`, `sw.js`, and `icon.svg` together on an HTTPS static host.
2. Open the HTTPS address on the phone once while online and let the page finish loading.
3. On Android, use the browser’s **Install app** or **Add to Home screen** option. On iPhone, open the page in Safari, tap **Share**, then **Add to Home Screen**.
4. Open the installed app once while online; its page is then cached for offline use. Activity completion and checklist state stay in that browser on that phone.

The page is static and has no external runtime dependencies.
