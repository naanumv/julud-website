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

## Round 3 audit (Dec 25, features added after the first audit)
Checked against WCAG 2.2 AA, EN 301 549 (clause 11, software), Section 508 and Android's accessibility guidelines (the checks Accessibility Scanner makes: labels, touch targets, contrast, text scaling).

| Feature | What was checked | Result |
|---|---|---|
| Select all on the top bar | Label, icon with text, announced count, Unselect all | Pass |
| Status on chats and messages | Said in words first ("You, delivered: ..."), icon is decorative, colour never the only sign; status colours 4.5:1 or more | Pass |
| Retry per person and for all | Each person's line says the state and "double tap to send again"; button names the count | Pass |
| Filters | Chips are checkable and say "selected"; counts in the label; "Showing N chats" spoken; Select all works inside a filter | Pass |
| In-app contact list | Rows say "ticked"/"not ticked"; Add button for a typed number; keyboard Done adds; Back keeps ticks | Pass |
| Copy code / Open link | Real buttons, own TalkBack stop, 48 dp, never cover the screen; also in the actions menu and message options | Pass after fix 2 and 3 |
| SIM per person | SIM button says the SIM and whether it's saved for this person; dialog buttons say "Always for Ali" / "Just this message"; result spoken | Pass after fix 4 |
| Notification settings | Section headings marked as headings; two-line rows read as one item with "double tap to change"; sounds use the phone's own accessible sound screen; add/remove spoken | Pass after fix 5 |
| Chat profile and Call | Tap or double tap the chat name; "Call Ali" button 56 dp; menu item "Profile and settings" for those who don't find the title; result of each change spoken | Pass after fix 1 |
| Read aloud | Off by default so it never talks over TalkBack unasked; quiet on silent, calls, Do Not Disturb; Try it works before turning it on | Pass after fix 6 |
| Mark read / unread | Menu items and TalkBack actions on each chat; result spoken ("Marked as unread") | Pass |
| Jump buttons | Chat opens at the first unread message with TalkBack focus on it; floating button 56 dp with full spoken label ("Jump to the first unread message. 12 unread"); the "Unread messages" line is a heading, so TalkBack's heading navigation finds it; result spoken ("First unread message", "Newest message") | Pass |
| Settings sections | Four short screens with icons and summaries; every screen has its own title said on opening | Pass |
| App icon badge | Each chat's notification carries its unread count | Pass (launcher decides how it shows) |
| Animations | Skipped when Remove animations is on (window and list) | Pass |
| Contrast of new text | Section headings: 5.4:1 light, 9.6:1 dark, 13:1 high contrast | Pass |
| Large text | All new rows and buttons wrap instead of cutting text | Pass after fix 2 |

### Fixed in this round
1. In selection mode the chat title still said "double tap to open profile". The action is now removed while selecting.
2. Open link buttons were limited to two lines, which could cut long addresses at the largest text size. They now wrap fully.
3. "Code 482913 copied" was read as one big number. With TalkBack on it now says "Code 4 8 2 9 1 3 copied" (chat, chat list and notification).
4. The SIM button's short text "Own SIMs" was unclear; it now says "Per person".
5. Settings rows drew their ripple as a background over the page background (Lint overdraw); now a foreground ripple, same look.
6. Read aloud's Try it was greyed out until the switch was on, so you couldn't hear it before choosing. It now works any time.

## Round 4 audit (Dec 25 evening, the whole app against ACCESSIBILITY-RULES.md)
| Feature | Rules checked | Result |
|---|---|---|
| Open at first unread | 9, 15, 16 | Pass: lands under the "Unread messages" heading with TalkBack focus on the first unread message; only on opening |
| SIM on each message | 3, 14 | Pass: "Received on SIM 1 (Dhiraagu)" / "Sent from ..." at the end of the message; only with two SIMs; notifications too |
| Profile message counts | 5, 19 | Pass: "245 messages: 120 sent, 125 received" as one sentence, wraps at any size |
| All layouts | 2, 18, 19 | Pass: every image is labelled or hidden from TalkBack; no text in dp; no fixed-height text; single-line text only in search boxes and the chat name, whose full name is in the row's spoken text |
| All screens | 10, 11 | Pass: each screen has a title; the chat title's profile action is removed while selecting |

No new problems found in this round.

Later the same night: Notifications now has two sections, Personal chats and Service messages; group chats follow Personal. The screen is built from the list of sections, so no empty heading, gap or extra divider is left; reading order is heading, sound, exceptions, Add exception, for each section. Earlier group exceptions now show under Personal chats and keep their settings.

## Round 5 audit (Dec 25 night: two-section Notifications, sounds, About)
| Feature | Rules checked | Result |
|---|---|---|
| Notifications, two sections | 9, 10, 19, 26 | Pass: headings Personal chats and Service messages; no empty section or extra divider; sound rows say the sound by name ("Coral") |
| Sounds | 23, 26 | Pass: chosen in the phone's own accessible picker, where Coral and Nightfall are listed by name |
| About MNS Technologies | 9, 10, 19, 21 | Pass: title read on opening, two headings, four paragraphs that wrap at any size, version line; reached from Settings and the More menu |

## Round 6 audit (spam, welcome, About contact)
| Feature | Rules checked | Result |
|---|---|---|
| Spam and blocked | 1, 7, 8, 11, 25 | Pass: Move to Spam / Not spam in actions, menus and profile, wording changes with state; asks first, warns for saved contacts; results spoken |
| Spam filter | 5, 13 | Pass: appears only when used, with its count; other filters never include spam chats |
| Welcome screen | 9, 10, 15, 19, 20, 22 | Pass: title is a heading and the first thing TalkBack reads (focus is not forced); each highlight read as one sentence; scrolls at large text; white on the gradient 5.3:1 or more; animations skipped when Remove animations is on |
| About contact | 1, 19 | Pass: Open in Telegram (56 dp) and Copy buttons with clear names; Telegram name read in the contact line |

## Round 7 audit (Updates)
| Feature | Rules checked | Result |
|---|---|---|
| Updates screen | 1, 8, 10, 16, 19 | Pass: checking, result and "Version 1.0.57 is available" are spoken; download progress shown as a bar and spoken every 25 percent (not every percent); buttons Download and install / Install / Try again |
| Install permission | 25 | Pass: explains in words before opening Android's "Install unknown apps" screen, and carries on when you come back |
| Settings > Updates | 9, 26 | Pass: this version, Check now, and the daily-check switch in one short screen |

## Round 8 (his phone test of 1.0.32)
| Finding | Fix | Result |
|---|---|---|
| Filter chips were read one by one ("not checked, Unread, not checked, Service...") before reaching the list | One "Filter chats" drop-down: TalkBack reads "Filter chats, All, drop-down list, double tap to choose a filter: unread, service messages and more"; each choice says its count; "Showing N chats" spoken after choosing | Fixed |
| App icon number lower than Google Messages showed | Unread messages that had no notification (from before MV SMS, or swiped away) were not counted. Now added up in one quiet notification, so the icon shows every unread message | Fixed |

## Round 9 (his phone test: 1,000+ on the icon)
| Finding | Fix | Result |
|---|---|---|
| Marking hundreds of chats read recounted the icon once per chat | Chats are marked read in a few database calls, and the icon is recounted once | Fixed |
| Mark unread (chat or from a message) didn't raise the icon count | Icon recounted after marking unread | Fixed |
| Opening a chat, Mark read and Mark all as read | Each lowers the icon count and the silent unread total straight away | Checked |
| List shown at once on opening (saved copy, then fresh) | Rows keep their ids, so TalkBack focus stays where it is and the list isn't read out again when the fresh one arrives | Checked |

## Round 10 (drafts, scheduling, this chat's quick replies)
| Check | Result |
|---|---|
| Draft and Scheduled labels in the list are in the row's spoken description, and stand out by colour and weight, not colour alone | Checked |
| Countdown: focusable, read when focused, its words hold still while TalkBack is on it, no live region, so seconds are never read out | Checked |
| Send now and Cancel on the row: 48dp, named with the person ("Cancel scheduled message to Ali"); Cancel asks first | Checked |
| Schedule: long-press label "schedule send" on Send, plus a menu item; time typed in boxes (keyboard mode), a passed time asked again with a spoken reason | Checked |
| Quick replies: headings "For this chat" / "For every chat" read as headings and can't be picked; reorder by Move up / Move down actions, no dragging | Checked |

## Round 11 (premium look check after drafts, scheduling, archive, sounds)
| Screen | Check | Result |
|---|---|---|
| Chat list | One line of extra controls at most per row (Copy code, or the schedule countdown with Send now and Cancel); Draft and Scheduled share the snippet line instead of adding rows; Archived is one tonal button above the filter, hidden when empty | Checked |
| Chat | Scheduled messages as one tonal button above the text box, hidden when none; the counter reads as a sentence, not symbols | Checked |
| Notifications | Feedback switches grouped under one heading at the end, each with one plain line under it | Checked |
| Chat profile | This chat's quick replies under one heading, one Add button; edit, move and delete live in each row's options and TalkBack actions, not as extra buttons | Checked |

## Needs a real phone
- Read aloud after a message arrives with the screen locked (Android may close the app before the voice finishes).
- How the app icon badge shows the number (some launchers show only a dot).
- Calling from the saved SIM (Android 11 and later; older phones ask which SIM).
- TalkBack wording of the new screens on his own phone.

- TalkBack: speech order and wording on Android 10 to 15, with Google and Samsung TalkBack.
- Switch Access and a hardware keyboard.
- Largest font plus largest display size on a small screen.
- Echo of announcements with MNS TTS reading Dhivehi.
- Accessibility Scanner run on each screen.
