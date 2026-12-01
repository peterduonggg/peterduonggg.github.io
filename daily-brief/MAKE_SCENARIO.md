# The Make scenario "Outlook upload": how delivery works, end to end

One Make scenario, run by IT, delivers every person's brief: it checks the request, keeps each person's files in their own Google Drive folder, shares them so they open without a sign-in, sends the email from the company's sender mailbox, and replies to Claude with the links or with the step that failed. This document describes request format v3 (v11; v2 from v10 editions is still accepted), read from the blueprint exported on October 15, 2026 (`assets/make/Outlook_upload.blueprint.json`, shipped with the company's key, root folder and error log blanked out; `make_setup.py prepare` fills them in). The bundled copy matches the live scenario as of blueprint 11 (exported October 15, 3:48 PM ET): the same 73 steps and settings, with blueprint 11's canvas layout.

When the scenario changes: export the blueprint, replace that file (blanking the account values again), run `python3 assets/make/describe_blueprint.py` and `python3 assets/make/make_setup.py check` on it, and update this document and `EXPECTED` in the script.

## v11: Make builds the email and the notes

Claude used to build the email HTML and a Word file and send both through the relay (about 47 KB, half of it base64, where one changed character silently broke the notes). Since v11 Claude sends the brief as data (`brief`, about 10 to 25 KB of JSON from `render.py pack`) and Make renders both in a **Make Code** module ([120], Python, paid Make plans): the email HTML and the notes as HTML, which Google Drive converts into a Google Doc with real headings, bullets and tables. [120] runs `assets/render` exactly as Claude's own check does (`render.py bundle`, embedded by `make_setup.py prepare`; `check` confirms the scenario's copy is identical to the skill's). The notes upload [42] is followed by [124], which renames the converted Doc to `log_title` (Make otherwise keeps ".html" in the name, and the rerun cleanup searches by the exact title). A v2 request (no `brief`) skips the renderer and uses its own `html_body` and Word file, so older editions keep working during the switch.

Also new: the **"Recipient not allowed"** road (v10.1, 403), the **feedback scenario** (the email's "Useful? Yes / No" links write to the Feedback tab), and the relay's **Started** column (run time on the Dashboard tab).

Why the renderer is embedded, not loaded from a data store or a Drive file at run time: anyone who could write that store or file would control the code that builds every executive's email. Embedded, it changes only when IT imports or updates the scenario.

## v10: the relay scenario and the cleanup filters

**Relay scenario "Calendar podcast relay"** (on demand, `assets/make/relay.blueprint.json` and `relay.interface.json`). The Make connector's `scenarios_run` can't pass data into a webhook-triggered scenario: a run of the main scenario through the connector uses one operation and ignores the data. So Claude runs the relay instead. Its scenario inputs are the request fields plus `request_id`; module [1] (HTTP "Make a request") posts them to the main scenario's webhook as form fields (the webhook reads form fields the same way as JSON); [3] writes a row to the error log's **Replies** tab (Timestamp, Request, Status, Reply); [2] returns status and body. The Make connector doesn't return scenario outputs, which is why Claude reads the reply from the Replies tab, matching on `request_id`. A brief through the relay costs about 3 operations more than a direct webhook call.

**Cleanup filters.** [66] and [67] (trash yesterday's copy on a rerun) now run only when their search ([64], [65]) found a file: filter `{{64.id}}` / `{{65.id}}` exists. Without them, the first brief of each day logged two false "[404] ... /drive/v3/files/" rows in the error log. `make_setup.py check` fails a blueprint without them.

**Proven October 15, 2026** in a second Make account (us2, team 3202080): Claude created the folder, error log, webhook, connections (one authorization link), main scenario (compact blueprint, 19 KB) and relay through connectors; a ping and a full brief went through the relay; the email arrived; the MP3 and the Google Doc were in the person's folder.

## Why Google Drive, not OneDrive

Until October 13, 2026 the files went to OneDrive. OneDrive sharing links asked the reader to sign in to Microsoft (even with "organization" scope), so the email's "Play episode" and "Meeting notes" buttons didn't simply open. The MP3 and the notes now go to **Google Drive**, shared **"anyone with the link can view"**: they open from any mail app or phone with no sign-in. The trade-off is that a forwarded link opens for anyone too. Outlook is still used to read the day (Claude) and to send the email (Make).

## The scenario at a glance

```
[1] Webhook
[36] Router: every request takes exactly one of three roads (the filters never overlap)
├─ road 1 ─ [53] Router
│     ├─ "Ping"            key ok + mode = ping            → [33] reply 200 {"ok":true,"mode":"ping"}
│     └─ "Prepare folder"  key ok + not ping               → find or create the person's folder, clean up reruns
│            [54] search the root folder for a folder named person_email
│            [55] exists? ── yes: [77] take its ID ── no: [56] create it
│            [60] merge → [75] save personFolderId
│            [61] Router ─ [62]→[64] find files named log_title → [66] trash them
│                        └ [63]→[65] find files named filename  → [67] trash them
├─ road 2 ─ "Brief"         key ok + not ping + to and person_email at an allowed domain
│     [59] read personFolderId
│     [42] upload the notes as log_title, converted to a Google Doc → [43] share: anyone, reader
│     [35] Router
│        ├─ "Audio available": [2] download MP3 → [44] upload as filename → [45] share
│        │                     → [13] Outlook draft to `to` (links swapped in) → [15] send → [16] reply 200
│        └─ "No audio":        [37] reply 200 {"email_sent": false, "log_link"}
├─ road 3 ─ "Not allowed"   key ok + not ping + to or person_email outside recipient_domains (or several addresses)
│     [119] log "Recipient not allowed" → [52] reply 403 {"ok":false,"error":"recipient not allowed"}
└─ road 4 ─ "Bad key"       key wrong or missing           → [51] reply 401 {"ok":false,"error":"bad key"}
Every working step has an error route: log a row → reply 500 with the step → stop (cleanup steps: log → carry on).
```

Make runs a router's roads in order and finishes one before starting the next, so the folder is ready (road 1) before the Brief uploads into it (road 2). The saved variable `personFolderId` carries the folder ID from one road to the other.

## Why it has 75 steps (the October 13 version had 23)

v10.1 added the two-step "Not allowed" road (log, reply 403) to the 73 below.

The October 13 scenario served one person: one road, two shared folders, and a log row when something failed. Serving everyone at the company added four jobs, and Make's way of handling errors repeats some steps. Roughly:

| Part | Steps | Why it's there |
|---|---|---|
| The three roads at the start | about 4 | **Bad key** rejects requests without the shared key, so finding the webhook URL isn't enough to send company email. **Ping** is the health check. **Brief** does the work. Before: two roads, no check. **Not allowed** (v10.1) answers 403 when `to` or `person_email` isn't one address at a `recipient_domains` domain, so a leaked key can't turn the sender mailbox into a relay to outside addresses. |
| Folder per person | about 8 | Find the person's folder by email in the root folder, create it the first time, merge the two paths and save the folder ID. Before: everyone's files went into two shared folders. |
| Rerun cleanup | about 6 | Two short lanes that trash that day's old notes and MP3, so a rerun replaces the files instead of leaving duplicates. |
| The main line | about 10 | Unchanged in shape: notes, share, download, MP3, share, email, send, reply. Only the folder and the file names now come from the request. |
| Error handling | 44 | Each of the 12 working steps that can fail has its own "log a row → reply 500 with the reason → stop" (36 steps), and the 4 cleanup steps have "log a row → carry on" (8 steps). Before, each step only logged a row, so Claude got a bare `Accepted`. Make has no shared error handler, so every step needs its own copy: that repetition is 44 of the 73 steps, the working scenario is 29. |

What it costs: error steps run only when something fails, so they cost nothing on a good day. A normal brief runs about 15 to 17 operations (about 9 before); the extra ones are the folder lookup and the two cleanup searches. Check this against the Make plan's monthly operations before a rollout (people × working days × about 17).

Why the file is about 1.2 MB: Make exports with deep indentation (about 85% of the file is blank space; without it the blueprint is about 170 KB), and each "add a row to the error log" step carries a copy of the sheet's column layout (about 11 KB each). The mappings and formulas themselves are about 9 KB.

What could be trimmed, if simpler matters more: the two cleanup lanes (about 6 steps; then a rerun leaves a second copy), or the 16 error-log rows (the 500 reply already carries the reason, but IT loses its error history). Keep the key check: it's the only thing that makes one shared webhook safe, so keep the key out of anything that gets shared.

## What Claude sends (request format v3)

| Field | Used by | Meaning |
|---|---|---|
| `key` | every road's filter | The shared key from `company.json`. Wrong or missing: 401. |
| `mode` | roads, replies | `ping` or `brief`. |
| `to` | [13] | Who gets the email. One address at a `recipient_domains` domain (lowercased, matched exactly); anything else gets 403. |
| `person_email` | [54], [56] | Whose folder (the day owner's email). |
| `log_title`, `filename` | [42], [44], cleanup | The Google Doc's name and the MP3's name; also what the rerun cleanup looks for. |
| `subject` | [13] | The email's subject. |
| `brief` | [120], [42], [13] | v3: the brief from `render.py pack` (episode facts, notes data, script). [120] renders the email (with `[[AUDIO_LINK]]` and `[[LOG_LINK]]`) and the notes. A damaged brief stops at "Render email and notes (Make Code)" with the reason. |
| `html_body` | [13] | v2 only: the email Claude built. |
| `audio_url` | [35], [2] | The MP3 link (expires about 2 hours after it's made). Empty: the No audio route. |
| `log_docx_base64` | [42] | v2 only: the meeting notes as a .docx, base64. |
| `person_name`, `preheader`, `date`, `date_label`, `flow_url`, `duration_secs`, `skill_version` | (not used yet) | Sent for logging and future use. |

## What Claude gets back, and what it means

| Reply | What happened | What to do |
|---|---|---|
| 200 `{"ok":true,"mode":"ping","scenario":"Outlook upload"}` | Ping answered; nothing uploaded or sent. | Setup and preflight pass. |
| 200 `{"ok":true,"email_sent":true,"link","log_link"}` | Everything ran; the email was sent. | Report the two links. |
| 200 `{"ok":true,"email_sent":false,"link":"","log_link"}` | No audio: the notes were saved, no email. | Expected when the audio failed. |
| 500 `{"ok":false,"failed_step","error"}` | A step failed; the same row is in the error log. | Tell the person what failed in plain words (below). Don't resend until it's fixed. |
| 401 `{"ok":false,"error":"bad key"}` | The edition's key doesn't match the scenario's. | IT fixes one or the other and rebuilds the edition. |
| 403 `{"ok":false,"error":"recipient not allowed"}` | `to` or `person_email` is outside `recipient_domains`, or `to` lists several addresses. A row is in the error log. | Fix the preferences, or IT adds the domain and runs `prepare` again. |
| `Accepted` | No reply step ran: the scenario is off, was started with "Run once", or a re-import reset its schedule to "every 15 minutes". | IT switches it On and sets scheduling to "Immediately as data arrives" (re-check after every import). |

Common failures:
- **Create Google Doc · `[400] Conversion ... not supported`:** the notes reached Drive in the wrong form. They must be the .docx as a file (`toBinary(log_docx_base64; "base64")`), converted to Google Docs.
- **`Validation failed`** on the notes upload: the request had no `log_docx_base64` (a hand-written test request).
- **Download MP3:** the ElevenLabs link expired. Refresh it with `creative_get_flow_run_status` (free) and resend.
- **Folder search or create:** the company Google account lost access to the root folder, or its connection needs reauthorizing.

## Setting it up (IT, once)

Claude does this through connectors; the steps, calls and checks are in **`IT_SETUP.md`** (I1 to I13). In short: the episode folder and the error log with its Dashboard, Sheet1, Replies and Feedback tabs (Google Drive and Sheets); the webhook (`hooks_create`); the three connections with one credential request the admin authorizes; the main scenario from `make_setup.py prepare --compact` then `make_setup.py connect`, created with `scenarios_create` and activated; the relay from `make_setup.py relay`; the feedback scenario from `make_setup.py feedback`; and a ping through the relay. The main blueprint is about 63 KB with the renderer embedded, which is too much to pass through the connector reliably: Claude prepares the importable file and the admin imports it in Make's editor (IT_SETUP.md I7).

To set it up by hand in Make's editor instead: import the prepared full blueprint (Create a new scenario › ⋯ › Import Blueprint), select the three connections (Google Drive and Google Sheets: the company Google account; Microsoft 365 Email: the sender mailbox), add a new webhook in [1], keep **Process data in order off**, scheduling "Immediately as data arrives", switch it **On** (saving an import resets the schedule to every 15 minutes: set it back), then export it and run `make_setup.py check <file> company.json`: no FAIL.

## Still open

1. **Done October 15:** every working step now has its error route, and the October 15 export (blueprint 9) passes `make_setup.py check` with no FAIL. Live tests: a ping with the key answered 200 `ok`; a wrong key and a missing key both answered 401. **Full brief, October 15:** Make created the person's folder (named by email), saved the MP3 and the notes (converted to a Google Doc named with `log_title`), shared both "anyone with the link", sent the email and replied 200 `email_sent: true` with both links, in about 15 seconds. Blueprint 11 (the same day) changed only the canvas layout. Not yet tested: a rerun of the same day (the cleanup lanes) and a calendar-only day. v10 adds the cleanup filters (above).
   - Cosmetic, live scenario only: the folder search's error-log row [103] writes the error type in "Failed Step" and stores the sheet ID with its folder path. It logs to the same sheet; the bundled blueprint has it tidied.
2. **Public view links** are on purpose (no sign-in), but a forwarded link opens for anyone. Fine for a daily brief; don't put anything more sensitive through this path.
3. **Phase 1 values:** the root folder and error log are on a team member's Google account until the handover to IT.
4. **Recipient check (v10.1, reverses the October 15 decision).** The key ships inside every copy of the company edition, so the key alone was a weak gate: anyone with the ZIP could send any HTML from the company mailbox to any address. Make now accepts only one address at a `recipient_domains` domain (default `email_domains`) for `to` and `person_email`. No address is typed into the scenario, so it still works for any person at the company. If the key leaks, IT generates a new one, runs `prepare` and `connect`, updates the scenario and rebuilds the edition (done October 15, v10.1).
