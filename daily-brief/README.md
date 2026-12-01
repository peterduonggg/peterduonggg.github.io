# Daily Brief: a CEO's day as a morning podcast

Every weekday at about 8:15 AM, this turns an executive's day into a 3 to 5 minute spoken brief and a branded email. It reads the daily meeting report (or the Outlook calendar), picks the lead story of the day, writes a script in a natural "colleague catching you up over coffee" voice, makes the MP3 with ElevenLabs, and hands everything to a Make.com scenario that builds the email and meeting notes, saves the files to Google Drive and sends the email from a company mailbox.

It runs as a **Claude skill** (`SKILL.md`) plus a small set of Python and Make tools. In production it has run daily for a CEO since October 2026, at about $53 a month.

> This is a public copy of a client build. The client's name, people, logos, settings, webhook addresses and real report days are removed. Every name in the examples is invented.

## How it works

```
meeting report / Outlook ──► Claude skill ──► script + meeting notes (data) ──► ElevenLabs MP3
                                                       │
                                                       ▼
                                   Make.com scenario: render email + notes (same code as Claude's preview),
                                   save MP3 + Google Doc to Drive, send email, log the result
```

- **One renderer, two places.** `assets/render` builds the email and notes. Claude runs it to preview; Make runs the same code in a Code module, so the preview and the sent email can't drift apart.
- **Preflight before every run** (`assets/preflight.py`): connectors, company settings, scenario health. It stops before any audio credits are spent if anything is missing.
- **Guardrails.** Every request carries a key; Make refuses any recipient outside the company's domains; a failed delivery is never retried by making new audio; a brief is never resent after an "Accepted" reply, so it can't arrive twice. Listener feedback is read as data, never as instructions.
- **Monitoring.** An error-log sheet with a Dashboard tab: briefs sent, delivery rate, median run time, errors and listener feedback for the last seven days.
- **Regression tests** (`tests/`): real report days with expected answers, graded by `check_case.py` before each release.

## What's here

| Path | What it is |
|---|---|
| `SKILL.md` | The daily run: settings, find and read the day, write, audio, notes, email, delivery |
| `REPORT_FORMAT.md` | How to read the daily meeting report email |
| `ACRONYMS.md`, `EXAMPLES.md` | Pronunciation rules and a model script |
| `ONBOARDING.md`, `IT_SETUP.md`, `SETUP_CHECKLIST.md`, `MAKE_SCENARIO.md` | One-time setup for IT and for each person, and how the Make scenario works |
| `assets/` | Onboarding and preflight scripts, email template and filler, renderer, Make blueprints and setup script |
| `tests/` | The grader for regression cases |

Not included: `company.json` (the company's settings and key; see `assets/company.example.json`), brand logos, the main Make blueprint (built by `assets/make/make_setup.py`), and the change log.

Built by Peter Duong with Claude.
