# MV SMS

An accessible Android SMS app that sends long messages as **joined SMS** (like Nokia phones), never as MMS.

## Why
Google Messages and Samsung Messages switch long texts to MMS, which fails on Maldivian networks.
MV SMS always uses `SmsManager.divideMessage` + `sendMultipartTextMessage`, so a long English or
Dhivehi text goes out as one joined SMS. A counter shows how many SMS parts it will take
(English: 160 in one SMS, 153 per part; Dhivehi/emoji: 70, then 67 per part).

## Features
- Conversation list with contact names and photos, unread counts, search
- Chat screen with day headings, Sending / Sent / Delivered / Not sent status
- Copy, forward, delete, try again, details; select several messages or conversations
- Dual SIM: pick the SIM per message (button by the text box), remembered per conversation; default SIM in Settings
- New message to one or many people (each gets their own SMS), contact search and contact picker
- Notifications with Reply and Mark as read; "reply with message" when declining a call
- Opens `sms:` / `smsto:` links and shared text
- TalkBack: every control labelled, one stop per message, actions in the TalkBack actions menu,
  spoken Sent / Delivered / Not sent / new message, day headings as headings; optional vibration
- Dhivehi (Thaana) shown right-to-left automatically; light and dark themes

## Not supported
- Picture and group messages (MMS) are not downloaded or shown. When one arrives, a notification says so.
- Existing group MMS conversations show only their SMS messages.

## Build
Every push to the `sms-app` branch builds a debug APK in GitHub Actions
(workflow "Build SMS app APK"; download the `MV-SMS-debug-apk` artifact).
Locally: `./gradlew assembleDebug` (needs the Android SDK).
