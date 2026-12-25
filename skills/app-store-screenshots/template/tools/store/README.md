# Viaduc · Native iPhone capture and review

Run commands from the template root, the directory containing `package.json`. The dual-app recipe creates a local review edition. It never uses an App Store Connect key, publishes a site or uploads an archive.

## Rebuild the supplied edition

The separate source archive contains `Studio/` (this template) and `Captures/` (reviewed inputs). Raw media, edited previews, project-specific icon renders and the original Frameit device images are intentionally excluded from Git.

On macOS use Node and npm, a local Google Chrome installation or Playwright Chromium, and FFmpeg with ffprobe, libx264 and the `-/filter:v` option. This edition was built with Node 26 and FFmpeg 9.0.2. Use a licensed local Frameit device set. By default the renderer looks in `~/.fastlane/frameit/latest`. Set `FRAMEIT_DIR` for another location and `CHROME_PATH` for another Chromium executable.

- `Apple iPhone 17 Pro Max Deep Blue.png` for Letz Park+
- `Apple iPhone 17 Pro Max Cosmic Orange.png` for Elo

Each portrait chassis must be 1470 × 3000 with a transparent 1320 × 2868 display beginning at (75, 66). A missing or misaligned frame stops the run. The native screens are from an iOS Simulator. The metal frame is a separate image.

```sh
npm ci
# Only if Chrome is unavailable
npx playwright install chromium

npm run store:studio -- --inputs ../Captures --check --film
npm run store:studio -- --inputs ../Captures --out ../Edition --film
```

Open `../Edition/Studio.html` directly. Use a fresh output name for every run. Drop `--film` from both commands to omit the cross-app material and the landscape film. The preflight verifies each original against the capture receipt, validates frame geometry, checks for duplicate or empty screens and ties each edit to a particular recording. The renderer measures typography after image and font decoding. It checks outputs, rechecks source hashes and publishes the completed directory in one rename. A failed render leaves prior runs intact.

| File in Edition | Use |
| --- | --- |
| `AppStore/{LetzPark,Elo}/<locale>/` | Five 1320 × 2868 sRGB PNGs per locale without alpha. Letz Park+ has fr-FR, en-US, de-DE and pt-PT. Elo has fr-FR, en-GB and de-DE. |
| `AppStore/Apercus/` | Native screen recordings in French, H.264 High 4.0, 886 × 1920, 30 fps, progressive, target 11 Mbps, silent stereo AAC at 48 kHz. |
| `AppStore/Controles/` and `Montage.json` | Local captions, source names, hashes, edit lengths and measurements. Keep for verification. |
| `AppStore.zip` | The 35 PNGs and two native MP4s, read back with CRC verification. Extract and review before individual upload. |
| `Web/` | First screen in a device frame at three WebP widths per locale. |
| `Studio.html` | Offline review copies with language, icon, scale and playback controls. |
| `Planche-film.jpg`, `Du-parking-au-tram.mp4` | Optional landscape storyboard and 29.5-second film. These contain device frames and animated scenery for the portfolio. |

## Capture a new version

Use a dedicated iPhone 17 Pro Max simulator with Xcode, Maestro in PATH and Java 21. Build both Debug apps for iOS Simulator. The capture job validates the device UDID, model and bundle identifiers before installation. It stops both apps on that simulator, overrides the status bar and switches appearance. At the end it clears the status bar overrides and restores the former appearance. It never erases a simulator or operates a connected phone. Use a clean device without onboarding sheets, personal favourites, prior status bar overrides or an active alternate icon.

To match 24-hour times, run the following once on the dedicated simulator. Define `UDID`, `PARK_APP` and `ELO_APP` first. The two app paths must point to built `.app` directories.

```sh
export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
xcrun simctl bootstatus "$UDID" -b
xcrun simctl spawn "$UDID" defaults write NSGlobalDomain AppleICUForce24HourTime -bool YES
xcrun simctl spawn "$UDID" defaults write NSGlobalDomain AppleLocale -string fr_FR
xcrun simctl shutdown "$UDID"
xcrun simctl bootstatus "$UDID" -b

CAP="$PWD/../NouvellePrise"
mkdir -p "$CAP/Rendus"
capture_park() {
  npm run store:capture -- --app letzpark --sim "$UDID" --bundle "$PARK_APP" "$@"
}
capture_park --locale fr-FR --out "$CAP/parkFR" --record
capture_park --locale en-US --out "$CAP/parkEN"
capture_park --locale de-DE --out "$CAP/parkDE"
capture_park --locale pt-PT --out "$CAP/parkPT"
npm run store:capture -- --app elo --sim "$UDID" --bundle "$ELO_APP" --locale fr-FR --out "$CAP/eloFR" --record
npm run store:capture -- --app elo --sim "$UDID" --bundle "$ELO_APP" --locale en-GB --out "$CAP/eloEN"
npm run store:capture -- --app elo --sim "$UDID" --bundle "$ELO_APP" --locale de-DE --out "$CAP/eloDE"
capture_park --locale fr-FR --out "$CAP/linkFR" --companion "$ELO_APP" --record
```

The final command is optional for the landscape film. It opens Héienhaff, checks the nearby stop in Elo and returns to the parking detail. Only `raw/` and `source.mov` are needed after review. Keep Maestro logs private. If a capture fails, inspect the log, fix the cause and retry in a fresh directory. Ensure real parking data and map tiles finished loading. Native labels should be in the requested language.

Place four square light-mode icon renders in `$CAP/Rendus`. Use the exact names `01-Viaduc-Elo-Light.png`, `01-Viaduc-LetzPark-Light.png`, `02-Signal-Elo-Light.png` and `02-Signal-LetzPark-Light.png`. The first pair is used on the store posters. The selector only changes the review-page icons.

## Review and bind the cuts

Watch each take and identify useful ranges in seconds. The inspector reports long pauses. Timings depend on the machine, network, OS and gestures, so select them for each take. For new input use the following form with your own timings. Each edited recording must run for 15–30 seconds. Set `PARK_CUTS`, `ELO_CUTS` and optionally `LINK_CUTS` to ascending non-overlapping ranges like `2.5-9,11-23.5`.

```sh
for take in parkFR eloFR linkFR
do
  node tools/store/preview.mjs --source "$CAP/$take/source.mov" --inspect
done
npm run store:studio -- --inputs "$CAP" --prepare --park "$PARK_CUTS" --elo "$ELO_CUTS" --link "$LINK_CUTS"
npm run store:studio -- --inputs "$CAP" --check --film
npm run store:studio -- --inputs "$CAP" --out ../NouvelleEdition --film
```

For screenshots and the two native previews only, skip `linkFR`, `--link` and `--film`. The prepare step records frame counts and source SHA-256 values in a new `montage.json`. A replacement recording requires a new selection. The video encoder uses actual presentation timestamps so a long motionless start cannot displace later gestures. A single H.264 encoder worker keeps rate control repeatable. The pipeline decodes the final file to check it. No original audio is carried over. The ZIP preserves capture dates when available. Reproduce on the same fonts, browser and encoder versions for byte comparisons.

## Check a single change

```sh
npm run store:render -- --app elo --locale fr-FR --raw ../Captures/eloFR/raw \
  --icon ../Captures/Rendus/01-Viaduc-Elo-Light.png --out ../EloProof
npm run store:bundle -- --root ../Edition/AppStore --plan tools/store/mobility.json --check
npm run store:gallery -- --root ../Edition/AppStore --icons ../Captures/Rendus --out ../Review.html
```

To render a single native clip, run `node tools/store/preview.mjs --source source.mov --cuts "$ELO_CUTS" --out new-clip.mp4 > report.json`. Its stdout is a JSON receipt. To supply a manually captured physical screen to `store:render`, provide original 1320 × 2868 PNGs in the expected order by filename. Without a capture receipt the renderer records a manual provenance notice. The full studio workflow requires receipts from the capture step.

## Reuse and tests

The editor and this native pipeline can be used separately. Start the interactive editor locally with `npm run dev -- --hostname 127.0.0.1`. Its PNG verification route runs in the local Next server. It validates image type, dimensions and every alpha value before returning opaque sRGB bytes. Export waits for the selected locale, images and fonts. The first error blocks the entire ZIP. A corrected input is retried on the next export.

```sh
npm run test:store
npx tsc --noEmit --incremental false
NEXT_TELEMETRY_DISABLED=1 npm run build
npm run test:editor
```

The browser smoke test starts a temporary loopback server and intercepts project reads and writes. It exercises a corrupt localization, a mid-export failure, retry and the complete two-locale ZIP. Set `TEST_CAPTURE` to a local PNG for a real capture test.

To add another app, start with `decks.mjs` for copy, order and colour and `posters.mjs` for composition. Add its accessibility-driven Maestro flow, locale and bundle mapping in `capture.mjs`. The one-command recipe, gallery, film and input checks under `tools/store` are specific to the mobility pair. Keep other products in their own release plan. Keep raw captures, videos, local paths and device frames outside source control.

## Approval checklist

Review typography, legal rights to assets and map attribution at full size. Verify the supported feature set in the release build. Letz Park+ uses parking data at capture time. Elo uses a clearly labelled Debug timetable. Confirm the final timing service on an attested device, check that the companion is available and replace any demonstration content that would misrepresent the released product. The package is for human review and has no publishing step.

Consult Apple’s [screenshot dimensions](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/), [App Preview specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/app-preview-specifications/) and [review guidelines, section 2.3](https://developer.apple.com/app-store/review/guidelines/) before release.
