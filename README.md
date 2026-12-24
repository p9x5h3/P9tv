# P9TV — Cross-Platform Media Discovery & Streaming

P9TV is a legal, standalone media discovery interface and local media player. P9TV does not host, store, upload, cache, index, or distribute any movies, TV episodes, torrents, video files, or copyrighted streams on any server.

Built for **Windows**, **Android Phones**, and **Android TV** with Firebase Spark authentication, Cloud Firestore cross-device sync, single-use QR pairing, 9 full UI languages, no-login trailers, security-first add-ons, and in-app OTA updates.

---

## Quick Download Links

| Platform | Direct File Name | Short Portal Path |
| --- | --- | --- |
| **Android Phone** | `P9TV-Android-Phone.apk` | `/p9tv-phone.apk` |
| **Android TV** | `P9TV-Android-TV.apk` | `/p9tv-tv.apk` |
| **Windows Installer** | `P9TV-1.0.0-Windows-Setup.exe` | `/p9tv-windows-setup.exe` |
| **Windows Portable** | `P9TV-1.0.0-Windows-Portable.exe` | `/p9tv-windows-portable.exe` |
| **Read Me** | `README.md` | `/readme` |

---

## GitHub Copy-Paste Links

- **Repository Home:**
  `https://github.com/p9x5h3/P9tv`
- **Read Me File:**
  `https://github.com/p9x5h3/P9tv/blob/main/README.md`
- **Releases Page:**
  `https://github.com/p9x5h3/P9tv/releases/latest`
- **GitHub Direct Release Downloads:**
  - Android Phone APK: `https://github.com/p9x5h3/P9tv/releases/latest/download/P9TV-Android-Phone.apk`
  - Android TV APK: `https://github.com/p9x5h3/P9tv/releases/latest/download/P9TV-Android-TV.apk`
  - Windows Setup EXE: `https://github.com/p9x5h3/P9tv/releases/latest/download/P9TV-1.0.0-Windows-Setup.exe`
  - Windows Portable EXE: `https://github.com/p9x5h3/P9tv/releases/latest/download/P9TV-1.0.0-Windows-Portable.exe`
  - In-App Live OTA Bundle: `https://github.com/p9x5h3/P9tv/releases/latest/download/p9tv-live-bundle.json`

---

## Cross-Device Account Sync (Firebase Spark Free Plan)

Accounts, profiles, profile avatars/GIFs, Watch History, Continue Watching, My List, preferences, and add-ons synchronize automatically across **Windows**, **Android Phones**, and **Android TV** via Firebase Authentication + Cloud Firestore (`p9tv-4a279`, 100% free Spark tier — zero billing).

- **Local Env Setup:** Copy `.env.example` to `.env.local` (gitignored) and enter your Firebase Web API key (`VITE_FIREBASE_API_KEY`).
- **Automated GitHub Sync:** Run `npm run sync:github` after verified feature updates to check `.gitignore` secret protection, run tests + production build, commit, and push safely to `origin/main` while preserving repository history.

---

## Google Play Protect & Code Signing (Important Truth)

- **Release Keystore Signing:** Both `P9TV-Android-Phone.apk` and `P9TV-Android-TV.apk` are compiled as signed Release APKs, and matching Android App Bundles (`P9TV-Android-Phone.aab` / `P9TV-Android-TV.aab`) are generated for Google Play Console.
- **Why sideloaded APKs show a Play Protect notice:** Google Play Protect is controlled solely by Google. Any `.apk` downloaded directly from a PC or website outside Google Play Store will prompt Android's **"Unrecognized developer / Install anyway"** check until the `.aab` is uploaded to a registered **Google Play Console** developer account (`https://play.google.com/console`) and reviewed by Google.
- **Sideloading until Play Store publication:** Tap **More details → Install anyway** when installing the APK directly. Never disable Play Protect globally; keep your private keystore (`android/app/p9tv-release.keystore` and `android/keystore.properties`) backed up safely and out of Git.
- **Windows SmartScreen:** Only clears automatically once signed with an EV / Microsoft Trusted Signing certificate.

---

## Push This Project to GitHub

```bash
git init
git add .
git commit -m "Initial P9TV cross-platform release"
git branch -M main
git remote add origin https://github.com/p9x5h3/P9tv.git
git push -u origin main
```

Then upload the 4 binaries from `release/` to **GitHub → Releases → Draft a new release**.

---

## Build Commands

```bash
# Install dependencies
npm install

# Build web app + generate OTA manifest
npm run build

# Build Windows Setup & Portable .exe
npm run electron:build:win

# Sync & build signed Android Phone + TV Release APKs and Play Store AABs
npx cap sync android
cd android
.\gradlew.bat assemblePhoneRelease assembleTvRelease bundlePhoneRelease bundleTvRelease
```
