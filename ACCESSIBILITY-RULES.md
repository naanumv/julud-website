# MV SMS: accessibility rules for every change

Every lesson from the audits so far, written as rules. Each new screen, button or feature follows
all of them before it is pushed, so later audits find nothing new. ACCESSIBILITY-AUDIT.md records
what each audit checked and fixed.

## Labels and speech
1. Every control has a spoken name that says what it does ("Copy code", "Call Ali", "Jump to newest"). No unlabeled buttons or icons.
2. Decorative icons are hidden from TalkBack (`importantForAccessibility="no"`); the meaning is always in words too.
3. A list row is read as one sentence with the most important part first: who, then state, then text, then time ("You, delivered: Hello. 10:32").
4. Numbers people copy or type (codes) are spoken digit by digit ("4 8 2 9 1 3"), never as one big number.
5. Counts use real plurals ("1 message", "5 messages") and say what they count ("12 unread messages", never just "12").
6. Double tap says what happens ("double tap to open profile and settings"), not "double tap to activate".
7. Extra actions on a row are also in the TalkBack actions menu, so nothing needs a long press.
8. Every result is spoken: "Copied", "Marked as unread", "SIM 1 saved for Ali", "Sending".
9. Section titles and dividers that split a list (day headings, "Unread messages", settings sections) are headings, so heading navigation finds them.
10. Each screen has a title that is read when it opens.

## State and context
11. No stale actions: when a mode changes (for example selection), actions that no longer apply are removed, and those that do are added.
12. Selection says "selected" / "not selected" and the count every time.
13. Colour is never the only sign: sent, delivered and failed have words and an icon.
14. Two-SIM details (which SIM, saved SIM) are shown and spoken only when the phone has two SIMs.

## Focus
15. Focus moves only when the person expects it: on opening a chat with unread messages it lands on the first unread one; otherwise it stays where it is.
16. New content never steals focus; it is announced instead.
17. Buttons that appear (Copy code, Open link, Jump) are real buttons in the reading order, never overlays that cover the screen.

## Size, text and layout
18. Touch targets are at least 48 dp (rows 64 dp, main buttons 56 dp).
19. All text is in sp and wraps at the largest font size; nothing is cut off. Single-line text is allowed only where the full text is also in the spoken description.
20. Contrast is at least 4.5:1 for text and 3:1 for icons, in light, dark and high contrast (checked with a script before each release).
21. Layouts follow right-to-left and mixed Dhivehi/English text (`textDirection="firstStrong"`, start/end, not left/right).

## Motion, sound and timing
22. Animations are skipped when Remove animations is on.
23. Nothing talks unasked: read aloud is off by default and stays quiet on silent, during calls and with Do Not Disturb.
24. Nothing disappears on a timer before it can be read; anything important is also on screen or in a notification.

## Choices and safety
25. Anything that deletes or sends asks first in words that name it (count, person); changes that can be undone in a tap (mark unread, remove an exception) just say what happened.
26. Settings use the phone's own accessible screens where they exist (notification sounds), and every app setting is one short, sectioned screen.

## Before every push
- Lint 0 errors; unit tests pass; no unused or missing strings.
- Read every new screen's TalkBack text in code (descriptions, labels, headings).
- Check the new screen at the largest font size in the layout (wrap, no fixed heights on text).
- Add the new feature to ACCESSIBILITY-AUDIT.md with what was checked.
