# Air Creative Suite

The GitHub Pages site includes AirClip video editing, AirPhoto photo
adjustments, AirAudio trimming and WAV export, and AirDesign poster creation.
The photo, audio and design tools on the suite website are browser apps.
AirStudio is the native Rust Windows launcher included in Setup 1.6.0. Its
PDF action opens and resaves a selected PDF file. Additional native suite
applications are not included yet.

Windows Setup 1.6.0 includes AirStudio and timeline FPS settings from 1 to 240, additional
aspect ratios and export sizes through 8K. High settings can require substantial
time, memory and storage. Frame interpolation is needed to synthesize frames
when slowing footage beyond its recorded frame rate.

AirClip is a local-first video editor. The web app stores clips in the
visitor's browser. The Windows Studio installer and Android APK are published
as GitHub Release assets.

## Website

GitHub Pages publishes the `docs` directory from the `main` branch.
Before publishing, run:

    node scripts/configure-pages.cjs OWNER/REPO

Upload release assets named `AirClip-Windows-Setup.exe` and
`AirClip-Android.apk` to the latest GitHub Release. Use Settings → Pages →
Deploy from a branch → main /docs to publish the website.

After changing any web app files, run `node prepare.cjs` and commit the
updated service worker with the changes. The web app checks for updates when
it reconnects and activates them when the editor is idle.

## Editing

The web editor supports one clip per project, trim, speed, temporal blending,
and 720p or 1080p recording at a requested 30 or 60 fps. Export is silent.
Browser support and actual recording speed vary. iPhone and iPad users can
add the web app to their home screen. Native iOS distribution requires Apple
approval and notarization.

The device check measures preview frame timing and runs a short local
recording. It provides an estimate for this browser. It does not upload data.

## Source

`source/windows` contains the Windows editor and installer sources and
embedded image assets. The installer requires a payload ZIP containing the
editor, uninstaller, source and FFmpeg tools. The Rust sources target
`x86_64-pc-windows-gnullvm` with a Windows resource object built from
`app.rc`. Keep FFmpeg's license with the distributed tools.

`source/android` contains the Android source and build script. The script
requires JDK 21 and Android SDK 35 platform and build tools. It creates a
local test signing key if none is present. Retain the original private key
separately for updates to the existing APK. Never commit signing keys.

The Windows installer is unsigned. Setup 1.4.1 can reinstall over an existing
installation. Save your work before installing. Setup closes running AirClip
processes from the installation folder and may end them if they do not exit
within six seconds. Imported media and saved projects are left in place.
The Android APK is a signed test build.
