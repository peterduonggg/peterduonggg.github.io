# Calendar Podcast: setup checklists

Two checklists: **IT**, once per company, and **each person**, once each. Claude runs both with real tool calls and reports PASS / WARN / FAIL (`IT_SETUP.md` and `ONBOARDING.md`); this page is the printable version.

## Part 1. IT setup (once)

### A. Accounts IT owns
- [ ] **Make.com** account for the company on a **paid plan (Core or higher)**: the main scenario's Code module needs it, and the Free plan stops at 2 scenarios (the skill uses 3).
- [ ] **Sender mailbox** in Microsoft 365 that Make sends every brief from (for example a shared "daily brief" mailbox), with Microsoft Entra admin consent for Make to send mail.
- [ ] **Company Google account** that owns the files. It allows "anyone with the link" sharing (some Workspace domains block it) and has room (about 4 MB per person per day).
- [ ] **ElevenLabs** company workspace with the company voice (Mia, `052jzHJceQiZr7ltnY0C`) and a seat for each person.
- [ ] **Microsoft Entra admin consent** for Claude's Microsoft 365 connector, if the tenant requires it.

### B. Google Drive
- [ ] One **root folder** for the briefs. Make creates a subfolder per person inside it, named by their email.
- [ ] An **error-log Google Sheet** made from `assets/make/error_log_template.xlsx` (uploaded and saved as Google Sheets). Keep the tab name `Sheet1` and its three headers (Timestamp, Failed Step, Error Message) as they are.

### C. Make scenarios (Claude does them through connectors: IT_SETUP.md I5 to I9)
- [ ] Make, Google Drive and Google Sheets connectors connected in Claude; the Make team ID in `company.json` (`make_team_id`).
- [ ] Error log has **Dashboard**, **Sheet1** (Timestamp, Failed Step, Error Message), **Replies** (Timestamp, Request, Status, Reply, Started) and **Feedback** (Timestamp, Request, Person, Rating, Comment).
- [ ] Shared **key** in `company.json`.
- [ ] New **webhook** created; its URL in `company.json`.
- [ ] Three **connections** authorized with the one credential-request link: Google Drive and Google Sheets (the company Google account), Microsoft 365 Email (the sender mailbox).
- [ ] **Main scenario** imported from the prepared blueprint (Make editor › Import Blueprint), active, not invalid; ID in `make_main_scenario_id`. `make_setup.py check`: no FAIL (cleanup filters, recipient check, renderer identical to the skill's).
- [ ] **Relay scenario** created, interface set, active; ID in `make_relay_scenario_id`.
- [ ] **Feedback scenario** created and active; its webhook URL in `make_feedback_url`; a test link shows the thank-you page and writes a Feedback row.
- [ ] Ping through the relay: the Replies tab shows 200 and `{"ok":true,"mode":"ping"}`.
- [ ] People who will use the connector route are members of the Make team and can edit the error log.
- **Known and accepted:** the links are "anyone with the link" on purpose (no sign-in); a forwarded link opens for anyone.

### D. Branding
- [ ] The two logo PNGs (`assets/email/assets/acme-logo-green-500x80.png`, `-white-500x80.png`) at public HTTPS links that open the image itself (Google Drive `lh3` links or a company website), in `logo_url` and `logo_dark_url`.

### E. company.json
| Key | Value |
|---|---|
| company_name | |
| email_domains | |
| show_name / host_name | |
| report_subjects | "Daily Meeting Report", "CEO Agenda" (or none) |
| default_timezone | America/New_York |
| elevenlabs_voice_id / elevenlabs_model | 052jzHJceQiZr7ltnY0C / eleven_multilingual_v2 |
| make_webhook_url | |
| make_key | (generated) |
| logo_url / logo_dark_url | |
| it_contact | (required in practice: every "ask IT" message names it) |
| delivery_route | auto |
| make_team_id / make_main_scenario_id / make_relay_scenario_id | |
| admin: make_drive_account, make_sender_mailbox, drive_root_folder, make_error_log_sheet | |

### F. Company edition
- [ ] `preflight.py company.json` passes (settings, webhook path, key, logos).
- [ ] Built with `assets/admin/build_company_edition.py ... -o calendar-podcast.plugin --skill-zip calendar-podcast.zip` and shared with the people who'll use it (or provisioned for everyone by an Enterprise Owner).
- [ ] On Team or Enterprise: the Microsoft 365 and ElevenLabs connectors enabled for the organization, Entra admin consent given once, and the network allowlist set (Part 2, first line).
- [ ] IT uploaded the company edition in their own account and Claude onboarded them through a first brief (Part 2).

## Part 2. Each person: onboarding (ONBOARDING.md)

The person uploads the company edition (Settings › Capabilities › Skills › Upload skill) and says "set up my calendar podcast". Claude runs these steps in order, checks each one itself, shows one fix at a time and waits. This list is the printable record.

- [ ] **O1 Code execution** on (Settings › Capabilities › Code execution and file creation).
- [ ] **O2 Company edition** installed, not the generic ZIP; any other calendar-podcast copy switched off.
- [ ] **O3 Network** (webhook route only; a WARN is fine on the connector route) reaches the Make webhook: Allow network egress (Pro, Max), or the Owner allowed the Make webhook host, `storage.googleapis.com` and `lh3.googleusercontent.com` (Team, Enterprise).
- [ ] **O4 Renderer** renders the sample brief (Python only; nothing to install).
- [ ] **O5 Microsoft 365** connected with the work account and switched on in the chat; the name and email Claude shows are theirs.
- [ ] **O5b Make connector route** (when `delivery_route` is connector or auto): Make connector signed in to a member of the company's Make team; Google Sheets can read the error log.
- [ ] **O6 ElevenLabs** connected to their seat in the company workspace; the company voice is listed.
- [ ] **O7 Preferences** saved in their OneDrive as `Calendar Podcast/preferences.json` (name to say; delegate access if they run it for someone else), with the `onboarded` mark.
- [ ] **O8 The day** found (report or calendar).
- [ ] **O9 First brief** arrived in their inbox; checked on their main devices (`assets/email/QA_CHECKLIST.md`).
- [ ] **O10 Schedule** created, if wanted.

## Sign-off
| Part | Done by | Date |
|---|---|---|
| IT A–D. Accounts, Drive, Make, branding | | |
| IT E–F. company.json and company edition | | |
| Pilot people set up | | |
