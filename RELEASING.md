# Releasing MV SMS

Test builds: every push to `sms-app` builds a test APK at
https://github.com/naanumv/julud-website/raw/sms-app-apk/MV-SMS.apk. Phones never get these as updates.

Releases: a published version is described by one small public file, `sms/update.json` in naanumv/mns-public, with
its APK as a release of that repository (`sms-1.0.N`), as MNS TTS and NGO Manager are (owner, 2026-12-26). The app reads
that file once a day (if Settings > Updates allows) and when someone taps Check now; it never reads GitHub's releases
list, which allows a shared internet address only 60 checks an hour. Nothing in this repository is published.

## Publishing (only after the owner has tested the build and said "publish")
The owner publishes from the MNS bot: admin panel, MV SMS, "Publish the newest build", with what's new. The bot takes the
APK the newest successful sms-app build made (version 1.0.N, already checked there to be signed with the same key),
puts it in mns-public as release `sms-1.0.N` and writes `sms/update.json` (version, file address, size, SHA-256, notes).
Nothing is rebuilt and nobody uploads a file. Phones then see "Update available", download it inside the app, and MV SMS
installs it only if its fingerprint matches update.json and it is MV SMS signed with the same key.

The website's Netlify builds only from main, so it is not affected.

## The signing key
Every build is signed with the same key, so updates install over the app. The key is kept locked
(AES-256) on the `sms-app-key` branch and opened during the build with the `MV_SMS_KEY_PASS`
repository secret, which only the owner knows. Don't delete that branch or change that secret: a
build that can't open the key stops instead of making a new one.
