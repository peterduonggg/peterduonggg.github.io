/**
 * Facility ownership sync (Google Apps Script)
 *
 * Reads a healthcare operator's public website (every facility it lists), compares it with the
 * CRM, and turns each difference into a proposal that a reviewer approves or rejects in the review
 * app (Review.html). Nothing is written to the CRM without an approval. State lives in this
 * spreadsheet:
 *   Proposals  one row per proposal (the review log / audit trail)
 *   Runs       one row per pipeline run
 *   Overrides  reviewer choices of which duplicate record to keep
 *
 * Setup: Ownership Sync menu → "Set operator website", then "Check for changes". Practice mode
 * (the default) runs against a copy of the CRM kept in this spreadsheet, so you can try it safely.
 * Live mode needs a CRM REST API (see README) or uses the Salesforce Data Loader export.
 */

// ============================== CONFIG ==============================
// Everything specific to one operator lives here or in Script Properties (menu → Settings).

const CFG = {
  SITE_BASE: '',                                   // e.g. https://www.example-senior-living.com (menu → Set operator website)
  OPERATOR: 'Example Senior Living',               // short name shown in the app
  PARENT_NAME: 'Example Senior Living (Parent Account)', // the operator's parent account name in the CRM
  OPERATOR_HQ: '',                                 // optional, used in the sales summary
  DAILY_HOUR: 6,
  // Google stops any script after 6 minutes. Push stops starting new changes after this long and
  // saves progress, so an interrupted push can never leave changes written but unrecorded.
  PUSH_BUDGET_MS: 4 * 60 * 1000,
  // How to find facility pages. Discovery tries each source and merges what it finds.
  DISCOVERY: {
    SITEMAP: true,                                 // read /sitemap.xml (and nested sitemaps) first
    DIRECTORY_PATHS: ['/locations', '/communities', '/find-a-location', '/our-locations'], // listing pages to crawl
    HOMEPAGE: true,                                // new acquisitions are often announced on the homepage first
    // A URL is a facility page if its path matches this. Adjust per site (e.g. /centers/, /campus/).
    LOCATION_PATH: /\/(locations?|communities|community|centers?|facilities|facility|campus(es)?|properties)\/[a-z0-9][a-z0-9\-\/]*$/i,
    MAX_PAGES: 400,
  },
  // Website care offering -> CRM care_type picklist value (matched anywhere in the page text)
  CARE_MAP: {
    'assisted living': 'Assisted Living',
    'memory support': 'Memory Care',
    'memory care': 'Memory Care',
    'short-term rehabilitation': 'Skilled Nursing',
    'skilled nursing': 'Skilled Nursing',
    'independent living': 'Independent Living',
    'post-acute': 'Skilled Nursing',
    'long-term care': 'Skilled Nursing',
  },
};

const TYPES = {
  CHOW: 'Wrong parent + billing history: CHOW (new account, old preserved)',
  SOLD: 'Under the operator in CRM, facility now owned by another operator',
  REPARENT: 'Wrong parent: re-parent existing account to the operator',
  DUPLICATE: 'Duplicate account: mark Inactive + duplicate_of',
  UPDATE: 'Match needs field fixes (name / address / care type / status)',
  CREATE: 'On website, no CRM account yet',
  CONTACT: 'Facility contact missing or different in CRM contacts',
  STALE: 'Under the operator in CRM, no longer on its website',
  CONFIRMED: 'Confident match, nothing to change',
};
const TYPE_ORDER = ['CHOW', 'SOLD', 'REPARENT', 'DUPLICATE', 'UPDATE', 'CREATE', 'CONTACT', 'STALE', 'CONFIRMED'];
const STATUSES = ['Active', 'Inactive', 'Needs Review'];
const UNDO_MARK = '[ownership-sync undo]';
const EDITABLE = {
  create: ['name', 'billing_street', 'billing_city', 'billing_state', 'billing_zip', 'care_type', 'phone', 'note'],
  patch: ['name', 'billing_street', 'billing_city', 'billing_state', 'billing_zip', 'care_type', 'phone', 'note', 'status'],
  create_contact: ['name', 'title'],
  patch_contact: ['name', 'title'],
};

function settings_() {
  const p = PropertiesService.getScriptProperties();
  const site = (p.getProperty('OS_SITE_BASE') || CFG.SITE_BASE).replace(/\/+$/, '');
  const api = (p.getProperty('OS_API_BASE') || '').replace(/\/+$/, '');
  return { token: p.getProperty('OS_TOKEN') || '', site: site, api: api,
           operator: p.getProperty('OS_OPERATOR') || CFG.OPERATOR,
           parentName: p.getProperty('OS_PARENT_NAME') || CFG.PARENT_NAME };
}

// ============================== MENU / ENTRY POINTS ==============================

function onOpen() {
  rememberSpreadsheet_();
  SpreadsheetApp.getUi().createMenu('Ownership Sync')
    .addItem('Open review app', 'openReviewApp')
    .addItem('Check for changes', 'menuRunPipeline')
    .addSeparator()
    .addItem('Set operator website', 'setOperatorMenu')
    .addItem('Set CRM API token (live mode)', 'setToken')
    .addItem('Turn on daily schedule', 'installDailyTrigger')
    .addItem('Turn off daily schedule', 'removeDailyTrigger')
    .addToUi();
}

function openReviewApp() {
  rememberSpreadsheet_();
  const html = HtmlService.createHtmlOutputFromFile('Review')
    .setWidth(1280).setHeight(860).setTitle('Ownership sync review');
  SpreadsheetApp.getUi().showModalDialog(html, 'Facility ownership sync');
}

/** Optional: Deploy → New deployment → Web app, to open the review app in its own browser tab. */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Review')
    .setTitle('Ownership sync review')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function setToken() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('CRM API token', 'Paste your CRM API token. It is stored in Script Properties, not in the sheet.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const t = r.getResponseText().trim();
  if (!t || t.length < 8) { ui.alert('That does not look like a token.'); return; }
  PropertiesService.getScriptProperties().setProperty('OS_TOKEN', t);
  const me = liveCrm_('get', '/accounts?page_size=1&page=1');
  ui.alert('Token saved. CRM says: ' + (me && me.message ? me.message : 'OK'));
}

function setOperatorMenu() {
  const ui = SpreadsheetApp.getUi(); const p = PropertiesService.getScriptProperties();
  const a = ui.prompt('Operator website', 'The operator\'s website, e.g. https://www.example-senior-living.com', ui.ButtonSet.OK_CANCEL);
  if (a.getSelectedButton() !== ui.Button.OK) return;
  const b = ui.prompt('Operator name', 'Short name shown in the app, e.g. Example Senior Living', ui.ButtonSet.OK_CANCEL);
  if (b.getSelectedButton() !== ui.Button.OK) return;
  const c = ui.prompt('Parent account', 'The operator\'s parent account name in the CRM, exactly as written there', ui.ButtonSet.OK_CANCEL);
  if (c.getSelectedButton() !== ui.Button.OK) return;
  const r = saveSettings({ site: a.getResponseText(), operator: b.getResponseText(), parent: c.getResponseText() });
  ui.alert(r.message);
}

/** Called by the menu and the review app's setup screen. */
function saveSettings(o) {
  const p = PropertiesService.getScriptProperties();
  let site = String(o.site || '').trim().replace(/\/+$/, '');
  if (site && !/^https?:\/\//.test(site)) site = 'https://' + site;
  if (!/^https:\/\/[^\s\/]+\.[^\s\/]+/.test(site)) return { ok: false, message: 'That does not look like a website address.' };
  p.setProperty('OS_SITE_BASE', site);
  if (o.operator) p.setProperty('OS_OPERATOR', String(o.operator).trim());
  if (o.parent) p.setProperty('OS_PARENT_NAME', String(o.parent).trim());
  if (o.api) p.setProperty('OS_API_BASE', String(o.api).trim().replace(/\/+$/, ''));
  ensurePracticeTabs_();
  return { ok: true, message: 'Saved. Practice mode is on: paste a CRM export into the "Practice CRM · Accounts" and "Practice CRM · Contacts" tabs (or connect a CRM API), then run "Check for changes".' };
}

/** Ready to run: a website is set, and either practice data or a live CRM token exists. */
function ready_() {
  const s = settings_();
  if (!s.site) return false;
  return mode_() === 'practice' ? true : !!(s.api && s.token);
}

function menuRunPipeline() {
  const out = runPipeline();
  SpreadsheetApp.getUi().alert(out.message);
}

function installDailyTrigger() {
  removeDailyTrigger(true);
  ScriptApp.newTrigger('dailyRun').timeBased().atHour(CFG.DAILY_HOUR).everyDays(1).create();
  SpreadsheetApp.getUi().alert('Daily schedule on: the pipeline will run every day around ' + CFG.DAILY_HOUR +
    ':00. It only creates proposals; nothing is written to the CRM without approval.');
}

function removeDailyTrigger(silent) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyRun') ScriptApp.deleteTrigger(t);
  });
  if (silent !== true) SpreadsheetApp.getUi().alert('Daily schedule off.');
}

/** Called by the daily time-based trigger. Proposes only; never writes to the CRM. */
function dailyRun() {
  runPipeline();
}

// ============================== HTTP ==============================

function mode_() { return PropertiesService.getScriptProperties().getProperty('OS_MODE') || 'practice'; }
function target_() { return mode_() === 'practice' ? 'the PRACTICE CRM' : 'the real CRM'; }
function name_(base) { return mode_() === 'practice' ? 'Practice · ' + base : base; }

/** All CRM calls go through here. Practice mode never touches the real CRM. */
function crm_(method, path, body) {
  return mode_() === 'practice' ? practiceCrm_(method, path, body) : liveCrm_(method, path, body);
}

function liveCrm_(method, path, body) {
  const s = settings_();
  if (!s.api) throw new Error('No CRM API address yet. Use Ownership Sync → Settings, or stay in practice mode and use the Salesforce export.');
  if (!s.token) throw new Error('No CRM API token yet. Use Ownership Sync → Set CRM API token.');
  const opt = { method: method, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + s.token } };
  if (body !== undefined) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
  for (let i = 0; i < 3; i++) {
    const r = UrlFetchApp.fetch(s.api + path, opt);
    const code = r.getResponseCode();
    if (code >= 200 && code < 300) { const t = r.getContentText(); return t ? JSON.parse(t) : null; }
    // Retry reads only. A retried create could make a duplicate account.
    if (method === 'get' && [429, 500, 502, 503, 504].indexOf(code) >= 0 && i < 2) { Utilities.sleep(1500 * (i + 1)); continue; }
    throw new Error('CRM ' + method.toUpperCase() + ' ' + path + ' failed (' + code + '): ' + r.getContentText().slice(0, 300));
  }
}

function crmList_(path) {
  const out = [];
  for (let page = 1; page < 100; page++) {
    const j = crm_('get', path + (path.indexOf('?') >= 0 ? '&' : '?') + 'page_size=100&page=' + page);
    const rows = j.data || [];
    Array.prototype.push.apply(out, rows);
    if (!rows.length || out.length >= (j.total || 0)) break;
  }
  return out;
}

const CRM = {
  accounts: function () { return crmList_('/accounts'); },
  contacts: function () { return crmList_('/contacts'); },
  getAccount: function (id) { return crm_('get', '/accounts/' + id); },
  getContact: function (id) { return crm_('get', '/contacts/' + id); },
  updateAccount: function (id, f) { return crm_('patch', '/accounts/' + id, f); },
  updateContact: function (id, f) { return crm_('patch', '/contacts/' + id, f); },
  createAccount: function (f) { return crm_('post', '/accounts', f); },
  createContact: function (f) { return crm_('post', '/contacts', f); },
};

function site_(path) {
  const r = UrlFetchApp.fetch(settings_().site + path, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Website ' + path + ' returned ' + r.getResponseCode());
  return r.getContentText();
}

// ============================== SCRAPER ==============================
// Works on most operator websites without custom code:
//   Discovery  sitemap.xml (and nested sitemaps), listing pages with "Next" pagination, and the
//              homepage (new acquisitions are often announced there before the directory updates).
//              A URL counts as a facility page when its path matches CFG.DISCOVERY.LOCATION_PATH.
//   Parsing    schema.org JSON-LD first (most facility sites publish name, address and phone this
//              way for search engines), then label/value pairs (<dt>/<dd>, "Address:" rows), then a
//              plain-text US address and phone pattern as a last resort.
// Every page is parsed the same way, and anything that can't be fully parsed becomes a warning,
// never a guess.

function unescape_(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&#39;|&#x27;|&rsquo;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); });
}
function stripTags_(s) {
  return unescape_(String(s || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}
function oneLine_(s) { return stripTags_(s).replace(/\s+/g, ' ').trim(); }

function fetchText_(url) {
  try {
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (ownership-sync)' } });
    return r.getResponseCode() === 200 ? r.getContentText() : '';
  } catch (e) { return ''; }
}

/** Absolute, same-site URL without query or fragment, or null. */
function normUrl_(href, base) {
  if (!href) return null;
  href = unescape_(href).trim();
  if (/^(mailto|tel|javascript):/i.test(href) || href.charAt(0) === '#') return null;
  const origin = base.match(/^https?:\/\/[^\/]+/)[0];
  let u = /^https?:\/\//i.test(href) ? href : (href.charAt(0) === '/' ? origin + href : origin + '/' + href);
  u = u.split('#')[0].split('?')[0].replace(/\/+$/, '');
  const host = function (x) { return (x.match(/^https?:\/\/([^\/]+)/i) || [])[1].replace(/^www\./, '').toLowerCase(); };
  return host(u) === host(origin) ? u : null;
}
function pathOf_(u) { return (u.match(/^https?:\/\/[^\/]+(\/.*)?$/) || [])[1] || '/'; }
function isLocationUrl_(u) { return CFG.DISCOVERY.LOCATION_PATH.test(pathOf_(u)); }

function linksIn_(html, base) {
  const out = []; const re = /href\s*=\s*["']([^"']+)["']/gi; let m;
  while ((m = re.exec(html))) { const u = normUrl_(m[1], base); if (u) out.push(u); }
  return uniq_(out);
}
function nextLink_(html, base) {
  const rel = html.match(/<a[^>]+rel=["']next["'][^>]*href=["']([^"']+)["']/i) || html.match(/<a[^>]+href=["']([^"']+)["'][^>]*rel=["']next["']/i);
  if (rel) return normUrl_(rel[1], base);
  const txt = html.match(/<a[^>]+href=["']([^"']+)["'][^>]*>\s*(?:Next|Next page|›|»)\s*</i);
  if (!txt) return null;
  // keep the query string for pagination links
  const raw = unescape_(txt[1]);
  const origin = base.match(/^https?:\/\/[^\/]+/)[0];
  return /^https?:/i.test(raw) ? raw : origin + (raw.charAt(0) === '/' ? '' : '/') + raw;
}

function fromSitemap_(base) {
  const found = []; const queue = [base + '/sitemap.xml', base + '/sitemap_index.xml']; const seen = {};
  while (queue.length && Object.keys(seen).length < 25) {
    const url = queue.shift(); if (seen[url]) continue; seen[url] = true;
    const xml = fetchText_(url); if (!xml) continue;
    const locs = []; const re = /<loc>\s*([^<]+?)\s*<\/loc>/gi; let m;
    while ((m = re.exec(xml))) locs.push(unescape_(m[1]));
    if (/<sitemapindex/i.test(xml)) locs.forEach(function (l) { queue.push(l); });
    else locs.forEach(function (l) { const u = normUrl_(l, base); if (u && isLocationUrl_(u)) found.push(u); });
  }
  return uniq_(found);
}

function scrape_() {
  const base = settings_().site;
  if (!base) throw new Error('No operator website yet. Use Ownership Sync → Set operator website.');
  const found = {}; const stats = {}; const D = CFG.DISCOVERY;
  const add = function (u, source) { (found[u] = found[u] || {})[source] = true; };

  if (D.SITEMAP) { const sm = fromSitemap_(base); sm.forEach(function (u) { add(u, 'sitemap'); }); stats.sitemap = sm.length; }

  // Listing pages: crawl each that exists, following "Next" links.
  let pages = 0;
  D.DIRECTORY_PATHS.forEach(function (p) {
    let url = base + p; const seen = {};
    while (url && !seen[url] && pages < 60) {
      seen[url] = true; const html = fetchText_(url); if (!html) break; pages++;
      const listed = oneLine_(html).match(/(\d+)\s+(?:communities|locations|centers|facilities|campuses)\b/i);
      if (listed && !stats.directory_listed) stats.directory_listed = +listed[1];
      linksIn_(html, base).filter(isLocationUrl_).forEach(function (u) { add(u, 'directory'); });
      url = nextLink_(html, base);
    }
  });
  stats.directory_pages = pages;

  let home = '';
  if (D.HOMEPAGE) {
    home = fetchText_(base + '/');
    const claim = oneLine_(home).match(/(?:serve|operate|across)\s+(\d+)\s+(?:communities|locations|centers|facilities|campuses)/i);
    if (claim) stats.homepage_claims = +claim[1];
    linksIn_(home, base).filter(isLocationUrl_).forEach(function (u) { add(u, 'homepage'); });
  }

  // Drop index pages (a URL that is the parent of other found URLs is a listing, not a facility).
  let urls = Object.keys(found).sort();
  urls = urls.filter(function (u) { return !urls.some(function (v) { return v !== u && v.indexOf(u + '/') === 0; }); });
  urls = urls.slice(0, D.MAX_PAGES);

  const warnings = []; const locations = []; const texts = [];
  for (let i = 0; i < urls.length; i += 40) {
    const batch = urls.slice(i, i + 40);
    const resps = UrlFetchApp.fetchAll(batch.map(function (u) { return { url: u, muteHttpExceptions: true, followRedirects: true }; }));
    resps.forEach(function (r, j) {
      const u = batch[j];
      if (r.getResponseCode() !== 200) { warnings.push('Could not load ' + u); return; }
      const html = r.getContentText(); texts.push({ url: u, text: html });
      const loc = parseDetail_(html, u);
      if (!loc) return;                                         // not a facility page after all
      loc.sources = Object.keys(found[u]).sort();
      if (!loc.parse_ok) warnings.push('Could not fully parse ' + u);
      locations.push(loc);
    });
  }
  stats.scraped = locations.length;
  // Page fingerprints: a short hash of each page's content. Same hash = page unchanged since last run.
  const fpChanges = trackPageChanges_(texts.concat(home ? [{ url: base + '/', text: home }] : []));
  stats.pages_changed = fpChanges.changed; stats.pages_new = fpChanges.added; stats.pages_unchanged = fpChanges.same;
  const claimed = stats.homepage_claims || stats.directory_listed;
  if (claimed && claimed !== locations.length)
    warnings.push('The website says ' + claimed + ' locations; ' + locations.length + ' were found and parsed');
  if (!locations.length) warnings.push('No facility pages found. Check CFG.DISCOVERY.LOCATION_PATH and DIRECTORY_PATHS for this website.');
  return { locations: locations, stats: stats, warnings: warnings };
}

// ---------- page parsing

function jsonLd_(html) {
  const out = []; const re = /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi; let m;
  const walk = function (o) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (o['@graph']) walk(o['@graph']);
    if (o.address && (o.name || o.legalName)) out.push(o);
  };
  while ((m = re.exec(html))) { try { walk(JSON.parse(m[1].trim())); } catch (e) { /* skip bad block */ } }
  return out;
}

function labelPairs_(html) {
  const f = {}; let m;
  const dl = /<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi;
  while ((m = dl.exec(html))) f[oneLine_(m[1]).replace(/:$/, '').toLowerCase()] = m[2];
  const th = /<t[hd][^>]*>\s*([A-Za-z ]{3,30}):?\s*<\/t[hd]>\s*<td[^>]*>([\s\S]*?)<\/td>/gi;
  while ((m = th.exec(html))) f[oneLine_(m[1]).toLowerCase()] = f[oneLine_(m[1]).toLowerCase()] || m[2];
  return f;
}

const US_ADDR_ = /(\d{1,6}\s+[A-Za-z0-9 .'#\-]{2,60}?(?:[,\s]+(?:Suite|Ste\.?|Unit|Apt\.?|Bldg\.?|#)\s*[A-Za-z0-9\-]+)?)\s*[,\n]\s*([A-Za-z .'\-]{2,40}),\s*([A-Z]{2})\s+(\d{5})(?:-\d{4})?/;
const PHONE_ = /\(?\b(\d{3})\)?[\s.\-]*(\d{3})[\s.\-]*(\d{4})\b/;

function parseDetail_(html, url) {
  const loc = { slug: pathOf_(url), url: url, name: '', street: '', city: '', state: '', zip: '', phone: '', administrator: '', care_offerings: [] };
  // 1) schema.org JSON-LD
  const ld = jsonLd_(html).filter(function (o) { return o.address && (o.address.streetAddress || typeof o.address === 'string'); });
  if (ld.length) {
    const o = ld[0]; const a = typeof o.address === 'string' ? null : o.address;
    loc.name = String(o.name || o.legalName || '').trim();
    if (a) { loc.street = String(a.streetAddress || '').trim(); loc.city = String(a.addressLocality || '').trim();
             loc.state = String(a.addressRegion || '').trim().toUpperCase().slice(0, 2); loc.zip = String(a.postalCode || '').trim().slice(0, 5); }
    loc.phone = String(o.telephone || '').trim();
  }
  // 2) label/value pairs
  const f = labelPairs_(html);
  const lab = function (keys) { for (let i = 0; i < keys.length; i++) if (f[keys[i]]) return f[keys[i]]; return ''; };
  if (!loc.street) {
    const raw = stripTags_(lab(['address', 'location', 'street address']));
    const m = raw.match(US_ADDR_);
    if (m) { loc.street = m[1].trim(); loc.city = m[2].trim(); loc.state = m[3]; loc.zip = m[4]; }
  }
  if (!loc.phone) loc.phone = oneLine_(lab(['phone', 'main phone', 'telephone', 'tel']));
  loc.administrator = oneLine_(lab(['administrator', 'executive director', 'director', 'leadership']));
  // 3) plain-text fallbacks
  const text = stripTags_(html);
  if (!loc.street) { const m = text.match(US_ADDR_); if (m) { loc.street = m[1].trim(); loc.city = m[2].trim(); loc.state = m[3]; loc.zip = m[4]; } }
  if (!loc.phone) { const m = text.match(PHONE_); if (m) loc.phone = '(' + m[1] + ') ' + m[2] + '-' + m[3]; }
  if (!loc.administrator) {
    const m = text.match(/(?:Administrator|Executive Director)\s*[:\-–]?\s*\n?\s*([A-Z][a-zA-Z.'\-]+(?:\s[A-Z][a-zA-Z.'\-]+){1,2})/);
    if (m) loc.administrator = m[1];
  }
  if (!loc.name) loc.name = oneLine_((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]) ||
    unescape_((html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i) || [])[1] || '');
  // care offerings: any CARE_MAP phrase on the page
  const low = text.toLowerCase();
  loc.care_offerings = Object.keys(CFG.CARE_MAP).filter(function (k) { return low.indexOf(k) >= 0; });
  // a page with no address at all is a listing or content page, not a facility
  if (!loc.street && !ld.length) return null;
  loc.parse_ok = !!(loc.name && loc.street && loc.city && loc.state && loc.zip);
  return loc;
}

// ============================== NORMALIZATION ==============================

const STREET_ABBR = {
  street: 'st', avenue: 'ave', av: 'ave', road: 'rd', drive: 'dr', lane: 'ln', boulevard: 'blvd', court: 'ct',
  place: 'pl', parkway: 'pkwy', highway: 'hwy', pk: 'pike', pke: 'pike', circle: 'cir', terrace: 'ter',
  square: 'sq', north: 'n', south: 's', east: 'e', west: 'w', northwest: 'nw', northeast: 'ne',
  southwest: 'sw', southeast: 'se', saint: 'st', suite: 'ste',
};
const GENERIC = ['of', 'at', 'the', 'and', 'senior', 'living', 'care', 'center', 'nursing',
  'rehabilitation', 'health', 'assisted', 'memory', 'commons', 'village', 'place', 'campus', 'home',
  'retirement', 'community', 'communities', 'manor', 'gardens', 'estates'];

const N = {
  clean: function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); },
  street: function (s) { return N.clean(s).split(' ').filter(String).map(function (t) { return STREET_ABBR[t] || t; }).join(' '); },
  houseNumber: function (s) { const m = String(s || '').match(/^\s*(\d+)/); return m ? m[1] : ''; },
  isPoBox: function (s) { return /^\s*p\.?\s*o\.?\s*box\b/i.test(String(s || '')); },
  zip5: function (s) { const m = String(s || '').match(/^\s*(\d{5})/); return m ? m[1] : ''; },
  name: function (s) {
    s = String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/\brehab\b/g, 'rehabilitation')
      .replace(/\bcentre\b/g, 'center').replace(/\bhealthcare\b/g, 'health care').replace(/\bsr\b/g, 'senior');
    return N.clean(s).replace(/^the /, '');
  },
  nameSim: function (a, b) {
    a = N.name(a); b = N.name(b);
    if (!a || !b) return 0;
    const ta = uniq_(a.split(' ')), tb = uniq_(b.split(' '));
    const inter = ta.filter(function (t) { return tb.indexOf(t) >= 0; }).length;
    const jac = inter / uniq_(ta.concat(tb)).length;
    return Math.round(Math.max(seqRatio_(a, b), jac) * 1000) / 1000;
  },
  phone: function (s) { return String(s || '').replace(/\D/g, '').slice(-10); },
  careTypes: function (offerings) {
    const out = [];
    (offerings || []).forEach(function (o) {
      const v = CFG.CARE_MAP[String(o).trim().toLowerCase()];
      if (v && out.indexOf(v) < 0) out.push(v);
    });
    return out;
  },
  isParent: function (a) { return /\(Parent Account\)$/.test(a.name || ''); },
  distinctive: function (s) { const op = N.name(settings_().operator).split(' '); return uniq_(N.name(s).split(' ')).filter(function (t) { return t && GENERIC.indexOf(t) < 0 && op.indexOf(t) < 0; }); },
};

function uniq_(arr) { return arr.filter(function (v, i) { return v && arr.indexOf(v) === i; }); }

/** Ratcliff/Obershelp similarity (same idea as Python's difflib.SequenceMatcher.ratio). */
function seqRatio_(a, b) {
  function matches(a, b) {
    if (!a.length || !b.length) return 0;
    let best = 0, ai = 0, bj = 0;
    for (let i = 0; i < a.length; i++) {
      for (let j = 0; j < b.length; j++) {
        let k = 0;
        while (i + k < a.length && j + k < b.length && a[i + k] === b[j + k]) k++;
        if (k > best) { best = k; ai = i; bj = j; }
      }
    }
    if (!best) return 0;
    return best + matches(a.slice(0, ai), b.slice(0, bj)) + matches(a.slice(ai + best), b.slice(bj + best));
  }
  return (2 * matches(a, b)) / (a.length + b.length);
}

// ============================== MATCHER ==============================

function hasBillingHold_(a) { return Number(a.lifetime_revenue || 0) > 0 && Number(a.outstanding_ar || 0) > 0; }
function money_(n) { return '$' + Math.round(Number(n || 0)).toLocaleString('en-US'); }
// Notes are APPENDED at write time (op.note_add), never overwritten, and never part of a guard,
// so several approved changes to one account can each add their line.
function noteText_(text, today) { return '[Ownership sync ' + today + '] ' + text; }
function pn_(n) { return String(n || '').replace(' (Parent Account)', '') || 'no parent'; }
function addr_(o) { return [o.street || o.billing_street, o.city || o.billing_city, (o.state || o.billing_state) + ' ' + (o.zip || o.billing_zip)].join(', '); }
function noteLine_(existing, text, today) { const l = '[ownership-sync ' + today + '] ' + text; return existing ? existing + '\n' + l : l; }
function pick_(o, keys) { const r = {}; keys.forEach(function (k) { r[k] = o[k] === undefined ? null : o[k]; }); return r; }
function summary_(a) {
  return pick_(a, ['account_id', 'name', 'billing_street', 'billing_city', 'billing_state', 'billing_zip', 'care_type',
    'phone', 'parent_name', 'status', 'lifetime_revenue', 'outstanding_ar', 'note']);
}
function stableStringify_(v) {
  if (Array.isArray(v)) return '[' + v.map(stableStringify_).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stableStringify_(v[k]); }).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}
function fingerprint_(sig) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, stableStringify_(sig), Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('').slice(0, 16);
}
function cmpTuple_(x, y) {
  for (let i = 0; i < x.length; i++) {
    if (x[i] === y[i]) continue;
    return x[i] > y[i] ? 1 : -1;
  }
  return 0;
}

function Matcher(locations, accounts, contacts, overrides, today) {
  this.locations = locations;
  this.overrides = overrides || {};
  this.today = today;
  this.contactsByAcct = {};
  const self = this;
  (contacts || []).forEach(function (c) { (self.contactsByAcct[c.account_id] = self.contactsByAcct[c.account_id] || []).push(c); });
  const parents = accounts.filter(function (a) { return a.name === settings_().parentName; });
  if (parents.length !== 1) throw new Error('Expected exactly one "' + settings_().parentName + '" account, found ' + parents.length);
  this.pid = parents[0].account_id;
  // Eligible facilities: not parents, not already resolved duplicates, not CHOW'd (their current
  // account represents them), not records retired by an undo.
  this.facilities = accounts.filter(function (a) {
    return !N.isParent(a) && !a.duplicate_of_account && !a.successor_account &&
      !(a.status === 'Inactive' && String(a.note || '').indexOf(UNDO_MARK) >= 0);
  });
}

Matcher.prototype.score = function (loc, a) {
  const reasons = [];
  const sameZip = N.zip5(loc.zip) === N.zip5(a.billing_zip);
  const sameCity = N.clean(loc.city) === N.clean(a.billing_city) && loc.state.toUpperCase() === String(a.billing_state || '').toUpperCase();
  const exactAddr = N.street(loc.street) === N.street(a.billing_street) && (sameZip || sameCity);
  const ls = uniq_(N.street(loc.street).split(' ')), as = uniq_(N.street(a.billing_street).split(' '));
  const overlap = ls.filter(function (t) { return as.indexOf(t) >= 0; }).length / Math.max(1, uniq_(ls.concat(as)).length);
  const numZip = !!N.houseNumber(loc.street) && N.houseNumber(loc.street) === N.houseNumber(a.billing_street) && sameZip && overlap >= 0.5;
  const sim = N.nameSim(loc.name, a.name);
  const phone = !!N.phone(loc.phone) && N.phone(loc.phone) === N.phone(a.phone);
  if (exactAddr) reasons.push('street address matches' + (sameZip ? ' (same ZIP)' : ' (same city/state, ZIP differs)'));
  else if (numZip) reasons.push('same house number + ZIP, similar street');
  if (sim >= 0.85) reasons.push('name similarity ' + sim.toFixed(2));
  if (phone) reasons.push('phone matches website');
  if (sameCity && !exactAddr) reasons.push('same city/state');
  const isCand = exactAddr || numZip || (sim >= 0.85 && sameCity) || (phone && sameCity);
  const conf = exactAddr && (sim >= 0.8 || phone) ? 'high' : (exactAddr || (sim >= 0.85 && sameCity)) ? 'medium' : 'low';
  return { isCand: isCand, exactAddr: exactAddr, sim: sim, phone: phone, sameCity: sameCity, reasons: reasons, confidence: conf };
};

Matcher.prototype.survivorKey = function (c) {
  const a = c.acct, s = c.score;
  const billing = Number(a.lifetime_revenue || 0) > 0 || Number(a.outstanding_ar || 0) > 0;
  return [billing ? 1 : 0, a.parent_id === this.pid ? 1 : 0, s.phone ? 1 : 0, s.exactAddr ? 1 : 0, s.sim,
    a.status === 'Active' ? 1 : 0, a.account_id];
};

Matcher.prototype.fieldDiff = function (loc, a) {
  // Names compared exactly (the website is the source of truth for the brand name reps search by);
  // addresses compared normalized so "Blvd" vs "Boulevard" is not noise.
  const ch = {};
  if (loc.name.trim() !== String(a.name || '').trim()) ch.name = loc.name;
  if (N.street(loc.street) !== N.street(a.billing_street)) ch.billing_street = loc.street;
  if (N.clean(loc.city) !== N.clean(a.billing_city)) ch.billing_city = loc.city;
  if (loc.state.toUpperCase() !== String(a.billing_state || '').toUpperCase()) ch.billing_state = loc.state;
  if (N.zip5(loc.zip) !== N.zip5(a.billing_zip)) ch.billing_zip = loc.zip;
  const cts = N.careTypes(loc.care_offerings);
  if (cts.length && cts.indexOf(a.care_type) < 0) ch.care_type = cts[0];
  if (a.status !== 'Active') ch.status = 'Active';
  return ch;
};

Matcher.prototype.newAccountFields = function (loc, note) {
  const cts = N.careTypes(loc.care_offerings);
  return { name: loc.name, billing_street: loc.street, billing_city: loc.city, billing_state: loc.state,
    billing_zip: loc.zip, care_type: cts[0] || '', phone: loc.phone, parent_id: this.pid, status: 'Active', note: note };
};

Matcher.prototype.compareRows = function (loc, a) {
  const rows = [];
  [['name', 'name'], ['street', 'billing_street'], ['city', 'billing_city'], ['state', 'billing_state'], ['zip', 'billing_zip']]
    .forEach(function (p) {
      const w = loc[p[0]], c = a ? a[p[1]] : '';
      let d = false;
      if (a) d = p[0] === 'name' ? String(w || '').trim() !== String(c || '').trim()
        : p[0] === 'street' ? N.street(w) !== N.street(c)
          : p[0] === 'zip' ? N.zip5(w) !== N.zip5(c) : N.clean(w) !== N.clean(c);
      rows.push({ field: p[1], website: w, crm: a ? c : '', differs: d });
    });
  rows.push({ field: 'care_type', website: loc.care_offerings.join(', '), crm: a ? a.care_type : '',
    differs: !!a && N.careTypes(loc.care_offerings).indexOf(a.care_type) < 0 });
  rows.push({ field: 'phone (evidence only)', website: loc.phone, crm: a ? a.phone : '',
    differs: !!a && N.phone(loc.phone) !== N.phone(a.phone) });
  rows.push({ field: 'parent', website: settings_().operator + ' (listed on its website)', crm: a ? (a.parent_name || '(none)') : '',
    differs: !!a && a.parent_id !== this.pid });
  return rows;
};

Matcher.prototype.nearMisses = function (loc) {
  const self = this; const out = [];
  this.facilities.forEach(function (a) {
    const s = self.score(loc, a);
    if (s.isCand) return;
    const shared = N.distinctive(loc.name).filter(function (t) { return N.distinctive(a.name).indexOf(t) >= 0; });
    if (s.sameCity || shared.length) {
      out.push({ account_id: a.account_id, name: a.name,
        address: a.billing_street + ', ' + a.billing_city + ', ' + a.billing_state + ' ' + a.billing_zip,
        city: a.billing_city, state: a.billing_state, zip: a.billing_zip, care_type: a.care_type,
        parent: a.parent_name || '(none)', name_sim: s.sim,
        why_not: 'different address' + (s.sameCity ? '' : ' and different city/state') });
    }
  });
  return out.sort(function (x, y) { return y.name_sim - x.name_sim; }).slice(0, 6);
};

Matcher.prototype.adminPlan = function (loc, accountId, loserIds) {
  const admin = String(loc.administrator || '').trim();
  if (!admin) return { ops: [], guards: [], ev: {} };
  const target = N.clean(admin); const self = this;
  const own = accountId === '$new' ? [] : (this.contactsByAcct[accountId] || []);
  const onLosers = [];
  (loserIds || []).forEach(function (id) { Array.prototype.push.apply(onLosers, self.contactsByAcct[id] || []); });
  const ops = [], guards = [];
  const ev = { website_administrator: admin, crm_contacts: own.concat(onLosers).map(function (c) {
    return pick_(c, ['contact_id', 'name', 'title', 'is_active']); }) };
  const match = own.filter(function (c) { return N.clean(c.name) === target; })[0] ||
    onLosers.filter(function (c) { return N.clean(c.name) === target && c.is_active; })[0];
  if (match) {
    const f = {};
    if (match.account_id !== accountId) f.account_id = accountId;
    if ((match.title || '') !== 'Administrator') f.title = 'Administrator';
    if (!match.is_active) f.is_active = true;
    if (Object.keys(f).length) {
      ops.push({ op: 'patch_contact', contact_id: match.contact_id, fields: f });
      guards.push({ contact_id: match.contact_id, expect: pick_(match, Object.keys(f)) });
    }
  } else {
    ops.push({ op: 'create_contact', ref: 'contact', fields: { account_id: accountId, name: admin, title: 'Administrator', is_active: true } });
  }
  own.forEach(function (c) {
    if (c.is_active && c.title === 'Administrator' && N.clean(c.name) !== target) {
      ops.push({ op: 'patch_contact', contact_id: c.contact_id, fields: { is_active: false } });
      guards.push({ contact_id: c.contact_id, expect: { is_active: true, title: 'Administrator' } });
      (ev.replaced = ev.replaced || []).push(c.name);
    }
  });
  return { ops: ops, guards: guards, ev: ev };
};

Matcher.prototype.base = function (type, title, loc, acct, conf, ev, ops, guards, sig) {
  const signature = Object.assign({ type: type, slug: loc ? loc.slug : null, account_id: acct ? acct.account_id : null }, sig);
  return { type: type, title: title, slug: loc ? loc.slug : null, account_id: acct ? acct.account_id : null,
    confidence: conf, evidence: ev, ops: ops, guards: guards, signature: signature };
};

Matcher.prototype.run = function () {
  const self = this; const proposals = []; const used = {};
  this.locations.forEach(function (loc) {
    let cands = [];
    self.facilities.forEach(function (a) {
      const s = self.score(loc, a);
      if (s.isCand) cands.push({ acct: a, score: s });
    });
    cands.sort(function (x, y) { return cmpTuple_(self.survivorKey(y), self.survivorKey(x)); });
    const forced = self.overrides[loc.slug];
    if (forced && cands.some(function (c) { return c.acct.account_id === forced; })) {
      cands = cands.filter(function (c) { return c.acct.account_id === forced; })
        .concat(cands.filter(function (c) { return c.acct.account_id !== forced; }));
      cands[0].reviewerPick = true;
    }
    cands.forEach(function (c) { used[c.acct.account_id] = true; });
    if (!cands.length) { proposals.push(self.create(loc)); return; }
    const surv = cands[0];
    const main = self.forSurvivor(loc, surv, cands);
    proposals.push(main);
    cands.slice(1).forEach(function (l) { proposals.push(self.duplicate(loc, l, surv)); });
    if (main.type !== 'CHOW') {
      const cp = self.contact(loc, surv.acct, cands.slice(1).map(function (c) { return c.acct.account_id; }));
      if (cp) proposals.push(cp);
    }
  });
  Array.prototype.push.apply(proposals, this.stale(used));
  proposals.forEach(function (p) { p.fingerprint = fingerprint_(p.signature); p.safe = isSafe_(p); delete p.signature; });
  return proposals;
};

Matcher.prototype.forSurvivor = function (loc, surv, cands) {
  const a = surv.acct, s = surv.score; const diff = this.fieldDiff(loc, a);
  const ev = { location: loc, account: summary_(a), compare: this.compareRows(loc, a), reviewer_pick: !!surv.reviewerPick,
    match_reasons: s.reasons.concat(surv.reviewerPick ? ['kept as the surviving record by reviewer choice'] : []),
    other_candidates: cands.slice(1).map(function (c) { return c.acct.account_id; }) };
  const today = this.today, site = settings_().operator;
  // PO Box in billing_street: propose the website street (the mechanical fix) but flag it. The suggestion
  // shown to the reviewer is Reject, because a PO Box is usually the deliberate billing address.
  const poNote = '';
  if (N.isPoBox(a.billing_street) && diff.billing_street) {
    ev.po_box = true;
    ev.warning = 'CRM billing street is a PO Box. It is likely the deliberate billing address (invoices go there), not a mistake; the website shows the physical building. Overwriting it could break invoicing.';
  }
  const keys = Object.keys(diff);
  const dupNote = cands.length > 1 ? ' Other records at this address, proposed as duplicates of this one: ' + cands.slice(1).map(function (c) { return c.acct.name + ' (' + c.acct.account_id + ')'; }).join(', ') + '.' : '';
  if (a.parent_id === this.pid) {
    if (!keys.length) return this.base('CONFIRMED', loc.name + ' matches ' + a.account_id, loc, a, s.confidence, ev, [], [], {});
    const parts = keys.map(function (k) { return k === 'name' ? 'rename to "' + diff.name + '"' : 'fix ' + k; });
    const what = keys.map(function (k) { return k + ': "' + (a[k] == null ? '' : a[k]) + '" -> "' + diff[k] + '"'; }).join('; ');
    return this.base('UPDATE', a.name + ': ' + parts.join(', '), loc, a, s.confidence, ev,
      [{ op: 'patch', account_id: a.account_id, fields: diff, note_add: noteText_('Updated to match the ' + site + ' website (' + loc.url + '): ' + what + '.' + (poNote ? ' ' + poNote : '') + dupNote, today) }],
      [{ account_id: a.account_id, expect: pick_(a, keys) }], { fields: diff });
  }
  const oldParent = a.parent_name || '(no parent)';
  if (hasBillingHold_(a)) {
    const noteNew = noteText_('Created by change of ownership from ' + a.name + ' (' + a.account_id + ', under ' + pn_(a.parent_name) + '). ' +
      'The old account is kept exactly as is for its ' + money_(a.outstanding_ar) + ' open balance and points here via successor_account. Source: ' + loc.url, today);
    let ops = [{ op: 'create', ref: 'new', fields: this.newAccountFields(loc, noteNew) },
      { op: 'patch', account_id: a.account_id, fields: { successor_account: '$new' } }];
    ops = ops.concat(this.adminPlan(loc, '$new').ops);
    if ((this.contactsByAcct[a.account_id] || []).length)
      ev.contacts_note = 'Contacts stay on the old account (preserved as-is for billing); the website administrator is added to the new account.';
    ev.sop = 'Revenue ' + money_(a.lifetime_revenue) + ' and outstanding AR ' + money_(a.outstanding_ar) +
      ' > 0, so per SOP the old account is left exactly as is (parent stays ' + oldParent +
      '); a new account is created under ' + settings_().operator + ' and linked via successor_account.';
    return this.base('CHOW', 'CHOW ' + a.name + ': ' + oldParent + ' -> ' + settings_().operator + ' (billing hold)', loc, a, s.confidence, ev, ops,
      [{ account_id: a.account_id, expect: pick_(a, ['parent_id', 'successor_account']) }], { from_parent: a.parent_id });
  }
  const fields = Object.assign({ parent_id: this.pid }, diff);
  ev.sop = 'Revenue ' + money_(a.lifetime_revenue) + ', outstanding AR ' + money_(a.outstanding_ar) +
    ': not both > 0, so per SOP the existing account is re-parented directly.';
  const rpNote = noteText_('Moved from ' + pn_(a.parent_name) + (a.parent_id ? ' (' + a.parent_id + ')' : '') + ' to ' + pn_(settings_().parentName) + ' (' + this.pid + '): listed on the ' + site + ' website (' + loc.url + '). ' +
    'No billing hold (revenue ' + money_(a.lifetime_revenue) + ', open AR ' + money_(a.outstanding_ar) + '), so re-parented directly per SOP.' +
    (keys.length ? ' Also updated: ' + keys.map(function (k) { return k + ' "' + (a[k] == null ? '' : a[k]) + '" -> "' + diff[k] + '"'; }).join('; ') + '.' : '') + (poNote ? ' ' + poNote : '') + dupNote, today);
  return this.base('REPARENT', 'Re-parent ' + a.name + ': ' + oldParent + ' -> ' + settings_().operator + (keys.length ? ' (+ fix ' + keys.join(', ') + ')' : ''),
    loc, a, s.confidence, ev, [{ op: 'patch', account_id: a.account_id, fields: fields, note_add: rpNote }],
    [{ account_id: a.account_id, expect: pick_(a, Object.keys(fields)) }], { fields: fields });
};

Matcher.prototype.duplicate = function (loc, loser, surv) {
  const a = loser.acct, sa = surv.acct; const self = this;
  const note = noteText_('Duplicate of ' + sa.name + ' (' + sa.account_id + '): same facility as ' + loc.url + '. Marked Inactive, not deleted.', this.today);
  const ev = { location: loc, account: summary_(a), survivor: summary_(sa), compare: this.compareRows(loc, a),
    match_reasons: loser.score.reasons,
    survivor_rule: 'Survivor = billing history first, then already under the operator, then phone matches website, then exact address, then name similarity.' };
  if (Number(a.outstanding_ar || 0) > 0) ev.warning = 'This duplicate carries outstanding AR; check with billing before inactivating.';
  if (surv.reviewerPick) ev.survivor_rule = 'Survivor chosen by the reviewer (overrides the automatic rule).';
  else if (!(surv.score.phone || sa.parent_id === this.pid || Number(sa.lifetime_revenue || 0) > 0))
    ev.warning = "Survivor chosen by tie-break (no billing, parent or phone signal). If another record should be kept, use 'Keep this record instead'.";
  const ops = [{ op: 'patch', account_id: a.account_id, fields: { status: 'Inactive', duplicate_of_account: sa.account_id }, note_add: note }];
  const guards = [{ account_id: a.account_id, expect: pick_(a, ['duplicate_of_account', 'status']) }];
  // Re-home the duplicate's active contacts so nobody is stranded on an Inactive account.
  const survNames = (this.contactsByAcct[sa.account_id] || []).map(function (c) { return N.clean(c.name); });
  const admin = N.clean(loc.administrator); const moved = [];
  (this.contactsByAcct[a.account_id] || []).forEach(function (c) {
    const n = N.clean(c.name);
    if (c.is_active && survNames.indexOf(n) < 0 && n !== admin) {
      ops.push({ op: 'patch_contact', contact_id: c.contact_id, fields: { account_id: sa.account_id } });
      guards.push({ contact_id: c.contact_id, expect: { account_id: a.account_id } });
      moved.push(c.name + ' (' + c.title + ')');
    }
  });
  if (moved.length) ev.contacts_note = 'Contacts moved to the surviving account: ' + moved.join(', ');
  return this.base('DUPLICATE', a.name + ' (' + a.account_id + ') is a duplicate of ' + sa.name + ' (' + sa.account_id + ')',
    loc, a, loser.score.confidence, ev, ops, guards, { survivor: sa.account_id });
};

Matcher.prototype.create = function (loc) {
  const near = this.nearMisses(loc);
  const ev = { location: loc, compare: this.compareRows(loc, null), near_misses: near,
    match_reasons: ['no CRM account at this address, and no same-city account with a similar name'] };
  const checked = near.slice(0, 2).map(function (n) { return n.name + ' (' + n.account_id + ', ' + n.address + ', under ' + pn_(n.parent) + '): ' + n.why_not; });
  const cnote = noteText_('Created from the ' + settings_().operator + ' website (' + loc.url + ').' +
    (checked.length ? ' Checked against similar accounts and confirmed a different facility: ' + checked.join('; ') + '.' : ''), this.today);
  const ops = [{ op: 'create', ref: 'new', fields: this.newAccountFields(loc, cnote) }]
    .concat(this.adminPlan(loc, '$new').ops);
  return this.base('CREATE', 'Create ' + loc.name + ' (' + loc.city + ', ' + loc.state + ')', loc, null,
    near.length ? 'medium' : 'high', ev, ops, [], {});
};

Matcher.prototype.contact = function (loc, a, loserIds) {
  const plan = this.adminPlan(loc, a.account_id, loserIds);
  if (!plan.ops.length) return null;
  const ev = plan.ev; const admin = ev.website_administrator; let title;
  if (ev.replaced) {
    title = loc.name + ': administrator is now ' + admin + ' (replaces ' + ev.replaced.join(', ') + ')';
    ev.why = 'Website lists a different administrator. The old contact is deactivated, not deleted or renamed, so their history stays on the account.';
  } else if (plan.ops.some(function (o) { return o.op === 'patch_contact'; })) title = loc.name + ': mark ' + admin + ' as active Administrator';
  else title = loc.name + ': add administrator ' + admin;
  ev.location = loc; ev.account = summary_(a);
  const sig = { admin: N.clean(admin), ops: plan.ops.map(function (o) {
    return [o.op, o.contact_id || null, Object.keys(o.fields).sort().map(function (k) { return [k, o.fields[k]]; })]; }) };
  const cnote = noteText_((ev.replaced ? 'Administrator is now ' + admin + ' (replaces ' + ev.replaced.join(', ') + '; previous contact deactivated, not deleted)'
    : 'Administrator ' + admin + ' added/confirmed as a contact') + ', per the ' + CFG.OPERATOR + ' website (' + loc.url + ').', this.today);
  const ops = plan.ops.concat([{ op: 'patch', account_id: a.account_id, fields: {}, note_add: cnote }]);
  return this.base('CONTACT', title, loc, a, 'high', ev, ops, plan.guards, sig);
};

Matcher.prototype.stale = function (used) {
  const self = this; const out = [];
  this.facilities.forEach(function (a) {
    if (a.parent_id !== self.pid || used[a.account_id] || a.status === 'Inactive') return;
    const sameSite = self.facilities.filter(function (o) {
      return o.account_id !== a.account_id && o.parent_id !== self.pid &&
        N.street(o.billing_street) === N.street(a.billing_street) && N.zip5(o.billing_zip) === N.zip5(a.billing_zip);
    }).sort(function (x, y) { return x.account_id < y.account_id ? -1 : 1; });
    const ev = { account: summary_(a), match_reasons: ['account is under ' + settings_().operator + ' in CRM but matches no facility on its website'] };
    if (sameSite.length) {
      const o = sameSite[0]; ev.new_owner_account = summary_(o);
      if (hasBillingHold_(a)) {
        ev.sop = 'Facility now appears under ' + o.parent_name + ' as ' + o.account_id + '. Old account has revenue and outstanding AR, so per SOP it stays exactly as is and is linked via successor_account to the existing new-owner account (no new account needed).';
        out.push(self.base('SOLD', a.name + ' sold to ' + o.parent_name + ': link CHOW to ' + o.name, null, a, 'high', ev,
          [{ op: 'patch', account_id: a.account_id, fields: { successor_account: o.account_id } }],
          [{ account_id: a.account_id, expect: pick_(a, ['successor_account', 'parent_id']) }], { chow_to: o.account_id }));
      } else {
        const note = noteText_('Facility now owned by ' + pn_(o.parent_name) + '; current account is ' + o.name + ' (' + o.account_id + '). Marked Inactive, not deleted.', self.today);
        out.push(self.base('SOLD', a.name + ' sold to ' + o.parent_name + ': retire old record', null, a, 'medium', ev,
          [{ op: 'patch', account_id: a.account_id, fields: { status: 'Inactive', duplicate_of_account: o.account_id }, note_add: note }],
          [{ account_id: a.account_id, expect: pick_(a, ['status']) }], { dup_of: o.account_id }));
      }
      return;
    }
    if (a.status === 'Needs Review') return;
    ev.why_not_inactive = 'Absence from the website is not proof of a sale or closure, so the account is flagged Needs Review rather than inactivated or re-parented.';
    const note = noteText_('Not listed on the ' + settings_().operator + ' website (' + settings_().site + '); ownership unverified (sold, closed or renamed?). Flagged Needs Review for a person to confirm, not inactivated.', self.today);
    out.push(self.base('STALE', a.name + ' no longer on ' + settings_().operator + ' website', null, a, 'medium', ev,
      [{ op: 'patch', account_id: a.account_id, fields: { status: 'Needs Review' }, note_add: note }],
      [{ account_id: a.account_id, expect: pick_(a, ['status']) }], { status: 'Needs Review' }));
  });
  return out;
};

/** Bulk-selectable: no warning, not low confidence, and not a judgment call. */
function isSafe_(p) {
  const ev = p.evidence || {};
  if (!p.ops.length || ev.warning || p.confidence === 'low') return false;
  if (p.type === 'CREATE' && ev.near_misses && ev.near_misses.length) return false;
  return true;
}

// ============================== STORE (this spreadsheet) ==============================

const COLS = ['Status', 'Type', 'Title', 'Confidence', 'Safe', 'Account ID', 'Reviewer note', 'Decided at',
  'Fingerprint', 'Slug', 'First run', 'Last run', 'Evidence', 'Ops', 'Guards', 'Result'];
const JSON_COLS = ['Evidence', 'Ops', 'Guards', 'Result'];

function now_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'); }
function today_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }

/** The spreadsheet that holds the state. Works from the sheet menu and from a web-app deployment. */
function rememberSpreadsheet_() {
  const ss = SpreadsheetApp.getActive();
  if (ss) PropertiesService.getScriptProperties().setProperty('OS_SHEET_ID', ss.getId());
}
function ss_() {
  const ss = SpreadsheetApp.getActive();
  if (ss) return ss;
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('OS_SHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  // Standalone script / web app with no sheet yet: create a data sheet and remember it.
  const created = SpreadsheetApp.create('Facility ownership sync (data)');
  props.setProperty('OS_SHEET_ID', created.getId());
  return created;
}
function dataSheetUrl_() { try { return ss_().getUrl(); } catch (e) { return ''; } }

function sheet_(name, headers) {
  const ss = ss_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    // Plain-text cells, so IDs, fingerprints and timestamps are never turned into numbers or dates.
    sh.getRange(1, 1, sh.getMaxRows(), headers.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#0B1B3F').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  }
  return sh;
}
function propSheet_() {
  const sh = sheet_(name_('Proposals'), COLS);
  if (sh.getLastRow() <= 1) sh.hideColumns(COLS.indexOf('Fingerprint') + 1, COLS.length - COLS.indexOf('Fingerprint'));
  return sh;
}

function loadProposals_() {
  const sh = propSheet_(); const n = sh.getLastRow() - 1; if (n < 1) return [];
  return sh.getRange(2, 1, n, COLS.length).getValues().map(function (r) {
    const o = {}; COLS.forEach(function (c, i) { o[c] = r[i]; });
    const p = {
      status: o.Status, type: o.Type, title: o.Title, confidence: o.Confidence, safe: false,
      account_id: o['Account ID'] || null, reviewer_note: o['Reviewer note'] || '', decided_at: o['Decided at'] ? String(o['Decided at']) : '',
      fingerprint: o.Fingerprint, slug: o.Slug || null, first_run: o['First run'], last_run: o['Last run'],
      evidence: o.Evidence ? JSON.parse(o.Evidence) : {}, ops: o.Ops ? JSON.parse(o.Ops) : [],
      guards: o.Guards ? JSON.parse(o.Guards) : [], result: o.Result ? JSON.parse(o.Result) : null,
    };
    // Recompute instead of trusting the cell: Sheets reads a stored boolean back as text ("true"/"TRUE").
    p.safe = isSafe_(p);
    return p;
  });
}

function saveProposals_(list) {
  const sh = propSheet_();
  list.sort(function (a, b) {
    const sa = ['pending', 'failed'].indexOf(a.status) >= 0 ? 0 : 1, sb = ['pending', 'failed'].indexOf(b.status) >= 0 ? 0 : 1;
    return sa - sb || TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || (a.title < b.title ? -1 : 1);
  });
  const rows = list.map(function (p) {
    return [p.status, p.type, p.title, p.confidence, !!p.safe, p.account_id || '', p.reviewer_note || '', p.decided_at || '',
      p.fingerprint, p.slug || '', p.first_run || '', p.last_run || '', JSON.stringify(p.evidence || {}),
      JSON.stringify(p.ops || []), JSON.stringify(p.guards || []), p.result ? JSON.stringify(p.result) : ''];
  });
  const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, COLS.length).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, COLS.length).setValues(rows);
}

function withProposals_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const list = loadProposals_();
    const out = fn(list);
    saveProposals_(list);
    return out;
  } finally { lock.releaseLock(); }
}

function overrides_() {
  const sh = sheet_(name_('Overrides'), ['Slug', 'Account ID', 'Chosen at']); const n = sh.getLastRow() - 1; const o = {};
  if (n > 0) sh.getRange(2, 1, n, 2).getValues().forEach(function (r) { if (r[0]) o[r[0]] = r[1]; });
  return o;
}
function setOverride_(slug, accountId) {
  const sh = sheet_(name_('Overrides'), ['Slug', 'Account ID', 'Chosen at']); const n = sh.getLastRow() - 1;
  if (n > 0) {
    const vals = sh.getRange(2, 1, n, 1).getValues();
    for (let i = 0; i < vals.length; i++) if (vals[i][0] === slug) { sh.getRange(i + 2, 2, 1, 2).setValues([[accountId, now_()]]); return; }
  }
  sh.appendRow([slug, accountId, now_()]);
}

// ============================== PIPELINE ==============================

/** Scrape -> read CRM -> match -> store proposals. Never writes to the CRM. */
// Statuses that count as "decided": never re-proposed by a later run.
//   queued   = approved by a reviewer, waiting in the Approved tab (nothing written yet)
//   approved = pushed: written to the CRM
//   exported = put in a Salesforce upload file (batch), waiting for the admin to load it
//   uploaded = the admin confirmed the batch was loaded
const DECIDED_ = ['queued', 'approved', 'exported', 'uploaded', 'rejected'];

function runPipeline() {
  // First practice run: make the practice copy before anything else (it resets practice tabs).
  if (mode_() === 'practice' && !Object.keys(pdb_().accounts).length) resetPractice_();
  const runs = sheet_(name_('Runs'), ['Run', 'Started', 'Finished', 'Scraped', 'New', 'Still pending', 'Already decided', 'Superseded', 'Warnings', 'Stats']);
  const runId = Math.max(1, runs.getLastRow());
  const started = now_();
  const sc = scrape_();
  if (!sc.locations.length) throw new Error('Scraper found 0 locations; refusing to continue (would flag everything stale).');
  const accounts = CRM.accounts(), contacts = CRM.contacts();
  sc.stats.crm_accounts = accounts.length; sc.stats.crm_contacts = contacts.length;
  const proposals = new Matcher(sc.locations, accounts, contacts, overrides_(), today_()).run();
  const counts = withProposals_(function (list) {
    const byFp = {}; list.forEach(function (p) { byFp[p.fingerprint] = p; });
    const c = { new: 0, refreshed: 0, skipped: 0, superseded: 0 }; const seen = {};
    proposals.forEach(function (p) {
      seen[p.fingerprint] = true;
      const status = p.type === 'CONFIRMED' ? 'info' : 'pending';
      const ex = byFp[p.fingerprint];
      if (!ex) { p.status = status; p.first_run = runId; p.last_run = runId; list.push(p); if (status === 'pending') c.new++; return; }
      if (DECIDED_.indexOf(ex.status) >= 0) { ex.last_run = runId; c.skipped++; return; }
      ['type', 'title', 'slug', 'account_id', 'confidence', 'evidence', 'ops', 'guards', 'safe'].forEach(function (k) { ex[k] = p[k]; });
      if (ex.status !== 'failed') ex.status = status;
      ex.last_run = runId;
      if (status === 'pending') c.refreshed++;
    });
    list.forEach(function (p) {
      if (!seen[p.fingerprint] && ['pending', 'failed', 'info', 'undone'].indexOf(p.status) >= 0) { p.status = 'superseded'; c.superseded++; }
    });
    return c;
  });
  runs.appendRow([runId, started, now_(), sc.stats.scraped, counts.new, counts.refreshed, counts.skipped, counts.superseded,
    sc.warnings.join(' | '), JSON.stringify(sc.stats)]);
  const message = 'Run #' + runId + ': scraped ' + sc.stats.scraped + ' communities. ' + counts.new + ' new, ' + counts.refreshed +
    ' still pending, ' + counts.skipped + ' already decided (not re-proposed), ' + counts.superseded + ' outdated.' +
    (sc.warnings.length ? ' Warnings: ' + sc.warnings.join('; ') : '');
  return { runId: runId, counts: counts, stats: sc.stats, warnings: sc.warnings, message: message };
}

// ============================== APPLY / UNDO ==============================

function sub_(fields, refs) {
  const o = {};
  Object.keys(fields).forEach(function (k) {
    const v = fields[k];
    o[k] = typeof v === 'string' && v.charAt(0) === '$' ? refs[v.slice(1)] : v;
  });
  return o;
}

function validateEdit_(field, value) {
  const v = String(value == null ? '' : value).trim();
  if (field === 'name' && !v) throw new Error("Name can't be empty.");
  if (field === 'billing_state' && !/^[A-Z]{2}$/.test(v)) throw new Error("State must be a 2-letter code, got '" + v + "'.");
  if (field === 'billing_zip' && !/^\d{5}(-\d{4})?$/.test(v)) throw new Error("ZIP must be 5 digits, got '" + v + "'.");
  if (field === 'status' && STATUSES.indexOf(v) < 0) throw new Error('Status must be one of ' + STATUSES.join(', ') + '.');
  if (field === 'care_type' && careTypeList_().indexOf(v) < 0) throw new Error('Care type must be one of ' + careTypeList_().join(', ') + '.');
  return v;
}
function careTypeList_() { return uniq_(Object.keys(CFG.CARE_MAP).map(function (k) { return CFG.CARE_MAP[k]; })).sort(); }

function liveDrift_(g) {
  const id = g.account_id || g.contact_id;
  const live = g.account_id ? CRM.getAccount(id) : CRM.getContact(id);
  const drift = [];
  Object.keys(g.expect).forEach(function (k) {
    const want = g.expect[k], have = live[k];
    if (String(have == null ? '' : have) !== String(want == null ? '' : want)) drift.push(k + ': expected ' + JSON.stringify(want) + ', now ' + JSON.stringify(have));
  });
  return drift.length ? id + ' changed since the pipeline ran (' + drift.join('; ') + '). Run the pipeline again.' : null;
}

/** Apply one proposal (already loaded). Mutates p with the outcome. */
function applyOne_(p, note, edits) {
  if (['queued', 'failed', 'pending'].indexOf(p.status) < 0) throw new Error('This change is not waiting to be pushed.');
  let ops = p.ops;
  if (edits && edits.length) {
    ops = JSON.parse(JSON.stringify(p.ops));
    edits.forEach(function (e) {
      const op = ops[e[0]];
      if (!op || EDITABLE[op.op].indexOf(e[1]) < 0 || !(e[1] in op.fields)) throw new Error("'" + e[1] + "' can't be edited on this step.");
      op.fields[e[1]] = validateEdit_(e[1], e[2]);
    });
    note = (note ? note + ' ' : '') + '[edited: ' + edits.map(function (e) { return 'step ' + (e[0] + 1) + ' ' + e[1] + '=' + e[2]; }).join(', ') + ']';
  }
  // 1. Re-read every record we touch; refuse if anything changed since the proposal was made.
  (p.guards || []).forEach(function (g) { const d = liveDrift_(g); if (d) throw new Error(d); });
  // 2. SOP hard stop at write time: never change the parent of an account with revenue AND AR.
  ops.forEach(function (op) {
    if (op.op === 'patch' && 'parent_id' in op.fields && hasBillingHold_(CRM.getAccount(op.account_id)))
      throw new Error('SOP block: ' + op.account_id + ' has revenue and outstanding AR; it must go through CHOW, not a re-parent.');
  });
  // 3. Execute in order with a journal (for undo); resume safely after a partial failure.
  const prior = p.status === 'failed' && p.result ? p.result : {};
  const refs = prior.refs || {}, done = prior.done || [], journal = prior.journal || [];
  try {
    ops.forEach(function (op, i) {
      if (done.indexOf(i) >= 0) return;
      const f = sub_(op.fields, refs);
      if (op.op === 'create') { const id = CRM.createAccount(f).account_id; refs[op.ref] = id; journal.push({ kind: 'account', id: id, created: true, name: f.name, fields: f }); }
      else if (op.op === 'create_contact') { const cid = CRM.createContact(f).contact_id; refs[op.ref] = cid; journal.push({ kind: 'contact', id: cid, created: true, name: f.name, fields: f }); }
      else if (op.op === 'patch') { const live = CRM.getAccount(op.account_id);
        if (op.note_add) f.note = live.note ? live.note + '\n' + op.note_add : op.note_add;
        CRM.updateAccount(op.account_id, f);
        if (op.note_add) { journal.push({ kind: 'account', id: op.account_id, created: false, name: live.name, before: pick_(live, Object.keys(f)), after: f, note_add: op.note_add }); done.push(i); return; } journal.push({ kind: 'account', id: op.account_id, created: false, name: live.name, before: pick_(live, Object.keys(f)), after: f }); }
      else if (op.op === 'patch_contact') { const lc = CRM.getContact(op.contact_id); CRM.updateContact(op.contact_id, f); journal.push({ kind: 'contact', id: op.contact_id, created: false, name: lc.name, before: pick_(lc, Object.keys(f)), after: f }); }
      done.push(i);
    });
  } catch (err) {
    p.status = 'failed'; p.decided_at = now_(); p.reviewer_note = note || '';
    logChanges_(p, journal.slice((prior.journal || []).length), 'apply', note);
    p.result = { refs: refs, done: done, journal: journal, error: String(err.message || err) };
    throw err;
  }
  logChanges_(p, journal.slice((prior.journal || []).length), 'apply', note);
  if (edits && edits.length) p.ops = ops;
  p.status = 'approved'; p.decided_at = now_(); p.reviewer_note = note || '';
  p.result = { refs: refs, done: done, journal: journal };
  return refs;
}

function undoOne_(p, note) {
  if (p.status !== 'approved') throw new Error('Only approved proposals can be undone.');
  const journal = (p.result || {}).journal;
  if (!journal || !journal.length) throw new Error('This approval has no change journal, so it cannot be undone automatically.');
  journal.forEach(function (j) {
    if (j.created) return;
    const live = j.kind === 'account' ? CRM.getAccount(j.id) : CRM.getContact(j.id);
    Object.keys(j.after).forEach(function (k) {
      if (k === 'note' && j.note_add) return; // notes are append-only; undo removes just this change's line
      if (String(live[k] == null ? '' : live[k]) !== String(j.after[k] == null ? '' : j.after[k]))
        throw new Error("Can't undo: " + j.id + ' was changed after this approval (' + k + ').');
    });
    if (j.kind === 'account' && 'parent_id' in j.before && hasBillingHold_(live))
      throw new Error("Can't undo: reverting " + j.id + "'s parent would break the billing SOP.");
  });
  const why = (UNDO_MARK + ' Created in error; approval reverted. ' + (note || '')).trim();
  journal.slice().reverse().forEach(function (j) {
    if (j.kind === 'account' && j.created) {
      const live = CRM.getAccount(j.id);
      CRM.updateAccount(j.id, { status: 'Inactive', note: live.note ? live.note + '\n' + why : why });
    } else if (j.kind === 'contact' && j.created) CRM.updateContact(j.id, { is_active: false });
    else if (j.kind === 'account') {
      const b = {}; Object.keys(j.before).forEach(function (k) { b[k] = j.before[k] == null ? '' : j.before[k]; });
      if (j.note_add) {
        const cur = String(CRM.getAccount(j.id).note || '');
        b.note = cur.split('\n').filter(function (l) { return l !== j.note_add; }).join('\n');
      }
      if (Object.keys(b).length) CRM.updateAccount(j.id, b);
    } else CRM.updateContact(j.id, j.before);
  });
  logChanges_(p, journal.map(function (j) {
    return j.created ? { kind: j.kind, id: j.id, name: j.name, created: true, fields: j.kind === 'account' ? { status: 'Inactive' } : { is_active: false } }
      : { kind: j.kind, id: j.id, name: j.name, created: false, before: j.before, after: j.after };
  }), 'undo', note);
  p.status = 'undone'; p.decided_at = now_(); p.reviewer_note = note || '';
}

// ============================== API FOR THE REVIEW APP ==============================

function getState() {
  // google.script.run can't return Date objects (the page would get null and hang), so send plain JSON.
  return JSON.parse(JSON.stringify(getState_()));
}
function getState_() {
  const s = settings_();
  const ok = ready_();
  const list = ok ? loadProposals_() : [];
  const runs = sheet_(name_('Runs'), ['Run', 'Started', 'Finished', 'Scraped', 'New', 'Still pending', 'Already decided', 'Superseded', 'Warnings', 'Stats']);
  let lastRun = null;
  if (ok && runs.getLastRow() > 1) {
    const r = runs.getRange(runs.getLastRow(), 1, 1, 10).getValues()[0];
    lastRun = { id: r[0], finished: String(r[2]), warnings: r[8] ? String(r[8]).split(' | ') : [], stats: r[9] ? JSON.parse(r[9]) : {} };
  }
  return { proposals: list, lastRun: lastRun, types: TYPES, order: TYPE_ORDER, editable: EDITABLE, statuses: STATUSES,
    careTypes: careTypeList_(), crmBase: PropertiesService.getScriptProperties().getProperty('OS_CRM_RECORD_URL') || '', hasToken: ok,
    sheetUrl: dataSheetUrl_(), scheduleOn: scheduleOn_(), mode: mode_(), practiceUrl: practiceUrl_(),
    exports: ok ? getExports_() : [],
    operator: { name: s.operator, parent: s.parentName, hq: CFG.OPERATOR_HQ, site: s.site } };
}

// Approval and deployment are separate steps. Approve = "this change is right" (it moves to
// the Approved tab). Then, from the Approved tab, either push to the CRM or export an upload
// file for the Salesforce admin. Either way the decision is recorded.
function queue_(p, note, edits) {
  if (['pending', 'failed'].indexOf(p.status) < 0) throw new Error('This proposal is no longer open.');
  if (edits && edits.length) {
    const ops = JSON.parse(JSON.stringify(p.ops));
    edits.forEach(function (e) {
      const op = ops[e[0]];
      if (!op || EDITABLE[op.op].indexOf(e[1]) < 0 || !(e[1] in op.fields)) throw new Error("'" + e[1] + "' can't be edited on this step.");
      op.fields[e[1]] = validateEdit_(e[1], e[2]);
    });
    p.ops = ops;
    note = (note ? note + ' ' : '') + '[edited: ' + edits.map(function (e) { return 'step ' + (e[0] + 1) + ' ' + e[1] + '=' + e[2]; }).join(', ') + ']';
  }
  // A failed push keeps its journal so a retry resumes where it stopped.
  if (p.status !== 'failed') p.result = null;
  p.status = 'queued'; p.decided_at = now_(); p.reviewer_note = ((note ? note + ' ' : '') + '[approved by ' + who_() + ' ' + p.decided_at + ']').trim();
}
function who_() { try { return Session.getActiveUser().getEmail() || 'reviewer'; } catch (e) { return 'reviewer'; } }

function decide(fp, decision, note, edits) {
  return withProposals_(function (list) {
    const p = list.filter(function (x) { return x.fingerprint === fp; })[0];
    if (!p) throw new Error('Proposal not found. Refresh and try again.');
    try {
      if (decision === 'reject') {
        if (['pending', 'failed'].indexOf(p.status) < 0) throw new Error('This proposal is no longer open.');
        p.status = 'rejected'; p.decided_at = now_(); p.reviewer_note = note || '';
        return { ok: true, message: 'Rejected: ' + p.title };
      }
      queue_(p, note, edits);
      return { ok: true, message: 'Approved: ' + p.title + '. It is in the Approved tab, ready to push to ' + target_() + ' or export.' };
    } catch (err) { return { ok: false, message: String(err.message || err) }; }
  });
}

function bulkApprove(fps) {
  return withProposals_(function (list) {
    const byFp = {}; list.forEach(function (p) { byFp[p.fingerprint] = p; });
    let n = 0;
    fps.forEach(function (f) { const p = byFp[f]; if (p && ['pending', 'failed'].indexOf(p.status) >= 0) { queue_(p, 'bulk approve'); n++; } });
    return { ok: true, message: n + ' approved and moved to the Approved tab. Nothing is written until you push or export.' };
  });
}

// Apply a reviewer-confirmed list of decisions in one go (used by "Go with suggestions").
// items: [[fingerprint, 'approve' | 'reject', note], ...]. Approve only queues; nothing is written here.
function bulkDecide(items) {
  return withProposals_(function (list) {
    const byFp = {}; list.forEach(function (p) { byFp[p.fingerprint] = p; });
    let a = 0, r = 0;
    (items || []).forEach(function (it) {
      const p = byFp[it[0]]; if (!p || ['pending', 'failed'].indexOf(p.status) < 0) return;
      if (it[1] === 'reject') { p.status = 'rejected'; p.decided_at = now_(); p.reviewer_note = (it[2] || '') + ' [went with suggestion, ' + who_() + ']'; r++; }
      else if (it[1] === 'approve') { queue_(p, 'went with suggestion'); a++; }
    });
    return { ok: true, message: a + ' approved (now in the Approved tab, not written yet) and ' + r + ' rejected, following the suggestions.' };
  });
}

// Reopen a rejected proposal (back to Review), e.g. a rejection made by mistake. Nothing was written when it was rejected.
function reopen(fp) {
  return withProposals_(function (list) {
    const p = list.filter(function (x) { return x.fingerprint === fp; })[0];
    if (!p || p.status !== 'rejected') return { ok: false, message: 'Only rejected proposals can be reopened.' };
    p.status = 'pending'; p.reviewer_note = (p.reviewer_note ? p.reviewer_note + ' ' : '') + '[reopened by ' + who_() + ' ' + now_() + ']'; p.decided_at = '';
    return { ok: true, message: 'Reopened: ' + p.title + '. It is back in Review.' };
  });
}

// Remove an approved change from the queue (back to Review). Only before it is pushed or exported.
function unqueue(fp) {
  return withProposals_(function (list) {
    const p = list.filter(function (x) { return x.fingerprint === fp; })[0];
    if (!p || p.status !== 'queued') return { ok: false, message: 'That change is no longer in the Approved queue.' };
    p.status = 'pending'; p.decided_at = ''; p.reviewer_note = '';
    return { ok: true, message: 'Moved back to Review: ' + p.title };
  });
}

// Push approved changes to the CRM. Same guards and billing-SOP stop as always, checked at write time.
function pushQueued(fps) {
  return withProposals_(function (list) {
    const want = fps && fps.length ? fps : null;
    const chosen = list.filter(function (p) { return p.status === 'queued' && (!want || want.indexOf(p.fingerprint) >= 0); })
      .sort(function (a, b) { return TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || (a.title < b.title ? -1 : 1); });
    if (!chosen.length) return { ok: false, message: 'Nothing in the Approved queue to push.' };
    const ok = [], failed = [], started = Date.now(); let left = 0;
    chosen.forEach(function (p) {
      if (Date.now() - started > CFG.PUSH_BUDGET_MS) { left++; return; }
      const note = (p.reviewer_note ? p.reviewer_note + ' ' : '') + '[pushed ' + now_() + ']';
      try { applyOne_(p, note); ok.push(p.title); }
      catch (err) {
        // A guard or SOP stop happens before any write: send it back to Review with the reason.
        if (p.status === 'queued') { p.status = 'failed'; p.result = { error: String(err.message || err) }; }
        failed.push(p.title + ': ' + (err.message || err));
      }
    });
    return { ok: !failed.length && !left, message: 'Pushed ' + ok.length + ' change(s) to ' + target_() + '.' +
      (left ? ' ' + left + ' still in the Approved tab (stopped early to stay inside Google\'s time limit). Click Push again to finish them.' : '') +
      (failed.length ? ' ' + failed.length + ' stopped by a safety check and went back to Review: ' + failed.join(' | ') : '') };
  });
}

function undo(fp, note) {
  return withProposals_(function (list) {
    const p = list.filter(function (x) { return x.fingerprint === fp; })[0];
    try { undoOne_(p, note); return { ok: true, message: 'Undone: ' + p.title + '. The next run may propose it again for a fresh decision.' }; }
    catch (err) { return { ok: false, message: String(err.message || err) }; }
  });
}

function keepInstead(fp) {
  const list = loadProposals_();
  const p = list.filter(function (x) { return x.fingerprint === fp; })[0];
  if (!p || p.type !== 'DUPLICATE' || p.status !== 'pending') return { ok: false, message: 'That duplicate is no longer open.' };
  const done = list.filter(function (x) {
    return x.slug === p.slug && ['queued', 'approved', 'exported', 'uploaded'].indexOf(x.status) >= 0 && ['DUPLICATE', 'REPARENT', 'UPDATE', 'CHOW'].indexOf(x.type) >= 0;
  });
  if (done.length) return { ok: false, message: "Can't switch the survivor: changes for this facility were already approved (" + done.map(function (x) { return x.title; }).join('; ') + ').' };
  setOverride_(p.slug, p.account_id);
  const out = runPipeline();
  return { ok: true, message: 'Now keeping ' + p.account_id + '. Matching re-ran (run #' + out.runId + ') and this facility\'s proposals were replaced. Review the new ones.' };
}

function saveToken(token) {
  const t = String(token || '').trim();
  if (!t || t.length < 8) return { ok: false, message: 'That does not look like a token.' };
  PropertiesService.getScriptProperties().setProperty('OS_TOKEN', t);
  try { const me = liveCrm_('get', '/accounts?page_size=1&page=1'); return { ok: true, message: 'Token saved. CRM says: ' + (me && me.message ? me.message : 'OK') }; }
  catch (err) { PropertiesService.getScriptProperties().deleteProperty('OS_TOKEN'); return { ok: false, message: 'The CRM rejected that token: ' + (err.message || err) }; }
}

function setSchedule(on) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyRun') ScriptApp.deleteTrigger(t); });
  if (on) ScriptApp.newTrigger('dailyRun').timeBased().atHour(CFG.DAILY_HOUR).everyDays(1).create();
  return { ok: true, message: on ? 'Daily schedule on: runs every day around ' + CFG.DAILY_HOUR + ':00 and only creates proposals.' : 'Daily schedule off.' };
}
function scheduleOn_() {
  try { return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'dailyRun'; }); } catch (e) { return false; }
}

function runPipelineFromApp() {
  try { const out = runPipeline(); return { ok: true, message: out.message }; }
  catch (err) { return { ok: false, message: String(err.message || err) }; }
}


// ============================== PRACTICE MODE ==============================
// A throwaway copy of the CRM kept in this spreadsheet. "Reset practice copy" reads the real
// CRM (read-only) and writes it into the two Practice CRM tabs; every practice approval,
// undo or bulk approve then changes only those tabs.

const PA_COLS = ['account_id', 'name', 'parent_name', 'status', 'billing_street', 'billing_city', 'billing_state',
  'billing_zip', 'care_type', 'phone', 'lifetime_revenue', 'outstanding_ar', 'successor_account',
  'duplicate_of_account', 'note', 'parent_id', 'created_by_sync', 'updated_at'];
const PC_COLS = ['contact_id', 'account_id', 'name', 'title', 'is_active', 'email', 'phone', 'created_by_sync'];
const ACCOUNT_MUTABLE = ['name', 'parent_id', 'status', 'note', 'care_type', 'phone', 'billing_street', 'billing_city',
  'billing_state', 'billing_zip', 'successor_account', 'duplicate_of_account'];
const CONTACT_MUTABLE = ['name', 'title', 'email', 'phone', 'is_active', 'account_id'];
const PA_SHEET = 'Practice CRM · Accounts', PC_SHEET = 'Practice CRM · Contacts';
let PDB = null;

function readObjs_(sh, cols) {
  const n = sh.getLastRow() - 1; if (n < 1) return [];
  return sh.getRange(2, 1, n, cols.length).getValues().map(function (r) {
    const o = {}; cols.forEach(function (c, i) { o[c] = r[i]; }); return o;
  });
}
function writeObjs_(sh, cols, objs) {
  const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, cols.length).clearContent();
  if (objs.length) sh.getRange(2, 1, objs.length, cols.length).setValues(objs.map(function (o) {
    return cols.map(function (c) { return o[c] == null ? '' : o[c]; });
  }));
}
function bool_(v) { return v === true || v === 'TRUE' || v === 'true'; }

function pdb_() {
  if (PDB) return PDB;
  PDB = { accounts: {}, contacts: {} };
  readObjs_(sheet_(PA_SHEET, PA_COLS), PA_COLS).forEach(function (a) {
    if (!a.account_id) return;
    a.lifetime_revenue = Number(a.lifetime_revenue || 0); a.outstanding_ar = Number(a.outstanding_ar || 0);
    a.created_by_sync = bool_(a.created_by_sync);
    PDB.accounts[a.account_id] = a;
  });
  readObjs_(sheet_(PC_SHEET, PC_COLS), PC_COLS).forEach(function (c) {
    if (!c.contact_id) return;
    c.is_active = bool_(c.is_active); c.created_by_sync = bool_(c.created_by_sync);
    PDB.contacts[c.contact_id] = c;
  });
  return PDB;
}
function pdbSave_() {
  const byName = function (a, b) { return String(a.name) < String(b.name) ? -1 : 1; };
  writeObjs_(sheet_(PA_SHEET, PA_COLS), PA_COLS, Object.keys(PDB.accounts).map(function (k) { return PDB.accounts[k]; }).sort(byName));
  writeObjs_(sheet_(PC_SHEET, PC_COLS), PC_COLS, Object.keys(PDB.contacts).map(function (k) { return PDB.contacts[k]; }).sort(byName));
}
function newId_(prefix) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'; let id = prefix;
  for (let i = 0; i < 15; i++) id += chars.charAt(Math.floor(Math.random() * chars.length));
  return id;
}
function clone_(o) { return JSON.parse(JSON.stringify(o)); }

function practiceCrm_(method, path, body) {
  const db = pdb_();
  const parts = path.split('?'), p = parts[0], q = {};
  (parts[1] || '').split('&').forEach(function (kv) { if (kv) { const x = kv.split('='); q[x[0]] = decodeURIComponent(x[1] || ''); } });
  const pname = function (id) { return db.accounts[id] ? db.accounts[id].name : ''; };
  const page = function (rows) {
    const pg = +(q.page || 1), size = +(q.page_size || 50);
    rows.sort(function (a, b) { return String(a.name) < String(b.name) ? -1 : 1; });
    return { data: clone_(rows.slice((pg - 1) * size, pg * size)), page: pg, page_size: size, total: rows.length };
  };
  const stamp = Utilities.formatDate(new Date(), 'UTC', "yyyy-MM-dd HH:mm:ss'Z'");
  if (p === '/me') return { message: 'Practice mode: using the practice copy of the CRM.' };
  if (method === 'get' && p === '/accounts') return page(Object.keys(db.accounts).map(function (k) { return db.accounts[k]; }));
  if (method === 'get' && p === '/contacts') return page(Object.keys(db.contacts).map(function (k) { return db.contacts[k]; }));
  if (method === 'post' && p === '/accounts') {
    if (!body || !body.name) throw new Error('Practice CRM: name is required');
    const a = {}; ACCOUNT_MUTABLE.forEach(function (k) { a[k] = body[k] != null ? body[k] : ''; });
    a.account_id = newId_('001'); a.lifetime_revenue = 0; a.outstanding_ar = 0; a.created_by_sync = true;
    a.status = a.status || 'Active'; a.parent_name = pname(a.parent_id); a.updated_at = stamp;
    db.accounts[a.account_id] = a; pdbSave_(); return clone_(a);
  }
  if (method === 'post' && p === '/contacts') {
    if (!body || !body.name || !body.account_id) throw new Error('Practice CRM: name and account_id are required');
    if (!db.accounts[body.account_id]) throw new Error('Practice CRM: unknown account ' + body.account_id);
    const c = { contact_id: newId_('003'), email: '', phone: '', title: '', is_active: true, created_by_sync: true };
    CONTACT_MUTABLE.forEach(function (k) { if (k in body) c[k] = body[k]; });
    db.contacts[c.contact_id] = c; pdbSave_(); return clone_(c);
  }
  const m = p.match(/^\/(accounts|contacts)\/(\w+)$/);
  if (m) {
    const store = m[1] === 'accounts' ? db.accounts : db.contacts, rec = store[m[2]];
    if (!rec) throw new Error('Practice CRM: ' + m[1].slice(0, -1) + ' ' + m[2] + ' not found');
    if (method === 'get') return clone_(rec);
    if (method === 'patch') {
      const allowed = m[1] === 'accounts' ? ACCOUNT_MUTABLE : CONTACT_MUTABLE; const f = {};
      Object.keys(body || {}).forEach(function (k) { if (allowed.indexOf(k) >= 0) f[k] = body[k]; });
      if (!Object.keys(f).length) throw new Error('Practice CRM: no mutable fields provided');
      if (f.status && STATUSES.indexOf(f.status) < 0) throw new Error('Practice CRM: status must be one of ' + STATUSES.join(', '));
      Object.assign(rec, f);
      if (m[1] === 'accounts') { rec.parent_name = pname(rec.parent_id); rec.updated_at = stamp; }
      pdbSave_(); return clone_(rec);
    }
  }
  throw new Error('Practice CRM: unsupported ' + method.toUpperCase() + ' ' + path);
}

/** Copy the real CRM (read-only) into the practice tabs and clear practice history. */
function ensurePracticeTabs_() { sheet_(PA_SHEET, PA_COLS); sheet_(PC_SHEET, PC_COLS); }

function resetPractice_() {
  if (!settings_().token || !settings_().api) {
    ensurePracticeTabs_();
    return 'No live CRM connected, so the practice CRM is whatever you paste into the "' + PA_SHEET + '" and "' + PC_SHEET + '" tabs (one row per record, columns as in the header).';
  }
  const listLive = function (path) {
    const out = [];
    for (let pg = 1; pg < 100; pg++) {
      const j = liveCrm_('get', path + '?page_size=100&page=' + pg); const rows = j.data || [];
      Array.prototype.push.apply(out, rows);
      if (!rows.length || out.length >= (j.total || 0)) break;
    }
    return out;
  };
  const accounts = listLive('/accounts'), contacts = listLive('/contacts');
  PDB = { accounts: {}, contacts: {} };
  accounts.forEach(function (a) { PDB.accounts[a.account_id] = a; });
  contacts.forEach(function (c) { PDB.contacts[c.contact_id] = c; });
  pdbSave_();
  const ss = ss_();
  ['Practice · Proposals', 'Practice · Runs', 'Practice · Overrides'].forEach(function (n) {
    const sh = ss.getSheetByName(n); if (sh) ss.deleteSheet(sh);
  });
  // Keep practice history, but start the live view clean: archive the old log and export list.
  const stamp = now_().replace(/:/g, '.');
  ['Practice · Change Log', 'Practice · Exports'].forEach(function (n) {
    const sh = ss.getSheetByName(n); if (sh && sh.getLastRow() > 1) sh.setName(n + ' (archived ' + stamp + ')');
    else if (sh) ss.deleteSheet(sh);
  });
  return accounts.length + ' accounts and ' + contacts.length + ' contacts copied into the practice CRM (read-only from your real CRM). The old practice change log and upload batches were archived to their own tabs.';
}

function resetPracticeFromApp() {
  try {
    const lock = LockService.getScriptLock(); lock.waitLock(30000);
    try {
      const prev = PropertiesService.getScriptProperties().getProperty('OS_MODE');
      PropertiesService.getScriptProperties().setProperty('OS_MODE', 'practice');
      const msg = resetPractice_();
      if (prev && prev !== 'practice') PropertiesService.getScriptProperties().setProperty('OS_MODE', prev);
      return { ok: true, message: 'Practice copy reset: ' + msg };
    } finally { lock.releaseLock(); }
  } catch (err) { return { ok: false, message: String(err.message || err) }; }
}

function setMode(m) {
  if (m !== 'practice' && m !== 'live') return { ok: false, message: 'Unknown mode.' };
  PropertiesService.getScriptProperties().setProperty('OS_MODE', m);
  return { ok: true, message: m === 'live' ? 'LIVE mode: approvals now write to your real CRM.' : 'Practice mode: approvals only change the practice copy.' };
}

function practiceUrl_() {
  try { const sh = ss_().getSheetByName(PA_SHEET); return sh ? ss_().getUrl() + '#gid=' + sh.getSheetId() : ''; } catch (e) { return ''; }
}


// ============================== PAGE CHANGE DETECTION ==============================
// Every run stores a fingerprint (SHA-256 of the page text with whitespace collapsed) per URL.
// Next run: same fingerprint = the page didn't change; different = something on it changed.
// At scale this lets the pipeline skip unchanged pages and only re-match what moved.

const FP_COLS = ['URL', 'Fingerprint', 'First seen', 'Last changed', 'Last checked'];
function hash_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text).replace(/\s+/g, ' '), Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('').slice(0, 20);
}
function trackPageChanges_(pages) {
  const sh = sheet_('Page Fingerprints', FP_COLS);
  const rows = readObjs_(sh, FP_COLS); const byUrl = {};
  rows.forEach(function (r) { byUrl[r.URL] = r; });
  const t = now_(); const out = { changed: 0, added: 0, same: 0, changedUrls: [] };
  pages.forEach(function (p) {
    if (!p.text) return;
    const h = hash_(p.text); const r = byUrl[p.url];
    if (!r) { byUrl[p.url] = { URL: p.url, Fingerprint: h, 'First seen': t, 'Last changed': t, 'Last checked': t }; out.added++; return; }
    if (r.Fingerprint !== h) { r.Fingerprint = h; r['Last changed'] = t; out.changed++; out.changedUrls.push(p.url); }
    else out.same++;
    r['Last checked'] = t;
  });
  writeObjs_(sh, FP_COLS, Object.keys(byUrl).sort().map(function (k) { return byUrl[k]; }));
  return out;
}

// ============================== CHANGE LOG ==============================
// One row per field changed in the CRM (or practice copy): before -> after, when, which proposal.
// This is the audit trail and the source for the Salesforce upload file.

const LOG_COLS = ['Logged at', 'Mode', 'Action', 'Object', 'Record ID', 'Record name', 'Field', 'Before', 'After',
  'Proposal', 'Proposal ID', 'Reviewer note', 'Exported to'];
function logSheet_() { return sheet_(name_('Change Log'), LOG_COLS); }
function logChanges_(p, journal, action, note) {
  if (!journal || !journal.length) return;
  const t = now_(), m = mode_(), rows = [];
  journal.forEach(function (j) {
    const fields = j.created ? (j.fields || {}) : (action === 'undo' ? j.before : j.after);
    Object.keys(fields || {}).forEach(function (k) {
      rows.push([t, m, j.created ? (action === 'undo' ? 'retire (undo)' : 'insert') : (action === 'undo' ? 'undo' : 'update'),
        j.kind === 'account' ? 'Account' : 'Contact', j.id, j.name || '', k,
        j.created ? '' : String((action === 'undo' ? j.after[k] : j.before[k]) == null ? '' : (action === 'undo' ? j.after[k] : j.before[k])),
        String(fields[k] == null ? '' : fields[k]), p.title, p.fingerprint, note || '', '']);
    });
  });
  if (!rows.length) return;
  const sh = logSheet_();
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, LOG_COLS.length).setValues(rows);
}

function getHistory(limit) {
  const rows = readObjs_(logSheet_(), LOG_COLS);
  return JSON.parse(JSON.stringify(rows.slice(-1 * (limit || 300)).reverse()));
}

// ============================== SALESFORCE UPLOAD FILE ==============================
// Instead of writing approvals straight into production, build a Data Loader-style workbook
// from the Change Log for the Salesforce admin: inserts first, then updates. Records created by
// this tool carry a temporary External_Key that the admin maps to the new Salesforce Ids.

const EXPORT_COLS = ['Batch', 'Created at', 'Mode', 'Changes', 'File', 'Status', 'Uploaded at', 'Uploaded by', 'Note'];
function exportSheet_() { return sheet_(name_('Exports'), EXPORT_COLS); }
function getExports_() {
  try {
    return readObjs_(exportSheet_(), EXPORT_COLS).map(function (r) {
      const o = {}; EXPORT_COLS.forEach(function (k) { o[k] = r[k] == null ? '' : String(r[k]); }); return o; // Sheets may hand back Dates
    }).reverse();
  } catch (e) { return []; }
}

// Turn approved (queued) changes into a Data Loader workbook. Nothing is written to any CRM.
// Records this file creates get a temporary External_Key ("NEW:..."); later rows that point at
// them (e.g. successor_account, a contact's account_id) carry the same key.
function exportQueued(fps) {
  try {
    return withProposals_(function (list) {
      const want = fps && fps.length ? fps : null;
      const chosen = list.filter(function (p) { return p.status === 'queued' && (!want || want.indexOf(p.fingerprint) >= 0); })
        .sort(function (a, b) { return TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || (a.title < b.title ? -1 : 1); });
      if (!chosen.length) return { ok: false, message: 'Nothing in the Approved queue to export.' };
      const exSh = exportSheet_(); const batch = exSh.getLastRow(); // header is row 1, so first batch is #1
      const groups = { Account_Insert: {}, Account_Update: {}, Contact_Insert: {}, Contact_Update: {} };
      const logRows = [], t = now_(), m = mode_();
      chosen.forEach(function (p) {
        const refs = {}, before = {};
        (p.guards || []).forEach(function (g) { const id = g.account_id || g.contact_id; before[id] = Object.assign(before[id] || {}, g.expect || {}); });
        p.ops.forEach(function (op) {
          if (op.ref) refs[op.ref] = 'NEW:' + p.fingerprint.slice(0, 8) + '-' + op.ref;
          const f = sub_(op.fields, refs);
          const tab = { create: 'Account_Insert', create_contact: 'Contact_Insert', patch: 'Account_Update', patch_contact: 'Contact_Update' }[op.op];
          const id = op.ref ? refs[op.ref] : (op.account_id || op.contact_id);
          const rec = groups[tab][id] = groups[tab][id] || { _name: f.name || ((p.evidence || {}).account || {}).name || '', _proposal: p.title };
          if (op.note_add) { // Data Loader replaces the field, so send the full note: existing text + every line added in this batch
            const ea = (p.evidence || {}).account || {};
            const prev = rec.note != null ? rec.note : (ea.account_id === op.account_id ? (ea.note || '') : '');
            f.note = prev ? prev + '\n' + op.note_add : op.note_add;
          }
          Object.keys(f).forEach(function (k) {
            rec[k] = f[k];
            const b = (before[id] || {})[k];
            logRows.push([t, m, 'export (batch #' + batch + ')', /contact/i.test(tab) ? 'Contact' : 'Account', id, rec._name, k,
              b == null ? '' : String(b), String(f[k] == null ? '' : f[k]), p.title, p.fingerprint,
              p.reviewer_note || '', 'Batch #' + batch]);
          });
        });
      });
      const book = SpreadsheetApp.create('Salesforce upload · batch ' + batch + ' · ' + (m === 'practice' ? 'PRACTICE · ' : '') + t);
      const readme = book.getSheets()[0]; readme.setName('README');
      const counts = {};
      Object.keys(groups).forEach(function (tab) {
        const recs = groups[tab]; const ids = Object.keys(recs); counts[tab] = ids.length;
        if (!ids.length) return;
        const fields = []; ids.forEach(function (id) { Object.keys(recs[id]).forEach(function (f) { if (f.charAt(0) !== '_' && fields.indexOf(f) < 0) fields.push(f); }); });
        const header = [/Insert/.test(tab) ? 'External_Key' : 'Id'].concat(fields).concat(['Record name (reference)', 'Approved change']);
        const body = ids.map(function (id) {
          return [id].concat(fields.map(function (f) { return recs[id][f] == null ? '' : recs[id][f]; })).concat([recs[id]._name, recs[id]._proposal]);
        });
        const ws = book.insertSheet(tab);
        ws.getRange(1, 1, 1, header.length).setValues([header]);
        ws.getRange(2, 1, body.length, header.length).setValues(body);
      });
      readme.getRange(1, 1, 9, 1).setValues([
        ['Salesforce upload file · batch #' + batch + ' · ' + m + ' mode · ' + t],
        ['Every row was approved by a reviewer in the review app. Nothing here has been written to any CRM yet.'],
        ['Load order: 1) Account_Insert  2) Contact_Insert  3) Account_Update  4) Contact_Update'],
        ['External_Key (NEW:...) is a temporary key for records this file creates. After inserting, map each key to its new'],
        ['Salesforce Id and replace it wherever it appears in later tabs (e.g. successor_account, a contact\'s account_id).'],
        ['Field names are the CRM field names; map them to Salesforce API names in Data Loader (e.g. parent_id -> ParentId).'],
        ['Test in a sandbox first. When loaded, open the review app > Approved tab > Exports and click "Mark as uploaded" for batch #' + batch + '.'],
        ['Audit trail: the Change Log tab in the data sheet lists every field in this batch.'],
        ['Counts: ' + Object.keys(counts).map(function (k) { return k + ' ' + counts[k]; }).join(' · ')]]);
      const url = book.getUrl();
      exSh.appendRow(['#' + batch, t, m, chosen.length, url, 'Waiting for upload', '', '', '']);
      const lg = logSheet_(); lg.getRange(lg.getLastRow() + 1, 1, logRows.length, LOG_COLS.length).setValues(logRows);
      chosen.forEach(function (p) { p.status = 'exported'; p.result = { export_batch: batch, file: url }; });
      return { ok: true, url: url, message: 'Batch #' + batch + ' exported: ' + chosen.length + ' change(s) in a Salesforce upload file (' +
        Object.keys(counts).filter(function (k) { return counts[k]; }).map(function (k) { return counts[k] + ' ' + k.replace('_', ' '); }).join(', ') +
        '). Mark it as uploaded once the admin loads it.' };
    });
  } catch (err) { return { ok: false, message: String(err.message || err) }; }
}

// The admin loaded the file: record who/when on the batch, its changes, and the Change Log.
function markUploaded(batch, note) {
  try {
    const sh = exportSheet_(); const rows = readObjs_(sh, EXPORT_COLS);
    const i = rows.map(function (r) { return String(r.Batch); }).indexOf('#' + batch);
    if (i < 0) return { ok: false, message: 'Batch #' + batch + ' not found.' };
    if (rows[i].Status === 'Uploaded') return { ok: false, message: 'Batch #' + batch + ' is already marked uploaded.' };
    const t = now_(), by = who_();
    sh.getRange(i + 2, EXPORT_COLS.indexOf('Status') + 1, 1, 4).setValues([['Uploaded', t, by, note || '']]);
    let n = 0;
    withProposals_(function (list) {
      list.forEach(function (p) { if (p.status === 'exported' && p.result && Number(p.result.export_batch) === Number(batch)) { p.status = 'uploaded'; p.result.uploaded_at = t; p.result.uploaded_by = by; n++; } });
    });
    const lg = logSheet_();
    lg.appendRow([t, mode_(), 'marked uploaded (batch #' + batch + ')', 'Batch', '#' + batch, '', '', 'Waiting for upload', 'Uploaded',
      n + ' change(s)', '', (note || '') + ' [by ' + by + ']', rows[i].File]);
    return { ok: true, message: 'Batch #' + batch + ' marked as uploaded (' + n + ' change(s)). Logged in the Change log.' };
  } catch (err) { return { ok: false, message: String(err.message || err) }; }
}

// ============================== ACCOUNTS (search bar) ==============================

function getAccounts() {
  try {
    const accounts = CRM.accounts(), contacts = CRM.contacts();
    const byAcct = {};
    contacts.forEach(function (c) { (byAcct[c.account_id] = byAcct[c.account_id] || []).push(pick_(c, ['contact_id', 'name', 'title', 'is_active'])); });
    return { ok: true, accounts: accounts.map(function (a) {
      const o = pick_(a, ['account_id', 'name', 'parent_name', 'parent_id', 'status', 'billing_street', 'billing_city', 'billing_state',
        'billing_zip', 'care_type', 'phone', 'lifetime_revenue', 'outstanding_ar', 'successor_account', 'duplicate_of_account', 'note', 'updated_at']);
      o.contacts = byAcct[a.account_id] || []; o.is_parent = N.isParent(a);
      return o;
    }) };
  } catch (err) { return { ok: false, message: String(err.message || err), accounts: [] }; }
}

// ============================== OPERATOR SOURCES (scale) ==============================
// One row per operator: the one being synced, plus other operators' public websites mapped to show
// how location pages differ and which discovery pattern each needs. Add rows as you take more on.

const SOURCES_MAPPED = [
  { operator: 'Genesis HealthCare', website: 'https://www.genesishcc.com', status: 'Mapped', term: 'Centers',
    discovery: 'Location Finder with care-type filters',
    detail: 'Each center has its own subdomain (e.g. danvers.genesishcc.com)',
    notes: 'Collect centers from the finder, then read each center subdomain.' },
  { operator: 'Life Care Centers of America', website: 'https://lcca.com', status: 'Mapped', term: 'Locations / campuses',
    discovery: '"Find a Location" locator linked from every page',
    detail: 'Facilities follow a consistent "Life Care Center of <City>" naming pattern',
    notes: 'Consistent names make name + city a strong match signal.' },
  { operator: 'PruittHealth', website: 'https://pruitthealth.com/locator/locations', status: 'Mapped', term: 'Locations',
    discovery: 'Locator page, plus a downloadable PDF provider directory',
    detail: 'Facility microsites keyed by an ID in the URL (/microsite/facilityid376)',
    notes: 'The facility ID survives renames, so it is a stable key.' },
  { operator: 'Brookdale Senior Living', website: 'https://www.brookdale.com', status: 'Mapped', term: 'Communities',
    discovery: '"Find a Community" search by state, distance and care type',
    detail: 'Community pages reached from search results',
    notes: 'Results load from a search, so the sitemap is the better discovery source.' },
  { operator: 'The Ensign Group', website: 'https://ensigngroup.net/locations/', status: 'Mapped', term: 'Affiliate locations',
    discovery: 'Affiliate locations page',
    detail: 'Affiliates operate under their own local names',
    notes: 'Name matching will not work; match on address and confirm with CMS ownership data.' },
];
function getSources() {
  const s = settings_();
  return [{ operator: s.operator, website: s.site, status: 'Live', term: 'Facilities',
            discovery: 'Sitemap, listing pages with pagination, and homepage announcements',
            detail: 'Each facility page: schema.org data first, then labeled fields, then a plain-text address',
            notes: 'The operator this sync is pointed at.' }].concat(SOURCES_MAPPED);
}
