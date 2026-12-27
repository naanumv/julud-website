# MV SMS: requirements checklist

Every requirement Naanu gave (voice call, 25 Dec 2026), with where it is in the code and how it was checked.

**Checked** means: the code is written, the app builds, and automatic tests or Android Lint cover it where they can.
**Phone test** means: it can only be proven on a real phone with a SIM (sending, receiving, carrier behaviour, TalkBack speech).
Nothing here has been run on a real phone yet.

| # | Requirement | Status | Where / how |
|---|---|---|---|
| 1 | Long texts go as joined SMS, never turned into MMS | Checked; phone test | `SmsSender` always uses `divideMessage` + `sendMultipartTextMessage`. Text without attachments never goes to the MMS code (`ConversationActivity.send`, `ComposeActivity.sendNow`, `GroupActivity.send`). |
| 2 | English and Dhivehi, with a part counter | Checked; phone test | `SegmentCounter` uses Android's own count (160/153 English, 70/67 Dhivehi and emoji); spoken when a new part starts. Thaana shows right-to-left (`textDirection=firstStrong`). |
| 3 | Works as the default SMS app | Checked; phone test | SMS_DELIVER and WAP_PUSH receivers, send-to activity, "reply with message" service, role request on first start and in Settings. |
| 4 | Conversations (chats) list and chat screen | Checked; phone test | `MainActivity`, `ConversationActivity`, day headings, unread counts, contact names and photos. |
| 5 | Delete messages and conversations | Checked; phone test | Message options, selection mode, conversation actions; asks first; explains when not default app. |
| 6 | Copy | Checked | Message options, TalkBack actions, selection (several at once). |
| 7 | Forward | Checked | Opens New message with the text; selection forwards several. |
| 8 | Reply | Checked | Puts a short quote at the start of the box (SMS has no threaded replies, said when added). |
| 9 | Share | Checked | Android share sheet with the message text; selection shares several. |
| 10 | Two SIMs: choose per message, default SIM | Checked; phone test | SIM button by the text box (only with 2 SIMs). Saved per person ("Always for Ali" or "Just this message"), also changeable in the chat profile; Settings > Default SIM for everyone else. |
| 11 | Contacts: names, photos, open contact, pick from contacts | Checked; phone test | `Contacts`, contact picker, Open contact / Add to contacts. |
| 12 | Send to several people at once | Checked; phone test | New message takes many numbers; each gets their own SMS. |
| 13 | Saved groups; one message to the whole group | Checked; phone test | `GroupsActivity`, `GroupEditActivity`, `GroupActivity`, `Groups` store. |
| 14 | Group delivery status (how many got it) | Checked; phone test | "Delivered to 5 of 8 · 2 waiting · 1 not sent", per-person list, Try again for those who failed, spoken when more arrive. Needs delivery reports on. |
| 15 | Messages from short numbers and sender names (banks, services) | Checked; phone test | Stored and shown like any other; sender names get a note that replies aren't possible, and no Call button. |
| 16 | Search all messages, showing which conversation holds the words | Checked; phone test | `SearchActivity`: names, numbers and message words (SMS and MMS text); opens the chat at the message. |
| 17 | Search inside a chat with next/previous | Checked | Search bar in the chat, matches marked, "Match 2 of 5" spoken with the message. |
| 18 | Appear in Share and Open with for text, links, TXT and documents | Checked; phone test | Share: text, links, TXT, Word .docx, OpenDocument .odt, several files. Open with: TXT, .docx, .odt. Old Word .doc, RTF and PDF are not read (said in the app). |
| 19 | Warn before a very long message | Checked | Over 10 SMS parts asks first, with the part count. |
| 20 | MMS: send pictures, videos, files | Checked (encoding tested); phone test | Attach button; pictures made smaller to fit the network's limit; `Pdu` writes MMS; `MmsTransport` sends through the phone's MMS service. |
| 21 | MMS: receive and show | Checked (decoding tested); phone test | Downloads automatically; pictures shown in the chat, voice messages play, files open. Failed downloads explain why and offer Try again. |
| 22 | Voice messages | Checked; phone test | Record / Stop / Play / Attach, up to 3 minutes, spoken and vibrated at each step. |
| 23 | Group MMS chats | Checked; phone test | Shown as one group conversation; replies go to everyone as MMS (note shown). |
| 24 | RCS | Not possible | Android does not let other apps send RCS. |
| 25 | Notifications with reply | Checked; phone test | Reply, Mark as read, Copy code (for one-time codes); group conversations named. |
| 26 | Accessible for everyone, premium look | Checked; phone test | See ACCESSIBILITY-AUDIT.md. |
| 27 | Smart features | Checked | Quick replies (editable), one-time code copy, pinned chats, open link / call number found in a message, try again, details. |
| 28 | Clean code, nothing unused | Checked | Lint run on every build; unused strings checked; no leftover code. |
| 29 | Build, test, installable APK | Checked | GitHub Actions runs unit tests, Android Lint, and builds the APK on every push; same signing key between builds. |
| 30 | Select all on the top bar, "N unread messages" | Checked | Selection bar in chats and the list; turns into Unselect all. |
| 31 | Sent, delivered, failed on chats and messages | Checked; phone test | Icon and colour, spoken first: "You, delivered: ...". |
| 32 | Retry for each person in a group, or for all | Checked; phone test | Tap a person who didn't get it, or Try again for N people. |
| 33 | Filters: All, Unread, Groups, Business and services, Unknown numbers | Checked; phone test | One "Filter chats" drop-down (changed after his phone test), each choice with its count; Select all and bulk actions inside a filter. |
| 34 | In-app contact list with ticks, Add button for a typed number | Checked; phone test | `ContactPickerActivity`; keyboard Done also adds. |
| 35 | Copy code and Open link buttons | Checked; phone test | Under the message and on the chat row; Copy code, Open link and Copy link also in message options. Other apps' code autofill isn't blocked: the app never aborts the incoming SMS broadcast. |
| 36 | App icon badge with exact unread count | Checked; phone test | Every unread message counts, old ones included: each chat's notification carries its count, and unread messages with no notification (from before MV SMS, or swiped away) are added up in one quiet "unread messages" notification. Spam and Off chats left out. Works by itself, with no setting. Some launchers show only a dot. |
| 37 | Animations | Checked | Screens rise in, chats fade in; skipped when Remove animations is on. |
| 38 | SIM per person in group sends | Checked; phone test | Each person's message goes from their saved SIM, or pick one SIM for the whole send; the delivery list says which SIM. |
| 39 | Notification settings, Telegram style | Checked; phone test | Settings > Notifications: Personal chats and Service messages (group chats follow Personal), each with its own sound (phone's own sound screen) and Exceptions (own sound, silent, off; add and remove). |
| 40 | Chat profile with Call | Checked; phone test | Tap the chat name: Call (from the saved SIM on Android 11+), contact, this chat's notifications, saved SIM; groups list each person. |
| 41 | Read new messages aloud | Checked; phone test | Off by default. Who sent it, or with the message; always or only with the screen off. Quiet on silent/vibrate, calls, Do Not Disturb, silent chats. |
| 42 | Settings organised in sections | Checked | Sending and SIMs, Notifications, Reading aloud, Text and display. |
| 44 | Mark chats read or unread | Checked; phone test | Selection (one or many) and the chat's actions; More > Select unread chats, then Mark as read. In a chat: Mark as unread from here, which goes back to the list. |
| 45 | Jump to first unread and to newest | Checked; phone test | A chat with unread messages opens at the first unread one, under an "Unread messages" line (a heading for TalkBack), with TalkBack focus on that message. The floating button says "Jump to newest" when reading further up it says "Jump to newest", or "3 new messages" when more arrive. |
| 46 | Which SIM each message used | Checked; phone test | With two SIMs: "SIM 1 (Dhiraagu)" under each message, said as "Received on ..." or "Sent from ..."; notifications say which SIM it came to. |
| 47 | Message counts in the chat profile | Checked | "245 messages: 120 sent, 125 received" at the top of the profile. |
| 43 | About MNS Technologies | Checked | Settings > About MNS Technologies and the main screen's More menu; the approved text, Telegram contact and the app version. |
| 48 | MV SMS sounds | Checked; phone test | Coral is the default for personal chats, Nightfall for service messages; on Android 10 and later both are also in the phone's sound picker by name. |
| 49 | Receiving checked end to end | Checked; phone test | Each SMS (long ones joined) saved once, retried once if the phone's store is busy; MMS notices handled once even if the network repeats them; delivery reports never shown as messages. |
| 50 | Spam only by your choice | Checked; phone test | Nothing is filtered automatically. Move to Spam (chat list, chat menu, selection) or Block number (profile); a Spam filter appears once something is there; no notifications for those chats; messages kept; Not spam / Unblock brings them back; contacts get a clear warning first. Settings > Spam and blocked: on/off switch and the list. Other apps' code autofill is not affected. |
| 51 | Welcome screen | Checked; phone test | First launch only: logo grows in, three highlights glide up, Get started (then the default-app question). Static when Remove animations is on; TalkBack reads the title first. |
| 52 | About: Telegram contact | Checked | "Contact us on Telegram: @Mns_technologies_bot", Open in Telegram and Copy buttons. |
| 53 | Long messages | Checked | No length or part limit in MV SMS. The counter shows parts and characters left; above 10 parts it asks first, then still sends joined SMS, never MMS. Very long messages depend on the network. |
| 54 | Signing key kept | Checked | Builds never make a new key; each build checks its APK has the same signer as the published one (same SHA-256 today) before publishing. Owner chose a locked copy: the key is saved locked (AES-256) on the sms-app-key branch, opened in each build with the owner's MV_SMS_KEY_PASS secret. |
| 55 | Updates from inside the app | Checked; phone test | Only releases tagged `mvsms-v...` count. Daily check (online, battery not low) with an on/off switch, Check now, this version, what's new; in-app download with progress; checked to be MV SMS with the same signer; the phone's installer asks. Guides through "Install unknown apps" once. See RELEASING.md. |
| 56 | Chat list shows at once when the app opens | Checked; phone test | A saved copy of the list shows first; the fresh read from the phone replaces it a moment later, and new messages update it as they arrive. Kept in the app's private storage, not backed up. |
| 57 | Mark read on many chats at once stays quick | Checked; phone test | Hundreds of chats marked read in a few database calls; the app icon is recounted once. |
| 58 | Drafts kept in each chat | Checked; phone test | Text left in a chat's box is saved on the phone (survives closing and restarting), comes back when the chat opens, and is cleared once sent. The chat list shows "Draft:" first, in the accent colour, and TalkBack says it. |
| 59 | Scheduled sending, on time | Checked; phone test | Long-press Send (TalkBack: double tap and hold) or More options > Schedule message, then day and time. One exact alarm (works in Doze; permission granted at install). Set again after restart, time change and update; if the phone was off, it sends on start-up and says it went late. Send now, change time, edit or cancel from the chat; the list row shows "Scheduled for…", a countdown that ticks only while on screen (TalkBack reads it when focused, never each second), Send now and Cancel (asks first). Text only, not attachments. |
| 60 | Quick replies for one chat | Checked; phone test | Set in the chat's profile (add, edit, move up or down, delete, also as TalkBack actions). Shown first under "For this chat", then "For every chat". |
| 61 | Sounds inside the app | Checked; phone test | Drift when Send is tapped; Lift when a message arrives in the chat that is open, and then no notification or notification sound plays, so a message makes one sound. Quiet on silent or vibrate, and for chats set to Silent or Off. His picks (Dec 26). |
| 62 | Archive chats | Checked; phone test | Archive from a chat's TalkBack actions or from selection (many at once). Hidden from the main list, never deleted. An "Archived, N chats" button at the top opens them; Back returns. A new message (sent or received) brings a chat back by itself. Unarchive the same way. |
| 63 | Delivered alert | Checked; phone test | When a delivery report comes back: a soft double buzz, and while MV SMS is in front a short "Delivered to Ali" on screen (TalkBack reads it) with the Dewdrop sound. No panel notification. Needs delivery reports on (Settings > Sending). |
| 64 | Sound and vibration switches | Checked | Notifications > Sounds and vibration in the app: "Sounds in the app" (Drift, Dewdrop, Lift) and "Vibration feedback", both on by default; moved out of Text and display. |
| 65 | Clear part counter | Checked | Under the text box: "1 SMS, 120 characters left" or "Goes as 3 SMS parts, 40 characters left", changing as you type; TalkBack hears the same. |
| 66 | Opens on every Android version (8 to 16) | Checked on emulators | Cause of "keeps stopping" on Android 14+: the daily update check asked for a network-wait job without the ACCESS_NETWORK_STATE permission, which Android 14+ refuses, and the refusal stopped the app before it opened. Fixed with the permission, and every start-up step now runs on its own so one refusal can't stop the app. The test workflow opens each build on Android 8, 10, 12, 13, 14, 15 and 16 from a fresh install. |
| 67 | Small APK | Checked | Unused code and resources are removed when building (R8), keeping every feature. |
| 68 | Restricted settings help (Android 13+, installed from a downloaded file) | Checked; phone test | Shown only when Android holds back the SMS settings: four short steps (Open App info, three dots or More options, Allow restricted settings and confirm, come back) with an Open App info button. Back in MV SMS it asks to be the SMS app again by itself. |
