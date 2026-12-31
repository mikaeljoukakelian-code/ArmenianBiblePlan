// Cross-checks the Western Prelacy plan against the church's Armenian calendar PDF (Catholicosate of Cilicia).
// Usage: node scripts/compare_church_calendar.js <year> [plan.json]
// Expects data/Church-Calendar-<year>.pdf

const fs = require("fs");
const path = require("path");
const pdf = require("pdf-parse");
const { BOOK_CODES, REFERENCE_FIXES, parseReference } = require("./bible_data");

const YEAR = parseInt(process.argv[2], 10);
if (!YEAR) {
  console.error("Usage: node scripts/compare_church_calendar.js <year> [plan.json]");
  process.exit(1);
}
const dataDir = path.join(__dirname, "..", "data");
const planPath = process.argv[3] || path.join(dataDir, `armenian_${YEAR}_plan.json`);

const MONTHS_HY = ["Յունուար", "Փետրուար", "Մարտ", "Ապրիլ", "Մայիս", "Յունիս", "Յուլիս", "Օգոստոս", "Սեպտեմբեր", "Հոկտեմբեր", "Նոյեմբեր", "Դեկտեմբեր"];

// Armenian abbreviations (spaces removed). Ա/Բ Թագաւորաց are 1-2 Samuel; Գ/Դ are 1-2 Kings.
const HY_BOOKS = {
  "Ծն": "Genesis", "Ելք": "Exodus", "Ղեւտ": "Leviticus", "Թւ": "Numbers", "Բ.Օր": "Deuteronomy",
  "Յես": "Joshua", "Դտ": "Judges", "Ա.Թգ": "1 Samuel", "Բ.Թգ": "2 Samuel", "Գ.Թգ": "1 Kings", "Դ.Թգ": "2 Kings",
  "Ա.Մն": "1 Chronicles", "Բ.Մն": "2 Chronicles", "Նեմ": "Nehemiah", "Եսթ": "Esther", "Յոբ": "Job",
  "Առ": "Proverbs", "Երգ": "Song of Songs", "Իմստ": "Wisdom", "Ես": "Isaiah", "Եր": "Jeremiah",
  "Ողբ": "Lamentations", "Բրք": "Baruch", "Եզ": "Ezekiel", "Դն": "Daniel", "Ովս": "Hosea", "Յվլ": "Joel",
  "Ամս": "Amos", "Աբդ": "Obadiah", "Յվն": "Jonah", "Մք": "Micah", "Նհ": "Nahum", "Ամբ": "Habakkuk",
  "Սփ": "Zephaniah", "Անգ": "Haggai", "Զք": "Zechariah", "Մղ": "Malachi", "Յդթ": "Judith", "Բ.Մկ": "2 Maccabees",
  "Մտ": "Matthew", "Մր": "Mark", "Ղկ": "Luke", "Յհ": "John", "Գրծ": "Acts", "Հռ": "Romans",
  "Ա.Կր": "1 Corinthians", "Բ.Կր": "2 Corinthians", "Գղ": "Galatians", "Եփ": "Ephesians", "Փլպ": "Philippians",
  "Կղ": "Colossians", "Ա.Թս": "1 Thessalonians", "Բ.Թս": "2 Thessalonians", "Ա.Տմ": "1 Timothy",
  "Բ.Տմ": "2 Timothy", "ԲՏմ": "2 Timothy", "Տիտ": "Titus", "Եբր": "Hebrews", "Յկ": "James",
  "Ա.Պտ": "1 Peter", "Բ.Պտ": "2 Peter", "Ա.Յհ": "1 John", "Բ.Յհ": "2 John", "Գ.Յհ": "3 John", "Յդ": "Jude",
};

// Splits the calendar text into { "YYYY-MM-DD": text }. A day starts with its number on its own line,
// followed by a weekday abbreviation; page numbers lack the latter.
function splitDays(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const days = {};
  let month = -1;
  let day = 0;
  let key = null;
  for (let i = 0; i < lines.length; i++) {
    const header = MONTHS_HY.indexOf(lines[i].replace(` ${YEAR}`, ""));
    if (lines[i].endsWith(` ${YEAR}`) && header === month + 1) {
      month = header;
      day = 0;
      key = null;
    } else if (month >= 0 && lines[i] === String(day + 1) && /^(†\s*)?((Կիր|Բշ|Գշ|Դշ|Եշ|Ուր|Շբ)\.|ԱՒԱԳ\s)/i.test(lines[i + 1] || "")) {
      day++;
      key = `${YEAR}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      days[key] = "";
    } else if (key) {
      days[key] += ` ${lines[i]}`;
    }
  }
  return days;
}

function churchRefs(dayText, unknown) {
  const refs = [];
  // Typos seen in the PDF: "8.3.13", "1-7-9", "9.10-10-6"; a group may also lack its closing parenthesis.
  const flat = dayText.replace(/\s+/g, " ").replace(/[–—]/g, "-").replace(/(\d+\.\d+)\.(\d+)/g, "$1-$2")
    .replace(/ (\d+)-(\d+)-(\d+)/g, " $1.$2-$3").replace(/(\.\d+)-(\d+)-(\d+)/g, "$1-$2.$3");
  for (const [, group] of flat.matchAll(/\(([^()]*?\d+\.\s*\d+[^()]*)/g)) {
    let book = null;
    for (const piece of group.split(/[\u0589\u055D;,:]/)) {
      const m = /^(.*?)\s*(\d+)\.\s*(\d+)(?:\s*-\s*(?:(\d+)\.\s*)?(\d+))?/.exec(piece.replace(/^.*\.-/, "").trim());
      if (!m) continue;
      const abbr = m[1].replace(/[\s.]+$/, "").replace(/\s+/g, "");
      if (abbr) book = HY_BOOKS[abbr] || (unknown.add(abbr), null);
      if (book) refs.push(key(BOOK_CODES[book], m[2], m[3], m[4], m[5]));
    }
  }
  return refs;
}

function key(code, c1, v1, c2, v2) {
  const end = v2 ? `-${c2 || c1}.${v2}` : "";
  return `${code} ${+c1}.${+v1}${end}`;
}

function planRefs(refs) {
  return refs.map((r) => {
    const p = parseReference(REFERENCE_FIXES[r] || r);
    if (!p) return r;
    const single = p.startChapter === p.endChapter && p.startVerse === p.endVerse;
    return key(p.code, p.startChapter, p.startVerse, p.endChapter, single ? undefined : p.endVerse);
  });
}

async function main() {
  const text = (await pdf(fs.readFileSync(path.join(dataDir, `Church-Calendar-${YEAR}.pdf`)))).text;
  const church = splitDays(text);
  const plan = JSON.parse(fs.readFileSync(planPath, "utf8"));
  const unknown = new Set();
  let same = 0;
  let total = 0;
  const conflicts = [];
  const shorter = [];
  for (const d of plan.calendar) {
    const date = `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
    total++;
    if (church[date] === undefined) {
      conflicts.push(`${date}: day not found in church PDF`);
      continue;
    }
    const a = planRefs(d.references);
    const b = churchRefs(church[date], unknown);
    const onlyOnline = a.filter((r) => !b.includes(r));
    const onlyChurch = b.filter((r) => !a.includes(r));
    if (!onlyOnline.length && !onlyChurch.length) same++;
    else if (!onlyChurch.length) shorter.push(`${date}: ${onlyOnline.length} extra online [${onlyOnline.join("; ")}]`);
    else conflicts.push(`${date}: online [${onlyOnline.join("; ")}]  church [${onlyChurch.join("; ")}]`);
  }
  console.log(`--- Conflicts (review these) ---\n${conflicts.join("\n") || "none"}`);
  console.log(`\n--- Online lists more than the church PDF's liturgy readings ---\n${shorter.join("\n") || "none"}`);
  console.log(`\nChurch PDF days found: ${Object.keys(church).length}`);
  console.log(`Days with identical readings: ${same}/${total}`);
  if (unknown.size) console.log(`Unknown Armenian abbreviations: ${[...unknown].join(", ")}`);
}

main().catch((err) => {
  console.error("FAILED:", err.message);
  process.exitCode = 1;
});
