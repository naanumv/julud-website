# Releasing MV SMS

Test builds: every push to `sms-app` builds a test APK at
https://github.com/naanumv/julud-website/raw/sms-app-apk/MV-SMS.apk. Phones never get these as updates.

Releases: only a GitHub Release whose tag starts with `mvsms-v` counts as an update. The app checks
those once a day (if Settings > Updates allows) and when someone taps Check now. Nothing else in this
repository (main, the website, other tags) is touched or read.

## Publishing a release (only after the owner has tested the build and said "publish")
Nobody uploads an APK. A tag starts `.github/workflows/release.yml`, which takes the APK the tested build already made,
checks its version and signer, and makes the GitHub Release the app reads.

1. Find the tested build: the newest successful "Build SMS app APK" run on `sms-app`. Its run number N gives the version
   `1.0.N`; its commit is the one to tag.
2. Start publishing in one of two ways:
   - A Claude session (sessions may push branches but not tags): a branch `sms-publish` made from `sms-app`, with a file
     `PUBLISH.txt` whose first line is the version and the lines after it what's new (the app shows it on the "Update
     available" screen):
     ```
     git fetch origin sms-app
     git checkout -B sms-publish origin/sms-app
     printf '1.0.N\nWhat is new, in plain words\n' > PUBLISH.txt
     git add PUBLISH.txt && git commit -m "Publish MV SMS 1.0.N"
     git push -f origin sms-publish
     ```
   - Anyone who may push tags, or the MNS bot (admin panel, MV SMS, "Publish the newest build"): an annotated tag
     `mvsms-v1.0.N` on build N's commit, its message being what's new:
     ```
     git tag -a mvsms-v1.0.N <commit> -m "What's new, in plain words"
     git push origin mvsms-v1.0.N
     ```
3. The "Publish MV SMS" run makes the release in about a minute. If the version or commit is wrong, or it is already
   published, the run stops and nothing is published. (The tag way: delete a wrong tag with
   `git push origin :refs/tags/mvsms-v1.0.N` before tagging again.)
4. Phones running an older MV SMS see "Update available", download it inside the app, MV SMS checks it is MV SMS
   signed with the same key, and the phone's installer asks the person to install.

A release never installs by itself, and the website's Netlify builds only from main, so it is not affected. The tag goes
on an `sms-app` commit, never on main.

## The signing key
Every build is signed with the same key, so updates install over the app. The key is kept locked
(AES-256) on the `sms-app-key` branch and opened during the build with the `MV_SMS_KEY_PASS`
repository secret, which only the owner knows. Don't delete that branch or change that secret: a
build that can't open the key stops instead of making a new one.
