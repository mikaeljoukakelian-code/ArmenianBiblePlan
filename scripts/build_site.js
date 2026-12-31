// Phase 4: Builds a static, self-contained fallback HTML page listing the Armenian Apostolic Church
// daily lectionary day-by-day with direct bible.com deep links - usable immediately (phone or laptop)
// without any bible.com Partner Portal approval. Data is embedded inline so the page works even opened
// directly as a local file (no server/fetch/CORS required).

const fs = require("fs");
const path = require("path");
const {
  REFERENCE_FIXES, parseReference, DEUTERO_BOOKS, armenianVersionId, ENGLISH_VERSION_ID,
} = require("./bible_data");

// The two newest years are embedded, so the arrows work across New Year.
const dataDir = path.join(__dirname, "..", "data");
const PLANS = fs.readdirSync(dataDir)
  .filter((f) => /^armenian_\d{4}_plan\.json$/.test(f))
  .sort()
  .slice(-2)
  .map((f) => require(path.join(dataDir, f)));
const LATEST_META = PLANS[PLANS.length - 1].meta;
const { lastVerse: knownLastVerse } = require("./verse_counts");

// bible.com links that include the version name are the form its app opens most reliably; version 2860 has none we can use.
const GRABAR_VERSION_ID = 2909;
const VERSION_ABBR = { 114: "NKJV", 1987: "WARMB", 2325: "WANTACOC", [GRABAR_VERSION_ID]: encodeURIComponent("ԳՐԲ1895") };
// A longer range is one the church selects readings from, not one to read straight through.
const MAX_CHAPTERS_READ_THROUGH = 10;

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Computes the weekday name for a Y/M/D via UTC construction (avoids local-timezone off-by-one).
function weekdayName(year, month, day) {
  return WEEKDAY_NAMES[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

// Lightweight keyword-based classification for visually highlighting fasting days and major feast
// days in the lectionary title. Not a canonical liturgical authority - just a helpful visual cue.
const FAST_RE = /\bfast\b|median day of great lent|first day of lent/i;
const FEAST_RE = /\bfeast\b|nativity|christmas|epiphany|\beaster\b|pentecost|\bascension\b|transfiguration|assumption|exaltation of the holy cross|annunciation|\bpresentation\b|palm sunday|vartavar|discovery of the holy cross|apparition of the holy cross/i;
function classifyDay(title) {
  if (!title) return { fast: false, feast: false };
  const fast = FAST_RE.test(title);
  const feast = !fast && FEAST_RE.test(title);
  return { fast, feast };
}

function bibleLink(versionId, code, chapter, verse, endVerse) {
  const versePart = verse ? (endVerse && endVerse !== verse ? `.${verse}-${endVerse}` : `.${verse}`) : "";
  const abbr = VERSION_ABBR[versionId] ? `.${VERSION_ABBR[versionId]}` : "";
  return `https://www.bible.com/bible/${versionId}/${code}.${chapter}${versePart}${abbr}`;
}

const missingCounts = new Set();
function lastVerse(versionId, code, chapter) {
  const n = knownLastVerse(versionId, code, chapter);
  if (!n) missingCounts.add(`${versionId}/${code}.${chapter}`);
  return n;
}

function rangeLabel(chapter, from, to) {
  return `${chapter}:${from}${to > from ? `&ndash;${to}` : ""}`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

// Builds link info for one reference string as a list of parts. A same-chapter ref is one part. A ref
// that crosses chapters (e.g. "Luke 20:41-21:4") has no single bible.com link, so it becomes one
// verse-bounded part per chapter.
function buildRefLinks(ref) {
  const parsed = parseReference(ref);
  if (!parsed) return { text: ref, unresolved: true };
  const { book, code, startChapter, startVerse, endChapter, endVerse, crossesChapters } = parsed;
  const isDeutero = DEUTERO_BOOKS.has(book);
  const armVersionId = armenianVersionId(book);

  const armLink = (chapter, from, to) => bibleLink(armVersionId, code, chapter, from, to);
  const enLink = (chapter, from, to) => (isDeutero ? null : bibleLink(ENGLISH_VERSION_ID, code, chapter, from, to));
  // Whether the Grabar version has the deuterocanonical books is unconfirmed.
  const grabarLink = (chapter, from, to) => (isDeutero ? null : bibleLink(GRABAR_VERSION_ID, code, chapter, from, to));
  const links = (chapter, from, to, enTo = to) => ({
    grabarUrl: grabarLink(chapter, from, to), armUrl: armLink(chapter, from, to), enUrl: enLink(chapter, from, enTo),
  });

  if (!crossesChapters) {
    return { text: ref, armDeutero: isDeutero, parts: [{ label: null, ...links(startChapter, startVerse, endVerse) }] };
  }

  if (endChapter - startChapter >= MAX_CHAPTERS_READ_THROUGH) {
    // Verse 1 is omitted so the link opens the whole chapter.
    const from = startVerse === 1 ? undefined : startVerse;
    const text = /selections/i.test(ref) ? ref : `${ref} (selections)`;
    return { text, armDeutero: isDeutero, parts: [{ label: null, ...links(startChapter, from) }] };
  }

  const parts = [];
  for (let chapter = startChapter; chapter <= endChapter; chapter++) {
    const from = chapter === startChapter ? startVerse : 1;
    const armTo = chapter === endChapter ? endVerse : lastVerse(armVersionId, code, chapter);
    const enTo = chapter === endChapter ? endVerse : (isDeutero ? null : lastVerse(ENGLISH_VERSION_ID, code, chapter));
    parts.push({ label: rangeLabel(chapter, from, armTo), ...links(chapter, from, armTo, enTo) });
  }
  return { text: ref, armDeutero: isDeutero, parts };
}

// Precompute every calendar day (including "No Readings" days) with resolved links, used both
// for server-rendered HTML and as an embedded JSON blob the client script uses to find "today".
const CALENDAR_DAYS = PLANS.flatMap((p) => p.calendar).map((d) => {
  const dateStr = `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
  const { fast, feast } = classifyDay(d.title);
  return {
    date: dateStr,
    dateLabel: `${weekdayName(d.year, d.month, d.day)}, ${d.monthName} ${d.day}`,
    title: d.title || "",
    noReadings: !!d.noReadings,
    fast,
    feast,
    refs: d.noReadings ? [] : d.references.map((r) => buildRefLinks(REFERENCE_FIXES[r] || r)),
  };
});

if (missingCounts.size) {
  throw new Error(`Unknown chapter lengths: ${[...missingCounts].sort().join(", ")}`);
}

const DEUTERO_NOTE = ' <sup title="Not in WARMB/WANTACOC or NKJV; shown from the ՆԷԱ (New Ejmiatsin) Armenian Bible instead.">&dagger;</sup>';

function renderRefHtml(r) {
  if (r.unresolved) return `<span class="unresolved">${escapeHtml(r.text)}</span>`;
  const deuteroNote = r.armDeutero ? DEUTERO_NOTE : "";
  const [first, ...rest] = r.parts;
  const cont = rest.map((p) => ` <a class="cont-link" href="${p.armUrl}" target="_blank" rel="noopener" title="Continue with ${p.label}">cont.&rarr;</a>`).join("");
  const en = first.enUrl ? ` <a class="en-link" href="${first.enUrl}" target="_blank" rel="noopener">EN</a>` : "";
  return `<a class="arm-link" href="${first.armUrl}" target="_blank" rel="noopener">${escapeHtml(r.text)}</a>${deuteroNote}${cont}${en}`;
}

function renderDayInner(d) {
  const badge = d.fast ? '<span class="badge fast-badge">Fast</span> ' : (d.feast ? '<span class="badge feast-badge">Feast</span> ' : "");
  const title = d.title ? `<span class="tag">${escapeHtml(d.title)}</span> ` : "";
  const body = d.noReadings
    ? `<span class="no-readings">No readings appointed</span>`
    : d.refs.map(renderRefHtml).join(", ");
  return `<span class="date">${escapeHtml(d.dateLabel)}</span> ${badge}${title}${body}`;
}

function renderPill(url, label, cls) {
  return url ? `<a class="pill ${cls}" href="${url}" target="_blank" rel="noopener">${label}</a>` : "";
}

function renderPills({ grabarUrl, armUrl, enUrl }) {
  return `<span class="pills">${renderPill(grabarUrl, "Գրաբար", "grabar")}${renderPill(armUrl, "Armenian", "arm")}${renderPill(enUrl, "English", "en")}</span>`;
}

// The card shows one reference per row with Armenian/English buttons; passages that cross a chapter
// boundary are split into two parts because bible.com has no single link for them.
function renderCardReading(r) {
  if (r.unresolved) return `<div class="reading"><span class="unresolved">${escapeHtml(r.text)}</span></div>`;
  // U+2060 word joiners stop the verse range from wrapping at the dash.
  const ref = escapeHtml(r.text.replace(/[.\s]+$/, "")).replace(/-/g, "&#8288;&ndash;&#8288;") + (r.armDeutero ? DEUTERO_NOTE : "");
  if (r.parts.length === 1) {
    const [only] = r.parts;
    return `<div class="reading"><div class="reading-row"><span class="ref">${ref}</span>${renderPills(only)}</div></div>`;
  }
  const parts = r.parts.map((p, i) => `<div class="reading-part"><span class="part-label"><b>Part ${i + 1}</b>${p.label}</span>${renderPills(p)}</div>`).join("");
  return `<div class="reading"><div class="reading-row"><span class="ref">${ref}</span></div>${parts}</div>`;
}

function renderCardInner(d) {
  const badge = d.fast ? '<span class="badge fast-badge">Fast</span> ' : (d.feast ? '<span class="badge feast-badge">Feast</span> ' : "");
  const meta = (badge || d.title) ? `<div class="card-meta">${badge}${d.title ? `<span class="tag">${escapeHtml(d.title)}</span>` : ""}</div>` : "";
  const readings = d.noReadings
    ? `<div class="reading"><span class="no-readings">No readings appointed</span></div>`
    : d.refs.map(renderCardReading).join("");
  return `${meta}<div class="readings">${readings}</div>`;
}

function renderCalendarDays() {
  return CALENDAR_DAYS.map((d) => {
    const cls = [d.fast ? "fast" : "", d.feast ? "feast" : ""].filter(Boolean).join(" ");
    const classAttr = cls ? ` class="${cls}"` : "";
    return `<li data-date="${d.date}"${classAttr}>${renderDayInner(d)}</li>`;
  }).join("\n");
}

const CALENDAR_JSON = JSON.stringify(CALENDAR_DAYS.map((d) => ({
  date: d.date,
  dateLabel: d.dateLabel,
  title: d.title,
  noReadings: d.noReadings,
  fast: d.fast,
  feast: d.feast,
  html: renderCardInner(d),
})));

// Copy the cropped photo (left side of the Sevan peninsula panorama) into site/ so the static page
// can reference it with a plain relative path, used as a top banner image above the content.
const bgSrc = path.join(__dirname, "..", "data", "sevan_left.jpg");
const bgFileName = "sevan_left.jpg";
fs.mkdirSync(path.join(__dirname, "..", "site"), { recursive: true });
fs.copyFileSync(bgSrc, path.join(__dirname, "..", "site", bgFileName));

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Armenian Apostolic Daily Bible Readings</title>
<style>
  body { font-family: Georgia, 'Times New Roman', serif; line-height: 1.5; color: #222; background: #fdfaf5; margin: 0; padding: 0 0 3rem; }
  .banner { width: 100%; max-height: 260px; object-fit: cover; object-position: center 35%; display: block; }
  .page { max-width: 900px; margin: 0 auto; padding: 1.5rem 1.75rem; }
  h1 { font-size: 1.6rem; margin-top: 0; }
  h2 { border-bottom: 2px solid #7a1f2b; padding-bottom: 0.3rem; margin-top: 1.5rem; }
  .summary { color: #444; margin-bottom: 0.4rem; }
  .more-info { font-size: 0.9rem; color: #555; margin-bottom: 1.5rem; }
  .more-info summary { cursor: pointer; color: #7a1f2b; font-weight: bold; margin-bottom: 0.5rem; }
  .more-info p { margin: 0.5rem 0; }
  .more-info h3 { font-size: 0.95rem; color: #7a1f2b; margin: 0.9rem 0 0.3rem; }
  .more-info ul { margin: 0.3rem 0; padding-left: 1.2rem; }
  .more-info li { margin: 0.25rem 0; }
  .today-wrap { position: relative; margin: 1.6rem 0 1.5rem; }
  .today-legend { position: absolute; top: -0.8rem; left: 50%; transform: translateX(-50%); z-index: 1; margin: 0; padding: 0 0.7rem; border: none; background: #fdfaf5; font-size: 0.95rem; font-weight: normal; font-style: italic; color: #6a5153; white-space: nowrap; }
  @media (max-width: 360px) { .today-legend { font-size: 0.85rem; padding: 0 0.4rem; } }
  #today-card { border: 2px solid #7a1f2b; background: #fff8ef; border-radius: 10px; padding: 1.1rem 1.2rem 1rem; }
  #today-card.feast { border-color: #c9971b; background: #fff8e2; }
  #today-card.fast { border-color: #5b7c99; background: #eef4f8; }
  .today-nav { display: flex; align-items: center; gap: 0.5rem; border-top: 1px solid #e8d9c4; margin-top: 0.5rem; padding-top: 0.3rem; }
  .nav-middle { flex: 1; text-align: center; }
  .today-date { text-align: center; font-size: 1.15rem; font-weight: bold; color: #7a1f2b; }
  @media (max-width: 540px) {
    .banner { max-height: 110px; }
    .page { padding: 0.75rem; }
    .today-date { font-size: min(1.05rem, 4.5vw); white-space: nowrap; }
    #today-card a.pill { padding: 0.4rem 0.65rem; }
  }
  .nav-arrow { width: 44px; height: 44px; background: none; border: none; color: #7a1f2b; font-size: 1.3rem; line-height: 1; cursor: pointer; flex: none; padding: 0; opacity: 0.7; }
  .nav-arrow:hover:not(:disabled) { opacity: 1; }
  .nav-arrow:disabled { color: #c9b8bc; cursor: default; opacity: 0.4; }
  .back-link { font-size: 0.85rem; }
  .card-meta { margin-top: 0.3rem; text-align: center; font-size: 0.9rem; }
  .readings { margin-top: 0.5rem; border-top: 1px solid #e8d9c4; }
  .reading { padding: 0.65rem 0.2rem; border-bottom: 1px solid #efe3d2; }
  .reading:last-child { border-bottom: none; padding-bottom: 0.1rem; }
  .reading-row, .reading-part { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.4rem 0.75rem; }
  .ref { font-size: 1.05rem; font-weight: bold; color: #222; }
  .reading-part { margin-top: 0.45rem; padding-left: 0.6rem; border-left: 3px solid #e1c9a6; }
  .part-label { font-size: 0.9rem; color: #555; }
  .part-label b { color: #7a1f2b; margin-right: 0.35rem; }
  .pills { display: flex; gap: 0.4rem; flex: none; font-family: system-ui, sans-serif; }
  a.pill { font-size: 0.82rem; padding: 0.4rem 0.85rem; border-radius: 999px; border: 1px solid #7a1f2b; color: #7a1f2b; background: #fff; text-decoration: none; }
  a.pill.arm { background: #7a1f2b; color: #fff; }
  a.pill.grabar { background: #f3e6cf; border-color: #8c6a2f; color: #4a3410; }
  a.pill:hover { opacity: 0.85; text-decoration: none; }
  .filter-controls { display: grid; grid-template-columns: minmax(190px, 0.7fr) minmax(0, 1.3fr); gap: 0.75rem; margin-bottom: 1rem; }
  .filter-controls label { display: flex; flex-direction: column; gap: 0.3rem; color: #444; font-size: 0.9rem; font-weight: bold; }
  .filter-controls select, .filter-controls input { width: 100%; min-height: 44px; padding: 0.55rem 0.7rem; border: 2px solid #8c6a57; border-radius: 4px; background: #fff; color: #222; font: inherit; box-sizing: border-box; }
  .filter-controls select { border-color: #7a1f2b; cursor: pointer; }
  .filter-controls select:focus, .filter-controls input:focus { outline: 3px solid #dfc9a8; outline-offset: 1px; }
  @media (max-width: 540px) { .filter-controls { grid-template-columns: 1fr; gap: 0.6rem; } }
  ul.plan { list-style: none; padding: 0; margin: 0; }
  ul.plan li { padding: 0.4rem 0.5rem; border-bottom: 1px solid #e5ddd0; border-left: 4px solid transparent; }
  ul.plan li:hover { background: #f5eee0; }
  ul.plan li.feast { background: #fff8e2; border-left-color: #c9971b; }
  ul.plan li.fast { background: #eef4f8; border-left-color: #5b7c99; }
  ul.plan li.is-today { outline: 2px solid #7a1f2b; outline-offset: -2px; }
  .date { font-weight: bold; color: #7a1f2b; display: inline-block; min-width: 9rem; }
  .tag { font-style: italic; color: #555; }
  .badge { font-size: 0.7rem; font-weight: bold; text-transform: uppercase; letter-spacing: 0.03em; border-radius: 3px; padding: 0.1rem 0.4rem; margin-right: 0.3rem; display: inline-block; }
  .feast-badge { background: #c9971b; color: #fff; }
  .fast-badge { background: #5b7c99; color: #fff; }
  a { color: #1a5276; text-decoration: none; }
  a:hover { text-decoration: underline; }
  a.en-link { font-size: 0.8rem; color: #7a1f2b; border: 1px solid #7a1f2b; border-radius: 4px; padding: 0 0.3rem; text-decoration: none; }
  a.en-link:hover { background: #7a1f2b; color: #fff; }
  a.cont-link { font-size: 0.8rem; color: #888; }
  .unresolved, .no-readings { color: #999; font-style: italic; }
</style>
<!-- Cloudflare Web Analytics -->
<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "d1bfa8daaf504008b837aaeb3ffb8f78"}'></script>
<!-- End Cloudflare Web Analytics -->
</head>
<body>
<img class="banner" src="${bgFileName}" alt="Sevan peninsula monasteries, Armenia">
<div class="page">

<div class="today-wrap">
  <h2 id="today-heading" class="today-legend">Give us this day our daily bread</h2>
  <div id="today-card">
    <div id="today-date" class="today-date" aria-live="polite">Loading...</div>
    <div id="today-body">Loading...</div>
    <div class="today-nav">
      <button id="prev-day" class="nav-arrow" type="button" aria-label="Previous day">&larr;</button>
      <span class="nav-middle"><a href="#" id="back-to-today" class="back-link" style="display:none;">&uarr; Back to Today</a></span>
      <button id="next-day" class="nav-arrow" type="button" aria-label="Next day">&rarr;</button>
    </div>
  </div>
</div>

<h1>📖 Armenian Apostolic Daily Bible Readings</h1>
<p class="summary">Daily Scripture readings following the Armenian Apostolic Church's liturgical calendar, compiled by AREC (Western Prelacy).</p>
<details class="more-info">
  <summary>More info</summary>
  <p lang="hy">${escapeHtml(LATEST_META.nameHy.replace(/ \d{4}\./, "։"))}</p>
  <p>The Church's appointed readings for each day, following its feasts, fasts and commemorations. Compiled by the Armenian Religious Education Council (AREC), Western Prelacy of the Armenian Apostolic Church of America (<a href="${escapeHtml(LATEST_META.sourceUrl)}" target="_blank" rel="noopener">source</a>).</p>
  <h3>Bible versions</h3>
  <ul>
    <li><b>Գրաբար</b> (Classical Armenian): 1895 edition</li>
    <li><b>Armenian</b> (Western): Old Testament, 1853 Bible (WARMB); New Testament, Catholicosate of Cilicia translation (WANTACOC)</li>
    <li><b>English</b>: New King James Version</li>
    <li><b>&dagger;</b> Deuterocanonical books (such as Wisdom or Sirach): New Ejmiatsin Armenian Bible only</li>
  </ul>
  <h3>Why read Գրաբար?</h3>
  <p>It is no longer spoken, but it is still the language of Armenian worship. The Bible was first translated into it in the 5th century, soon after Mesrop Mashtots created the alphabet, and that translation is often called the &ldquo;Queen of translations&rdquo;. Reading it connects your daily reading with what you hear in church.</p>
  <p><span class="badge feast-badge">Feast</span> and <span class="badge fast-badge">Fast</span> days are highlighted.</p>
</details>

<h2 id="list-heading">All readings</h2>
<div class="filter-controls">
  <label for="month-filter">Go to month
    <select id="month-filter" class="month-filter">
      <option value="all">All months</option>
      ${MONTH_NAMES.map((month, index) => `<option value="${String(index + 1).padStart(2, "0")}">${month}</option>`).join("")}
    </select>
  </label>
  <label for="text-filter">Search readings
    <input type="search" id="text-filter" class="filter" placeholder="Type a date, feast, or book (e.g. Isaiah)...">
  </label>
</div>
<p id="list-empty" class="no-readings" hidden>No matching readings.</p>
<ul class="plan" id="plan-list">
${renderCalendarDays()}
</ul>
</div>

<script>
  var CALENDAR = ${CALENDAR_JSON};
  var MONTH_NAMES = ${JSON.stringify(MONTH_NAMES)};

  function todayStr() {
    // ?date=YYYY-MM-DD previews the page as it will look on that day.
    var preview = new URLSearchParams(location.search).get('date');
    if (/^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$/.test(preview || '')) return preview;
    var d = new Date();
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var dd = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + mm + '-' + dd;
  }

  var TODAY = todayStr();
  var YEAR = TODAY.slice(0, 4);

  // A date without data gets a placeholder; another year's readings would be wrong.
  function findTodayIndex() {
    var idx = CALENDAR.findIndex(function (d) { return d.date >= TODAY; });
    if (idx !== -1 && CALENDAR[idx].date === TODAY) return idx;
    if (idx === -1) idx = CALENDAR.length;
    var parts = TODAY.split('-');
    var label = new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    CALENDAR.splice(idx, 0, { date: TODAY, dateLabel: label, html: '<div class="readings"><div class="reading"><span class="no-readings">Readings for this date have not been added yet.</span></div></div>' });
    return idx;
  }

  var todayIndex = findTodayIndex();
  var viewedIndex = todayIndex;

  function renderCard(index) {
    if (index < 0) index = 0;
    if (index > CALENDAR.length - 1) index = CALENDAR.length - 1;
    viewedIndex = index;
    var entry = CALENDAR[index];
    var card = document.getElementById('today-card');
    var body = document.getElementById('today-body');
    var date = document.getElementById('today-date');
    var backLink = document.getElementById('back-to-today');
    body.innerHTML = entry.html;
    date.textContent = entry.dateLabel + ', ' + entry.date.slice(0, 4);
    card.classList.toggle('feast', !!entry.feast);
    card.classList.toggle('fast', !!entry.fast);
    document.querySelectorAll('#plan-list li.is-today').forEach(function (li) { li.classList.remove('is-today'); });
    var li = document.querySelector('#plan-list li[data-date="' + entry.date + '"]');
    if (li) li.classList.add('is-today');
    if (index === todayIndex) {
      backLink.style.display = 'none';
    } else {
      backLink.style.display = '';
    }
    document.getElementById('prev-day').disabled = index <= 0;
    document.getElementById('next-day').disabled = index >= CALENDAR.length - 1;
  }

  renderCard(viewedIndex);

  document.getElementById('prev-day').addEventListener('click', function () { renderCard(viewedIndex - 1); });
  document.getElementById('next-day').addEventListener('click', function () { renderCard(viewedIndex + 1); });
  document.getElementById('back-to-today').addEventListener('click', function (e) {
    e.preventDefault();
    renderCard(todayIndex);
  });

  var input = document.querySelector('input.filter');
  var monthSelect = document.getElementById('month-filter');
  var list = document.getElementById('plan-list');

  function applyFilter() {
    var query = input.value.trim().toLowerCase();
    var selectedMonth = monthSelect.value;
    var shown = 0;
    list.querySelectorAll('li').forEach(function (li) {
      var matchesYear = li.dataset.date.slice(0, 4) === YEAR;
      var matchesMonth = selectedMonth === 'all' || li.dataset.date.slice(5, 7) === selectedMonth;
      var matchesText = li.textContent.toLowerCase().includes(query);
      var visible = matchesYear && matchesMonth && matchesText;
      li.style.display = visible ? '' : 'none';
      if (visible) shown++;
    });
    document.getElementById('list-empty').hidden = shown > 0;
  }

  input.addEventListener('input', applyFilter);
  monthSelect.addEventListener('change', applyFilter);

  document.getElementById('list-heading').textContent = 'All ' + YEAR + ' readings';
  monthSelect.value = TODAY.slice(5, 7);
  applyFilter();
</script>
</body>
</html>
`;

const outPath = path.join(__dirname, "..", "site", "index.html");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html, "utf8");
console.log(`Wrote ${outPath}`);

// Quick sanity report: how many Armenian references failed to resolve to a bible.com link.
let unresolved = 0;
let total = 0;
let deutero = 0;
for (const d of CALENDAR_DAYS) {
  for (const r of d.refs) {
    total++;
    if (r.unresolved) {
      unresolved++;
      console.warn(`  Could not build a link for: "${r.text}" (${d.date})`);
    } else if (r.armDeutero) {
      deutero++;
    }
  }
}
console.log(`Armenian references: ${total}, unresolved (no link): ${unresolved}, deuterocanonical fallback (version 2860): ${deutero}`);
