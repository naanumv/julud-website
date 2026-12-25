# MV SMS: accessibility audit

Checked against WCAG 2.2 (A and AA, some AAA), EN 301 549 (clauses 9 and 11, which apply WCAG to software), US Section 508 (which points to WCAG 2.0 AA), Android's accessibility guidelines, Google Accessibility Scanner's checks, and problems auditors and disability organisations report most often in apps.

**Pass** = met in the code and checked (contrast measured, Lint run, behaviour read through).
**Phone test** = also needs a real phone: TalkBack speech, Switch Access, large font settings and display size.
No real-phone or user testing has been done yet. Testing by blind, low-vision, deaf and motor-impaired users is still needed.

## Blind and screen reader users (TalkBack)
| Check | Status | How |
|---|---|---|
| Every button and image has a name (WCAG 1.1.1, 4.1.2) | Pass; phone test | All icon buttons have content descriptions; decorative images are hidden; Lint ContentDescription clean. |
| One stop per message and conversation, read in a sensible order | Pass; phone test | Each row is one focus with a full description: who, text, attachments, time, SIM, status. |
| Every action reachable without long-press gestures (2.5.1) | Pass; phone test | Reply, Copy, Share, Forward, Delete, Try again, open attachments, Pin, Call are in the TalkBack actions menu and in the options list on a double tap. |
| Double tap says what it does | Pass | "Double tap to show message options / open / select / show who got it". |
| Changes are spoken (4.1.3 Status messages) | Pass; phone test | Sent, Delivered, Not sent, new message (with sender in groups), SMS part count, attachment added, group delivery, search matches, selection count. |
| Headings to move by | Pass | Day headings in chats; Settings sections. |
| Screen titles (2.4.2) | Pass | Each screen sets its title; a chat is titled with the person or group. |
| Labels on text boxes (1.3.1, 3.3.2) | Pass | Hints, and a floating label for To that stays visible after typing; Lint LabelFor clean. |
| Dhivehi read correctly | Phone test | Thaana text is plain Unicode, read by the chosen TTS (e.g. MNS TTS). |
| No focus traps; Back always works (2.1.2) | Pass | Back closes selection, then search, then the screen. |

## Low vision and large text
| Check | Status | How |
|---|---|---|
| Text contrast at least 4.5:1 (1.4.3) | Pass | Every text colour pair measured: lowest 5.3:1 (white on the green end of own messages); other text 7:1 to 15:1; dark mode 6.8:1 to 11:1. Old teal bubble (2.5:1) was replaced. |
| Non-text contrast 3:1 (1.4.11) | Pass | Text box outline 4.0:1 to 5.7:1; send button 7:1; selection also shown by a check mark. |
| High contrast mode | Pass | Settings > High contrast: black and white, outlined bubbles, solid dark-blue own messages. |
| Text up to 200% and Android's largest font and display size without cut-off (1.4.4, 1.4.10) | Pass; phone test | All text in sp; toolbars, badges, SIM button and rows grow with the text; no fixed-height text boxes. |
| In-app message text size | Pass | Settings > Message text size, Small to Huge (14 to 30 sp). |
| Colour is never the only sign (1.4.1) | Pass | Failed shows "Not sent" in words; unread has a number and bold; selected has a check and the word Selected. |
| Search matches visible to all | Pass | Marked with background, black text, and bold underline on the current match. |
| Works in portrait and landscape (1.3.4) | Pass | Orientation not locked. |

## Deaf and hard of hearing
| Check | Status | How |
|---|---|---|
| Nothing depends on sound | Pass | Every alert is a visible notification and optional vibration; no sound-only cues. |
| Vibration patterns tell events apart | Pass | Short buzz sent, double tap received, long triple failed (Settings > Vibration feedback). |
| Voice messages | Note | Received voice messages are the sender's own audio; there is no automatic transcript. |

## Motor and dexterity (Switch Access, keyboards)
| Check | Status | How |
|---|---|---|
| Touch targets at least 48dp (2.5.8 asks 24px) | Pass | All buttons 48dp or more; chip remove buttons use Material's 48dp touch area. |
| Works with Switch Access and keyboards (2.1.1) | Pass; phone test | Everything is a focusable control or a listed action; Ctrl+Enter sends. |
| No timing (2.2.1) | Pass | No time limits, except voice messages, kept to 3 minutes so they fit an MMS; said before recording, with a spoken 30-second warning. |
| Dangerous actions confirmed (3.3.4) | Pass | Delete asks first; very long messages ask first. |

## Cognitive and general
| Check | Status | How |
|---|---|---|
| Plain words, consistent places (3.2.3, 3.2.4) | Pass | Same typing bar everywhere; same option names in every list. |
| Errors explained with what to do (3.3.1, 3.3.3) | Pass | "Add who the message is for first", "MMS needs mobile data. Turn on mobile data, then try again". |
| Animations can be turned off (2.3.3) | Pass | List and send animations stop when Android's Remove animations is on. |
| Nothing flashes (2.3.1) | Pass | No flashing content. |

## Issues found during this audit and fixed
1. Outgoing message colour failed contrast (white on teal, 2.5:1): replaced (now 5.3:1 or more).
2. Dark mode accent text failed (3.6:1): lighter accent (9.1:1).
3. Text box had no visible edge (1.1:1): outline added.
4. Toolbars, unread badge and SIM button had fixed heights that would cut large text: now grow.
5. Avatar letter could overflow at large fonts: auto-sizes.
6. To box had two competing labels (Lint): one floating label that stays visible.
7. Check mark and pin icons were not marked decorative (Lint): hidden from TalkBack, as the row says Selected / Pinned.
8. A one-time code followed by a full stop wasn't found (unit test): fixed.

## Round 3 additions
- Copy code and Open link are real buttons under the message, each its own TalkBack stop, never covering the screen; also in the actions menu.
- Settings pages use headings for each section, two-line rows read as one item with "double tap to change", and the phone's own accessible sound picker for sounds.
- Every choice dialog (SIM, notification mode) announces the result, e.g. "SIM 1 saved for Ali".
- Read aloud is off by default, so it never surprises a TalkBack user with a second voice.
- Animations are skipped when Remove animations is on.

## Needs a real phone
- TalkBack: speech order and wording on Android 10 to 15, with Google and Samsung TalkBack.
- Switch Access and a hardware keyboard.
- Largest font plus largest display size on a small screen.
- Echo of announcements with MNS TTS reading Dhivehi.
- Accessibility Scanner run on each screen.
