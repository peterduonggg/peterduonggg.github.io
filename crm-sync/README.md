# Facility ownership sync

Healthcare facilities change owners often, and the CRM rarely keeps up. When an operator buys a building, the CRM still lists the old parent company, reps pitch the wrong decision-maker, and one facility can end up as two accounts.

This Google Apps Script app reads an operator's public website, finds every facility it lists, matches each one to the CRM, and turns every difference into a proposal with evidence. **Nothing is written until a person approves that specific change.**

## What it catches

| Type | Meaning |
|---|---|
| CHOW | Facility changed owner but the old account has revenue and an open balance: keep the old account untouched, create a new one under the operator and link them |
| REPARENT | Listed on the operator's website but filed under another parent (or none) |
| SOLD | Under the operator in the CRM, but another operator now has an account at the same address |
| DUPLICATE | Two accounts for one facility: the survivor is kept, the other is marked inactive and points to it (never deleted) |
| UPDATE | Right parent, wrong name, address, care type or status |
| CREATE | On the website, not in the CRM |
| CONTACT | The facility's administrator is missing or different |
| STALE | Under the operator in the CRM but no longer on its website: flagged Needs Review, never guessed |

## How it works

1. **Discovery** (works on most operator websites without custom code): the site's `sitemap.xml`, listing pages with "Next" pagination, and the homepage, where acquisitions are often announced before the directory updates. A page counts as a facility when its path matches `CFG.DISCOVERY.LOCATION_PATH` (`/locations/…`, `/communities/…`, `/centers/…`, `/campus/…` and similar).
2. **Parsing**: schema.org JSON-LD first (most facility sites publish name, address and phone this way for search engines), then labeled fields (`Address`, `Phone`, `Administrator`), then a plain-text US address and phone pattern. Anything that can't be fully parsed becomes a warning, never a guess.
3. **Matching**: addresses are normalized (NW = Northwest, Street = St), then matched from strongest evidence to weakest: street and ZIP, house number and ZIP, a near-identical name in the same city, then phone.
4. **Review app** (`Review.html`): one card per proposal with the evidence and the exact CRM operations it would run. Approve, reject or edit; bulk-approve safe changes.
5. **Write**: approved changes push to the CRM through its REST API, or export as a Salesforce Data Loader file (inserts first, then updates). Before every write it re-checks the live record and stops if it changed since the scan. Every change is logged and can be undone, and a re-run never proposes a decided item twice.

## Setup

1. Create a Google Sheet, then Extensions → Apps Script. Add `Code.gs`, `Review.html` and `appsscript.json` from this folder.
2. Reload the sheet. In the **Ownership Sync** menu choose **Set operator website** and enter the website, the operator's name and its parent account name in the CRM.
3. **Practice mode** (the default): paste a CRM export into the `Practice CRM · Accounts` and `Practice CRM · Contacts` tabs (columns as in the header). Run **Check for changes**, then **Open review app**.
4. **Live mode**: in Script Properties set `OS_API_BASE` to a CRM REST API with `/accounts` and `/contacts` (GET with `page`/`page_size`, POST, PATCH) and save a token with **Set CRM API token**. Or stay in practice mode and use the Salesforce Data Loader export.
5. Optional: **Turn on daily schedule** to check the website every morning.

If a website uses unusual paths, adjust `CFG.DISCOVERY.LOCATION_PATH` and `DIRECTORY_PATHS` at the top of `Code.gs`.

## Results on a real run

35 of 35 locations ended with exactly one active, correct account; 38 changes proposed, 37 approved and 1 rejected; 0 records deleted. A direct audit of the CRM after the push confirmed that nothing outside the plan was touched.

Built by Peter Duong with Claude.
