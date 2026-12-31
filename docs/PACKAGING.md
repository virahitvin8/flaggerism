# Flaggerism packaging

Build the same Vite client for GitHub Pages, Electron and Capacitor. Its relative asset base (`./`) supports a Pages project subdirectory and bundled native assets. Electron serves `dist/` from a local application protocol with an isolated, sandboxed renderer. Capacitor copies the bundle into its native WebView projects. All targets share the application ID `com.flaggerism.app`.

## Package manifest contract

Use Node 22 and the following dependencies in the root `package.json`.

| Scope | Package | Version range |
| --- | --- | --- |
| Runtime | `@capacitor/core` | `^7.0.0` |
| Runtime | `@capacitor/android` | `^7.0.0` |
| Runtime | `@capacitor/ios` | `^7.0.0` |
| Runtime | `electron-updater` | `6.8.11` |
| Development | `@capacitor/cli` | `^7.0.0` |
| Development | `electron` | `^36.0.0` |
| Development | `electron-builder` | `^26.0.0` |
| Development | `vite` | `^6.0.0` |

Retain existing application dependencies. Set `main` to `desktop/main.cjs`, keep `name` as `flaggerism`, and use a numeric `major.minor.patch` version for releases. Keep the package private. The recommended script settings are:

```json
{
  "main": "desktop/main.cjs",
  "scripts": {
    "check": "node scripts/check.mjs",
    "build": "vite build --base=./",
    "desktop": "npm run build && electron .",
    "package:desktop": "npm run build && electron-builder --config desktop/electron-builder.yml --publish never",
    "mobile:sync": "npm run build && cap sync"
  }
}
```

Preserve other scripts. `mobile:sync` expects native directories to have been created first. Commit `package-lock.json` for reproducible CI; the setup action uses `npm ci` when the lockfile exists and `npm install --no-package-lock` otherwise.

## Desktop

```sh
npm install
npm run check
npm run build
npx --no-install electron desktop/main.cjs
npx --no-install electron-builder --config desktop/electron-builder.yml --publish never
```

Run the packaging command on the host OS of the intended artifact. GitHub Actions runs a matrix covering Windows x64 (NSIS installer), Linux x64 (AppImage), macOS Intel and Apple Silicon (DMG and ZIP). Both macOS desktop jobs use the Intel runner pool; Electron Builder cross-packages the Apple Silicon executable and CI verifies its architecture with `lipo`. Native Node dependency rebuilding is disabled because Vite bundles renderer dependencies and the Electron main process uses pure JavaScript. Outputs are written to `release/desktop/`. The macOS bundles are ad-hoc signed and unnotarized. The Windows installer is unsigned. OS trust prompts can apply. The shared brand mark is `public/icon.svg`; `desktop/icon.png` is its 1024-pixel opaque raster for native packaging. Regenerate it after editing the SVG (export at 1024 × 1024 and convert to RGB). Electron grants microphone access to the main application document for audio only. macOS includes the microphone usage description.

## Preview updates

Install `electron-updater` as a production dependency (`npm install --save electron-updater@6.8.11`). The packaged Windows NSIS and Linux AppImage builds check the public `virahitvin8/flaggerism` GitHub Releases feed on startup. Draft releases are invisible to clients. Published prereleases can trigger a dialog linking to the release downloads. The current unsigned Windows installer and AppImage use user-initiated downloads; automatic download and installation are disabled. Ad-hoc signed macOS builds use manual DMG/ZIP installation. A Developer ID signature and notarization with a consistent signing identity are needed for reliable macOS in-app updates.

Keep `latest.yml` (Windows), `latest-linux.yml` (AppImage), and generated `.blockmap` files with the exact binaries produced by the same workflow. Electron Builder generates feed metadata with its explicit GitHub provider and `--publish never`; the Release workflow uploads these matching files to the draft. Production automatic installation requires an authenticated/signing strategy and a separate signed-package test. No GitHub token is embedded in the public application.

## Android

Install JDK 21, Android SDK platform 35 and build tools 35.0.0. On first setup, run:

```sh
npm run build
npx --no-install cap add android
npx --no-install cap sync android
node .github/scripts/android-version.mjs
python3 .github/workflows/prepare-native.py android
cd android
./gradlew assembleDebug
```

The native preparation script requires Python 3 and ImageMagick (`convert`). It adds `RECORD_AUDIO` and applies the shared launcher icon to generated Android resources. Android prompts for microphone permission when recording starts. On Windows use `gradlew.bat assembleDebug`. Skip `cap add android` when `android/` already exists. The output is `android/app/build/outputs/apk/debug/app-debug.apk`. It is signed with the debug keystore and is installable for testing (enable USB debugging for `adb install`). A distribution APK or Play Store AAB requires a persistent signing key and release Gradle configuration. The version script uses the package version for `versionName` and derives a positive, ordered `versionCode` with three decimal digits reserved for minor and patch.

## iOS

Requires a Mac with Xcode 16 or newer and CocoaPods. On first setup:

```sh
npm run build
npx --no-install cap add ios
npx --no-install cap sync ios
python3 .github/workflows/prepare-native.py ios
xcodebuild -workspace ios/App/App.xcworkspace -scheme App \
  -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' \
  -derivedDataPath /tmp/flaggerism-ios \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY='' build
```

The preparation script applies the shared app icon and `NSMicrophoneUsageDescription` to the native project. CI builds the device application on an Intel macOS runner. Skip `cap add ios` when `ios/` already exists. The compiled device app is at `/tmp/flaggerism-ios/Build/Products/Release-iphoneos/App.app`. CI archives it as an unsigned ZIP. Installing on a physical device or distributing through TestFlight requires signing credentials, provisioning and an appropriate Xcode export. Native projects are generated in CI when absent. Commit native projects when customizing platform capabilities, icons or permissions, and update ignore rules accordingly.

## GitHub Actions

| Workflow | Trigger | Output |
| --- | --- | --- |
| `Checks` | Branch push, pull request, manual | Foundation check, desktop syntax, Vite build |
| `Desktop builds` | Manual or release workflow | Four platform/architecture artifact sets |
| `Mobile builds` | Manual or release workflow | Android debug APK and unsigned iOS device app ZIP |
| `GitHub Pages` | Push to `main`, manual | Static site from `dist/` |
| `Release` | Push a `vMAJOR.MINOR.PATCH` tag matching the package version, or manual run on that tag | Draft prerelease with desktop, mobile, web ZIP and updater metadata |
| `Collect preview assets` | Completed native workflow or manual run ID | Missing versioned binaries for an existing matching preview release |

Repository settings after hosting on GitHub:

- Enable Actions and allow the referenced marketplace actions. The workflow uses `GITHUB_TOKEN` with scoped permissions.
- Set Pages **Build and deployment → Source** to **GitHub Actions** and allow deployment to the `github-pages` environment from `main`. If the default branch differs, update `pages.yml` accordingly.
- Use the Actions tab to manually build packages and inspect downloadable artifacts. Tagging creates or updates a draft release only after all packaging jobs pass. Review and publish the draft explicitly when ready. Already-published releases are protected from replacement by the workflow. The collector can recover missing versioned binaries from completed runs; updater metadata is attached by the complete release workflow so files from different builds cannot be mixed.
- No signing credentials are required for the configured development artifacts. Production signing and notarization require separate platform credentials and configuration.

## References

- [Electron Builder 26 auto-update](https://www.electron.build/v26/docs/features/auto-update/)
- [Electron permission handling](https://www.electronjs.org/docs/latest/api/session)
- [Electron protocol API](https://www.electronjs.org/docs/latest/api/protocol/)
- [Electron Builder 26 macOS signing](https://www.electron.build/v26/docs/features/code-signing/code-signing-mac/)
- [Capacitor 7 environment setup](https://next.capacitorjs.com/docs/v7/getting-started/environment-setup)
- [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
