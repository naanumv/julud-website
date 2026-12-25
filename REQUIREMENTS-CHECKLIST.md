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
| 10 | Two SIMs: choose per message, default SIM | Checked; phone test | SIM button by the text box (only with 2 SIMs), remembered per chat; Settings > Default SIM. |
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

## Automatic tests (run on every build)
- `PduTest`: an MMS with a picture and English + Dhivehi text is written and read back byte for byte; a network's download notice gives the right address and sender; a 200 KB voice message survives.
- `TextToolsTest`: one-time codes are found (also when followed by a full stop) and prices are not; search finds every match, in English and Dhivehi; sender names are told apart from numbers.
