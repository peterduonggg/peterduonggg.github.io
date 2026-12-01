# Daily Brief email: QA checklist

**Test with:** `sample/sample_email.html` (9 meetings, 1 overlap shown in the episode card, 1 external, 2 alerts). Also send it through the real pipeline with a hosted logo, because data-URI logos in the sample only work in browsers.

**The 5-second test applies to every client:** in one glance he knows how busy the day is (the stat strip), what conflicts he has (the overlap line in the episode card), and how to start the audio (the green button).

## Every client
- [ ] No time or date is blue or underlined (for example 9:00–9:30 AM, 3:15 PM, Thursday, October 8, or times inside alerts).
- [ ] The inbox preview shows the preheader and nothing after it (no "View in browser" or "Daily Brief" text leaking in).
- [ ] The subject reads `Calendar Podcast - Thu, Oct 8` and each day is a separate thread in Gmail.
- [ ] "Play episode" opens the OneDrive player, and "Meeting notes" opens the log.
- [ ] The meetings list and footer are not collapsed behind Gmail's "…" (the SEND_ID makes each send unique).
- [ ] No horizontal scrolling at any width.

## 1. iPhone Apple Mail (primary)
**Light**
- [ ] The card runs edge to edge with 20px side padding. The date is about 26px, and the green rule sits under it.
- [ ] The stat strip is Meetings | Done by on one row, then Longest block full width with its range beneath.
- [ ] The play button is full width and at least 48px tall, with dark text on green.
- [ ] Meeting rows show the time **above** the title. EXTERNAL appears as an outlined label, and Internal is quiet grey text.
- [ ] Rows with no prep note have no gap.

**Dark** (Settings › Display › Dark)
- [ ] The card has no fill of its own: it shows the mail app's own dark background (since v11.1), with a hairline border. Panels (episode, Heads-up) are a slightly lighter charcoal (#1E2226).
- [ ] Text is off-white and labels are grey. The accent button is unchanged and still readable.
- [ ] The logo swaps to the **white** version, or the wordmark turns brand green.
- [ ] No white boxes or halos around the logo or any panel.

**Large text** (Settings › Accessibility › Display & Text Size › Larger Text, about 130%)
- [ ] Nothing overlaps or truncates. Titles wrap and times stay above titles.
- [ ] The stat values still fit their halves.
- [ ] The button label stays on one line.

## 2. iPad and macOS Mail
- [ ] A 600px card is centered with 14px corners and a hairline border; neither the card nor the area around it has a fill, so the email takes the mail app's own background in light and dark.
- [ ] Outlook (new Outlook / Outlook web) with a light window but a dark system setting: all text stays dark and readable on the light window. This is the one combination where a transparent card could show light text on white (if the client applied the dark styles while painting a light page): check it before each design change ships.
- [ ] The stat strip shows 3 columns with hairline dividers.
- [ ] Meeting rows have a 120px time column on the left and the title on the right.
- [ ] Dark mode on macOS (System Settings › Appearance › Dark) matches the iPhone dark design, logo swap included.
- [ ] The text doesn't look tiny: body 15–16px, date 28px.

## 3. Outlook iOS and Outlook for Mac
- [ ] The layout matches Apple Mail (Outlook iOS supports media queries): stacked rows on phone, columns on Mac.
- [ ] In dark mode, Outlook darkens backgrounds itself. Text stays readable and the green button keeps dark text.
- [ ] The heads-up green rule is visible.
- [ ] Times are not linked; Outlook iOS can link them, so check the zero-width joiners work.

## 4. Gmail iOS and Android (dark)
- [ ] Gmail iOS ignores `prefers-color-scheme` and inverts. Backgrounds go dark, text goes light, and nothing becomes unreadable.
- [ ] The green logo is still visible on the dark background (transparent PNG).
- [ ] A Gmail account in the Gmail app gets the responsive version (stacked rows, full-width button).
- [ ] A **non-Gmail account** in the Gmail app (styles stripped) still looks finished:
  - the stat strip is 3 columns;
  - rows are stacked;
  - the button is a normal-width green pill.
- [ ] Gmail Android dark: the same checks, and nothing breaks even if colors shift slightly.

## 5. Gmail web and Outlook web (Safari, Chrome; also Edge and Firefox)
- [ ] The centered 600px card, 3-column stats and two-column rows render correctly.
- [ ] Gmail web: no "[Message clipped]" (the size is about 24 KB against Gmail's 102 KB limit).
- [ ] Outlook web dark mode: the `[data-ogsc]` and `[data-ogsb]` overrides apply. If they don't, Outlook's own darkening must still be readable.
- [ ] Links are underlined only where intended ("View in browser" and "Meeting notes").

## 6. Outlook desktop Windows (Word engine): the "doesn't break" check
- [ ] The width is fixed at 600px, centered (ghost table). No stretching on wide screens.
- [ ] The **VML button** shows "Play episode" on green, opens the episode, and isn't hidden or doubled.
- [ ] Square corners are acceptable. No gaps between sections, and no stray 1px lines.
- [ ] Meeting rows are two columns (time 120px), with one divider line per row.
- [ ] The font falls back to Segoe UI, and the text isn't blown up by DPI scaling (PixelsPerInch 96 is set).
- [ ] Images: the logo shows at 150×24, or the alt text "Acme" shows in green when images are blocked.

## 7. Web version (`web_version.html`)
- [ ] Safari, Chrome, Edge and Firefox on macOS, Windows and iOS look the same as the email in light and dark (the OS setting switches it).
- [ ] At 480px or narrower, the stats go 2+1, rows stack and the button is full width.
- [ ] Tabbing to the button shows a focus ring. The page isn't indexed (`noindex`).

## Pass/fail record
| Client | Light | Dark | Large text | Notes |
|---|---|---|---|---|
| iPhone Apple Mail | | | | |
| iPad / macOS Mail | | | n/a | |
| Outlook iOS / Mac | | | | |
| Gmail iOS / Android | | (inverted) | | |
| Gmail web / Outlook web | | | n/a | |
| Outlook Windows | | n/a | n/a | |
