# MV SMS

An accessible Android messages app that sends long texts as **joined SMS** (like Nokia phones), never as MMS.
Pictures, videos, files and voice messages go as MMS only when you attach them.

## Why
Google Messages and Samsung Messages switch long texts to MMS, which fails on Maldivian networks.
MV SMS always sends text with `SmsManager.divideMessage` + `sendMultipartTextMessage`, so a long English or
Dhivehi text goes out as one joined SMS. A counter shows how many SMS parts it takes
(English: 160 in one SMS, 153 per part; Dhivehi and emoji: 70, then 67 per part).

## Features
- Conversations with contact names and photos, unread counts, pinned chats
- Chat screen with day headings and Sending / Sent / Delivered / Not sent
- Reply, copy, share, forward, delete, try again, details; select several messages or chats
- Search across every chat (opens the chat at the message), and search inside a chat with next / previous
- Two SIMs: choose per message, remembered per chat; default SIM in Settings
- New message to one or many people; saved groups with "Delivered to 5 of 8" counts
- MMS: pictures (made smaller to fit), videos, files, voice messages; receiving and group MMS chats
- Share to MV SMS or open with it: text, links, TXT, Word (.docx), OpenDocument (.odt)
- Notifications with Reply, Mark as read and Copy code; "reply with a message" when declining a call
- Quick replies, one-time code copy, open links and call numbers found in messages
- Accessibility: see ACCESSIBILITY-AUDIT.md (TalkBack, large text, high contrast, text size, vibration, Switch Access)
- Requirements and their status: see REQUIREMENTS-CHECKLIST.md

## Not possible
- RCS chat: Android doesn't let other apps send it.
- Old Word (.doc), RTF and PDF files are not read.

## Build
Every push to the `sms-app` branch runs the unit tests and Android Lint and builds a debug APK in GitHub Actions.
The APK is put alone on the `sms-app-apk` branch:
https://github.com/naanumv/julud-website/raw/sms-app-apk/MV-SMS.apk

Locally: `./gradlew testDebugUnitTest assembleDebug` (needs the Android SDK).
