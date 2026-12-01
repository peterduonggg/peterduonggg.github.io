# Calendar Podcast: reading the Briefly report

SKILL.md section 2.1. Read this whenever the day's source is the Briefly report.

Subject: `CEO · Daily Meeting Report · {Weekday}, {Month} {day} · {N} meeting(s)` since October 9, 2026; before that `CEO Agenda · {Weekday}, {Month} {day} · {N} meeting(s)` (the closing parenthesis is sometimes missing; ignore that). The body is the same layout under either name; the date also appears as the `{Weekday}, {Month} {day} · {N} meeting(s)` line above the first meeting.

**Current format (since October 8, 2026).** Body layout, in order. In the email each label (Relationship, Account, Meeting Type, Preparation, Agenda) may sit on its own line with the value on the next line, or share a line with its value. Parse both. In a forwarded or printed copy, long fields may wrap or run into neighbouring text.

```
📅 CEO Agenda — Thursday, October 8
9 meeting(s) · All times Eastern (ET) · ● Outlook ● Salesforce
Executive Overview
<one paragraph summarising the day>
Thursday, October 8 · 9 meeting(s)

<Meeting title>
● Outlook | ● Salesforce                 (where Briefly found the meeting)
<Briefly tag>                            (Customer, Other, Sales / Go-to-Market, …; log only)
Time            9:00 AM – 9:30 AM ET
Where           Online (teamsForBusiness)   | or a meeting URL
Organizer       <name>
Attendees       <comma-separated names or email addresses, may end with "+N more">
Relationship    Internal | Partner | Customer | …
Account         <account name> (confirmed) | No account assigned
Meeting Type    Check-in | Proposal | POC | Other | …
Preparation
  Prior Meeting Highlights: <dated recap snippets, or "No prior meeting recaps found for this account.">
  Open Items from Previous Meeting: <items, or "No open action items from prior meetings.">
  Prep Needed:
    Talking points: - <point> - <point>
    Questions to ask: - <question> - <question>
    Risks: - <risk> - <risk>
    AI Brief: **Executive Summary** <text, usually cut off>   (some meetings only)
Account Context                       (some meetings only)
  Recent Email Highlights: <text or empty>
  Recent Recap Highlights: <text, or "No recaps found for this account.">
Agenda                                (some meetings only)
  <a structured agenda table, the invite's body as free text, or nothing>
```

Since October 15, 2026 the header may also carry a **"Daily Brief Podcast"** block ("Listen to the audio briefing…", "Play Podcast") and the email may attach an MP3 made by Briefly. Ignore both: they are not meetings and not part of the script.

After the last meeting the forwarder's signature follows ("Regards, …", names, a "noname" attachment). Stop parsing at the first line after the last meeting that isn't one of the labels above.

For each meeting, extract every field below. A field that isn't in the email is recorded as missing, never guessed.

| Field | Where it comes from |
|---|---|
| `title` | the title line. If it ends with a Briefly tag (older emails), strip the tag off. Keep Briefly's spelling, typos included ("Meeeting"), in the log; on air, say it correctly. |
| `tag` | the Briefly tag. Since October 8 it sits on its own line under the title, after the source badge (`● Outlook` or `● Salesforce`); in older emails it ends the title line. **Log only.** It's often wrong (on October 8 an internal HR review was tagged Customer), so it never sets the category. Record the source badge in the log too. |
| `start`, `end`, `minutes` | the `Time` line; all times are Eastern |
| `where` | Teams (`teamsForBusiness`), Google Meet (a meet.google.com link), Zoom, or a room |
| `organizer` | the `Organizer` line |
| `attendees` | the `Attendees` list, with "+N more" added to the count. Drop the notetaker and duplicates (see quirks). |
| `relationship` | the `Relationship` value (Internal, Partner, Customer, …) |
| `account` | the `Account` value, without "(confirmed)". "No account assigned" counts as missing (see quirks). |
| `meeting_type` | the `Meeting Type` value. Seen so far: Check-in, Proposal, POC, Other. Record any new value as written. |
| `prior_highlights` | `Prior Meeting Highlights`: each dated snippet ("Wed, Oct 7: …"), or none. Two snippets may sit side by side on one line; split them at each date prefix. |
| `open_items` | `Open Items from Previous Meeting`: each item, or none |
| `talking_points` | `Talking points` under `Prep Needed`. The four Prep Needed parts often run together in one paragraph, so first split it at the labels `Talking points:`, `Questions to ask:`, `Risks:` and `AI Brief:`, wherever they fall mid-line. Then split on `- ` at the start of each item. Items may run together with no space ("bottlenecks.- Discuss"); split there too. |
| `questions` | `Questions to ask`, split the same way |
| `risks` | `Risks`, split the same way |
| `ai_brief` | `AI Brief`, when present, log only |
| `account_context` | `Recent Email Highlights` and `Recent Recap Highlights`, when present, log only |
| `agenda` | the `Agenda` text. If it's a structured table, also read its cells (below). If it's free text (an invite's body), keep it as is, minus signatures, emoji sign-offs and phone numbers. |
| `sources` | from the header line: the systems Briefly pulled from ("● Outlook ● Salesforce"). Log only. |

**Structured agenda tables.** Since October 15 they usually arrive as bullet lines, one label or value per line (`· PRIMARY OWNER`, `· Ravi`, `· FREQUENCY`, `· Weekly - 45 minutes`); read each label with the value on the next line, and a value may wrap onto the following line. In older emails the table's cells run together with no spaces, for example `HR Priorities PRIMARYSwapnilSCHEDULESSwapnilFREQUENCYWeekly Why this meeting is required To ensure …`. Split them at these labels, which always appear in this order (any may be missing):

| Label in the text | Field |
|---|---|
| the words before `PRIMARY` | agenda name (for example "HR Priorities Execution and Closure"; the name may be split across lines) |
| `PRIMARY OWNER` (or `PRIMARY` … `OWNER`) | `owner` |
| `SCHEDULES AND RUNS` | who schedules and runs it |
| `FREQUENCY` | frequency, often followed by a duration such as `- 45 minutes` |
| `SUPPORTING OWNERS` or `Support Owner` | supporting owners, with their roles ("Ravi - technical and product; Nina - sales and commercialization") |
| `Why this meeting is required` | `purpose` |
| `Required review` | each review item, starting at each `•` |
| `REQUIRED OUTCOME` | `outcome` |

When the cells are badly scrambled (a column split mid-word across lines), take only what reads as complete phrases, and note in the log's parsing notes that the agenda table was hard to read.

Also keep the **Executive Overview** paragraph. It opens the episode (section 6).

**October 6 format.** The same as above, except the Briefly tag ended the title line instead of sitting on its own line, there were no source badges, and Meeting Type was usually Check-in or Other.

**Older format (before October 6).** Meetings had no Relationship, Account, Meeting Type or Prep Needed. Talking points, a usually empty `Preparation` line, and the Agenda block sat directly under the meeting. Parse those fields the same way and treat the new fields as missing.

Parsing quirks seen in real emails:
- **"Acme Notetaker"** is a recording bot. Drop it from attendee lists and counts.
- **Duplicate attendees.** The same person may appear twice, once as a short name and once in full (for example "onur, Onur Eroglu"). Keep the full name once.
- **The listener may be missing** from the attendee list even when they're the organizer. Treat them as attending every meeting in the report.
- **An attendee may be only an email address** (for example `admin@acme.example`). Never say the address. On air, refer to the person by their company ("the Northgate Labs team"); in the log, list the address as is.
- **Text gets cut off** mid-word in many fields (AI Brief, Risks, Talking points, Prior Meeting Highlights, Agenda), for example "Managing expectations regarding discl". Never quote or guess at a cut-off fragment. Use only complete items, and note the cut in the log's parsing notes.
- **Prior Meeting Highlights are often not about this meeting.** They're often AI previews or summaries of other meetings on the same day, sometimes dated today (on October 8, the Reporting and Sales meetings both carried the HR audit summary). Use a highlight on air only if it is dated before the agenda date, reads as a recap of what happened, and is clearly about this meeting's series or counterpart. Otherwise keep it in the log only, and flag it in the parsing notes.
- **"No prior meeting recaps found"** on a Partner or Customer meeting means there's no history in the system. Say so on air in a few words ("there are no notes from past meetings with them"). On an internal meeting, say nothing.
- **Empty or filler values** ("None", "N/A", an empty Recent Email Highlights) count as missing. Never invent content to fill them.
- **"No account assigned"** means Briefly couldn't match the meeting to an account. Take the counterpart from the title or organizer ("LocalUS Syncup" is LocalUS, "FPL TD, POC Review" is F-P-L) and say that name on air. If neither names one, describe the meeting by its title. Flag it in the log.
- **Account labels can be off.** A partner meeting may be labelled with account "Acme". When the title or organizer clearly names the counterpart, use that name on air and flag the label in the log.
- **Unclear scope in a free-text agenda.** An invite's body may question its own request (on October 8, the Reporting invite asked whether "GE customers" meant GW). Don't pick a side on air: say what the meeting is for and that the scope needs confirming ("the first thing to settle is whether this is about G-E or G-W customers"). Flag it in the log.
- **Relationship "Prospect"** counts as external, like Customer and Partner; on air it's "a prospect". If the talking points describe an existing partnership, flag the label in the log and still say "a prospect" only when there are no prior recaps.
- **Meeting Type "Demo"** is said "a demo review".
- **External meetings** show up as a Partner, Customer or Prospect relationship, a non-Acme organizer, and/or a non-Teams link (Google Meet, Zoom). Mention a different platform on air.

