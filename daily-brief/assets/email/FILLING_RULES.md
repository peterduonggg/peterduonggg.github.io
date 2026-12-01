# Daily Brief email: rules for the filling skill

`fill_email.py` applies every rule below. Run:

```
python3 fill_email.py episode.json email.html --text email.txt [--web web.html]
```

It prints `{"subject", "preheader", "send_id", "bytes"}` to put in the webhook payload.

## 0. The one rule
**Fill tokens only. Never edit the layout or styles.**
- Every `{{TOKEN}}` value is either escaped plain text or a block built from a file in `snippets/`.
- The skill never writes HTML, never changes a color, size or spacing, and never adds or removes sections.
- Sections appear or disappear only through their block token being a snippet or `""`.
- To change the design, change `template.html` and the snippets, then re-run QA.

## 1. Input: `episode.json`
```json
{
  "date": "2026-10-08",
  "duration_secs": 259,
  "preheader": "9 meetings, done by 3:15 PM. Approval needed at Program Budgets, 1:30 PM.",
  "prep_alerts": ["Reporting: confirm scope first, GE or GW customers."],
  "meetings": [
    {"start": "9:00 AM", "end": "9:30 AM", "title": "Calendar & PM Sync", "type": "Internal", "prep": "Flag any calendar conflicts that need you to step in."}
  ]
}
```
- **Required:** `date` and `meetings` (may be `[]`).
- **Optional:** `preheader`, `prep_alerts`, and per meeting `prep`.
- **Pipeline defaults** (override only outside Make): `episode_url` = `[[AUDIO_LINK]]`, `notes_url` = `[[LOG_LINK]]`.
- **Other optional fields:** `web_version_url`, `logo_url`, `logo_dark_url` and `send_id`. `send_id` is generated if absent.
- Write times as they appear in the agenda (`9:00 AM`). The script sorts, formats and works out everything else.

## 2. Truncation limits
Limits count visible characters. Text is cut at a word boundary and ends with `…`.

| Token | Max | Notes |
|---|---|---|
| PREHEADER | 90 | The single most important thing about today |
| OVERLAP_TEXT | 160 | Built by the script from the overlapping pairs |
| TITLE | 60 | Fix obvious agenda typos ("Meeeting") before filling |
| PREP_NOTE | 90 | One line of action: do, decide or ask |
| ALERT_TEXT | 90 | Lead with the time when there is one |
| SUBJECT | fixed format | `Calendar Podcast - Thu, Oct 8` (no `[TEST]` prefix) |

## 3. Time and date format
- **Range, same AM/PM:** `9:00–9:30 AM`. **Crossing noon:** `11:00 AM–12:00 PM`. Use an en dash with no spaces.
- **Single time:** `3:15 PM`. **Duration:** `2h 15m`, `2h`, `45m`. **Date:** `Thursday, October 8`. **Subject date:** `Thu, Oct 8`.
- **Zero-width joiners in all HTML text:** `9:&zwj;00–9:&zwj;30 AM` and `October&zwj; 8`.
  - The `guard()` step adds them to times and dates anywhere in titles, prep notes, alerts and the overlap line, so the agenda's own text can't produce blue links.
  - Plain text gets no joiners.
- **Longest block:** meetings that touch (back-to-back) or overlap merge into one block, and the longest block wins. A tie goes to the earlier block.
- **Overlap:** one meeting starts before another ends. Back-to-back is *not* an overlap.

## 4. Episode card and Heads-up callouts
**Episode card:** "Your morning brief · 4 min 19 sec", then (only when meetings overlap) the overlap line, then Play episode.
- One pair: `Overlap: Reporting and Daily Sales Forecast & Proposal Review Meeting (11:00)`.
- Several: `Overlaps: A and B (11:00); C and D (2:00)`.
- Within a pair the earlier meeting comes first; on a tie, the longer one. The time is where the overlap starts.
- No overlaps: no line.

**Heads-up (0–3):** order **External meeting**, then **Prep needed**. Stop at 3. Overlaps are not repeated here.

| Kind | Built from | Text |
|---|---|---|
| External meeting | meetings with `type: External` (automatic) | One row each: `12:45 PM: FPL TD, POC Review.` If external meetings alone would pass 3 rows: 2 rows, then `N more external meetings today; see the schedule.` |
| Prep needed | `prep_alerts` from Claude, in order | Something the listener must do *before* a meeting, taken from the report or the invite. Never invented. |

**No alerts:** `ALERTS_BLOCK = ""`, so the whole Heads-up section, heading included, disappears.

## 5. Edge cases
| Case | Behaviour |
|---|---|
| **0 meetings** | MEETING_COUNT `0`; DONE_BY and NONSTOP_BLOCK `—`; NONSTOP_RANGE empty. The schedule shows "No meetings on the calendar today." No overlap line, no alerts. Preheader "No meetings today." unless given. The episode card still shows. |
| **1–12 meetings** | Every meeting gets a row. |
| **13+ meetings** | The first 11 rows, then "+N more meetings in Meeting notes" ("in Meeting notes" only if NOTES_URL is set). This keeps the email short and under the size limit. |
| **Missing prep note** | PREP_NOTE `""`. The line collapses to zero height, with no gap or placeholder. |
| **Unknown or blank type** | Internal. External = Customer or Partner relationship, or a non-Acme organizer. |
| **No web version** | WEB_LINK_BLOCK `""`, so the "View in browser" row is removed. |
| **No notes link** | NOTES_LINK_BLOCK `""`, so the footer reads just "Daily Brief Brief". |
| **No hosted logo** | BRAND_BLOCK = the live-text ACME wordmark (looks finished, survives image blocking). |
| **Audio failed** | EPISODE_LENGTH "audio unavailable". Make sends no email without audio, so this shows only in previews. |

## 6. Checks (the script stops on failure)
- No `{{` left in any output.
- HTML under **90,000 bytes**. A 9-meeting day is about 24 KB.
- When the Make tokens are used, `[[AUDIO_LINK]]` (and `[[LOG_LINK]]` if notes are on) is present.
- Logo URLs are absolute `https://`.
- `date` is present.

## 7. What the skill writes vs. what is fixed
- **The skill writes:** prep notes, prep alerts, meeting `type`, and the preheader if it wants to override the default.
- **Computed from the meetings:** the count, done-by, longest block, overlap line, external alerts, sorting and time formats. Never hand-type these.
- **Fixed in the template:** every label ("Meetings", "Done by", "Longest block", "Your morning brief", "Heads-up", "Schedule", "Play episode", the footer).
