# Releasing MV SMS

Test builds: every push to `sms-app` builds a test APK at
https://github.com/naanumv/julud-website/raw/sms-app-apk/MV-SMS.apk. Phones never get these as updates.

Releases: only a GitHub Release whose tag starts with `mvsms-v` counts as an update. The app checks
those once a day (if Settings > Updates allows) and when someone taps Check now. Nothing else in this
repository (main, the website, other tags) is touched or read.

## Publishing a release (only after the owner has tested the build and said "publish")
1. Take the tested APK from the `sms-app-apk` branch and read its version name (for example `1.0.57`),
   which the build log also prints.
2. Create a GitHub Release in naanumv/julud-website:
   - Tag: `mvsms-v1.0.57` (the version name after `mvsms-v`), created on the `sms-app` commit that
     built it, never on main.
   - Title: `MV SMS 1.0.57`.
   - Description: what's new, in plain words. The app shows it on the "Update available" screen.
   - Attach the APK named exactly `MV-SMS.apk`.
3. Phones running an older MV SMS see "Update available", download it inside the app, MV SMS checks
   it is MV SMS signed with the same key, and the phone's installer asks the person to install.

A release never installs by itself, and the website's Netlify builds only from main, so it is not affected.

## The signing key
Every build is signed with the same key, so updates install over the app. The key is kept locked
(AES-256) on the `sms-app-key` branch and opened during the build with the `MV_SMS_KEY_PASS`
repository secret, which only the owner knows. Don't delete that branch or change that secret: a
build that can't open the key stops instead of making a new one.
