# AirClip Android 1.3

Install AirClip-Android-1.3.apk on an Android phone or tablet running Android 8.0
or later. Android may ask you to allow installation from the app you use to
open the APK. This is a locally signed test build.

Project home stores projects on the device. Create a project, import a video,
adjust its trim and speed, select 1080p or 720p and 30 or 60 fps, then export
an MP4 to a location you choose. Long-press a project on home to remove its
project settings. The original video is kept.

Slow motion uses blended frames. Device support for video decoding and
1080p/60 encoding varies. AAC audio is copied at 1x when available. Other
speeds export video only. Android currently edits one video per project and
does not include the desktop timeline, effects or optical-flow rendering.
Projects reference the original files through Android's document picker.

The test signing key must be retained for updates signed with the same key.
Keep airclip-test-key.jks private. Its test password is documented in build.ps1.
To rebuild, supply the Android SDK 35 platform, Windows build tools 35 and
JDK 21 to build.ps1 using -ToolsRoot pointing to the matching tools layout.
