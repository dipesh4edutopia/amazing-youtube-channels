# Channel Atlas

An Expo / React Native app for Android, iOS, and web, built from the supplied **Master Youtube Map.zip**. Browse the original map as nested folders, search across channel names and map paths, bookmark channels, and create nested personal folders. One channel can belong to several personal folders. Folders can be renamed or deleted; deleting folders retains bookmarks.

## Run

Requires a current Node.js LTS release (Node 24 is used in this workspace) and npm (or pnpm).

```sh
npm install
npm start
```

Use `npm run android`, `npm run ios` (macOS simulator), or `npm run web`. This project uses **Expo SDK 58**, matching Expo Go for SDK 58 from https://expo.dev/go. Start it in Expo Go using `npx expo start --go --lan`; the phone and computer must share Wi-Fi. `npm run export:web` creates a standalone web bundle in `dist/`. A pnpm lockfile is included for reproducible `pnpm install --frozen-lockfile` installs.

On this Windows workspace, dependencies are already installed. Run `./Start-App.ps1` for the web preview or `./Start-App.ps1 -Platform lan` for a QR code to connect a compatible Expo Go client. The script also supports `-Platform android`. It uses the available Node runtime directly, so npm does not need to be on PATH here.

## Data and persistence

- `data/catalog.json` is the bundled, offline, read-only channel database. No API key, account, or server is required.
- The import contains **29,798 distinct records**, **30,513 channel listings**, and **498 folders** including the map root. Branch counts include repeated listings. Source labels and hierarchy are retained; slashes in labels remain part of those labels.
- Channel URLs are normalized to HTTPS. Repeated URLs share bookmarks across all map locations. Aliases are searchable. Legacy vanity paths are retained, without claiming that old channels are still active.
- There are **380 unresolved source link occurrences** (mostly malformed rating-like links such as `http://B+`). Those entries remain in their original folder and can be bookmarked. Their action explicitly searches YouTube by name instead of inventing a channel URL. Details are in `data/import-report.json`.
- Personal folders and bookmarks persist through AsyncStorage on the device (browser storage on web). They do not sync between devices; removing app data or browser storage removes the library. Save failures are visible and retryable. A failed initial load never overwrites the existing library.
- YouTube opens externally and requires a connection. The app does not fetch thumbnails, subscriber counts, or videos.
- FreeMind text, rich content, and links are treated as data. The importer does not execute map content or extract archive paths; DTDs and entities are rejected.

## Reimport and validate

```sh
python scripts/import_mindmap.py "path/to/Master Youtube Map.zip"
# A .mm source path is also supported.
npm run typecheck
npm test
python -m unittest discover -s tests -p "test_*.py"
npm run export:web
```

The source map and HTML export are preserved in `data/` for reference; the runtime only imports `catalog.json`. Reimporting changes catalog IDs when original hierarchy locations change, but valid-channel bookmark IDs are derived from normalized URLs. Personal folders remain independent of the source hierarchy.

The interface uses a red-and-white palette, platform fonts, accessible labeled controls, safe-area insets, Android back navigation, and virtualized channel lists. Large screens expose a topic sidebar; phones use bottom tabs. No animation is required to operate the app.

The previous generated SDK 54 Android project is archived in `artifacts/native-sdk54/android`. It is not used by Expo Go. Generate fresh native projects for SDK 58 before attempting a standalone native build.

## Account integration

The app now includes email sign-in, registration, Google sign-in for native builds, guest access, a profile screen, password reset by email code, add/change password, and sign-out on one or all devices. It follows the supplied shared Flask/Supabase API contract at `https://healthscan-backend-oq6u.onrender.com`.

Copy `.env.example` to `.env` to override public settings. The default app key is **channel_atlas**. No backend secrets belong in the app.

Before production use:

1. Register `channel_atlas` in the shared Supabase `public.apps` table using `scripts/register_channel_atlas.sql`. This repository has no Supabase admin credentials, so that SQL has not been executed here. The eight registered apps listed in the guides do not include Channel Atlas; confirm registration in your backend.
2. For Android Google sign-in, register `com.channelatlas.app` and the relevant debug/upload/Play signing SHA-1 certificates in Google Cloud project `338063855829`. The supplied Web Client ID is configured; no Google client secret or Firebase file is needed.
3. For iOS Google sign-in, configure the actual iOS client ID in `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`. `app.config.ts` derives its reversed URL scheme and applies the Google plugin only when that client exists. It does not fabricate an iOS credential. Android autolinking works without that iOS-only plugin.
4. Generate a fresh development/release build for native Google sign-in. **Expo Go supports email and guest access, but cannot load the Google native module**. The Google action explains this and is disabled there. Web currently supports email and guest access only.

Native sessions are stored in Expo SecureStore; web sessions use origin-local browser storage. Access and rotated refresh tokens are saved together. Concurrent expiry requests share a single refresh, and authenticated calls retry once on expired authorization. Passwords are never persisted. Session restore validates `/me`; transient failures keep saved credentials for a retry. Signing out preserves local libraries. Each account has a separate on-device library, and the original guest library key is retained. **Authentication does not add cloud bookmark sync.**

Validation includes `tests/auth.test.ts` (API contracts, refresh races, storage failures) and `tests/auth-ui.cjs` (screens against a mocked API; no real users or emails created). Latest UI results and screenshots are in `artifacts/auth/`. Run browser suites against a current web export, set `QA_URL`, and supply the provisioned Playwright package through `PLAYWRIGHT_MODULE` if it is not installed in the project. Live checks are limited to backend health and browser CORS preflight; real Google consent, email delivery, native-device runtime and production account registration require your configured accounts/devices.

## Signed Android App Bundle

Run `./Build-Aab.ps1 -VersionCode 1` to build the first Play Store release. For each later upload, pass a larger version code, such as `./Build-Aab.ps1 -VersionCode 2`. The script stages the current source under `C:\Temp\channel-atlas-aab`, installs dependencies with short hoisted paths, generates Android files and runs `:app:bundleRelease`. This avoids the long native dependency paths that caused the earlier Windows build failure.

The upload key and password are private files in `.signing/`, excluded from Git. Back up `.signing/channel-atlas-upload-key-backup.zip` securely and retain it for future updates. The build script requires that existing key instead of silently generating a replacement. Only the signed `.aab` in `artifacts/releases/` should be uploaded to Play Console. The `.pem` certificate and fingerprint text are public and can be used to register the upload certificate with Google Cloud. Play-installed Google sign-in also needs the separate Play app-signing certificate from Play Console.
