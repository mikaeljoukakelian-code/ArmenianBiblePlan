// Usage: node scripts/validate_armenian_refs.js <year>
// Errors (exit code 1): missing days, unknown books, backwards ranges. Warnings: unusual formatting or spans.
const fs = require("fs");
const path = require("path");
const { REFERENCE_FIXES, parseReference } = require("./bible_data");
const { englishLastVerse, vulgateLastVerse } = require("./verse_counts");

const year = parseInt(process.argv[2], 10);
if (!year) {
  console.error("Usage: node scripts/validate_armenian_refs.js <year>");
  process.exit(1);
}
const file = path.join(__dirname, "..", "data", `armenian_${year}_plan.json`);
const data = JSON.parse(fs.readFileSync(file, "utf8"));

// A reasonably permissive pattern for a single scripture reference:
// optional leading number (1/2/3), book name (letters/spaces/periods), chapter:verse, optional range.
const REF_PATTERN = /^[1-3]?\s?[A-Za-z][A-Za-z. ]*\d+(:\d+)?([-–—]\d+(:\d+)?)?\.?$/;

const errors = [];
const warnings = [];
const expectedDays = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86400000;
if (data.calendar.length !== expectedDays) errors.push(`Expected ${expectedDays} days, found ${data.calendar.length}`);

let totalRefs = 0;
for (const [i, entry] of data.calendar.entries()) {
  const where = `${entry.monthName} ${entry.day}`;
  const expected = new Date(Date.UTC(year, 0, i + 1));
  if (entry.year !== year || entry.month !== expected.getUTCMonth() + 1 || entry.day !== expected.getUTCDate()) {
    errors.push(`${where}: out of sequence`);
  }
  if (entry.parseWarning) errors.push(`${where}: day was not found in the PDF`);
  for (const raw of entry.references) {
    totalRefs++;
    const ref = REFERENCE_FIXES[raw] || raw;
    const p = parseReference(ref);
    if (p) {
      for (const [chapter, verse] of [[p.startChapter, p.startVerse], [p.endChapter, p.endVerse]]) {
        const last = englishLastVerse(p.code, chapter);
        if (!last) warnings.push(`${where}: no chapter ${chapter} "${raw}"`);
        else if (verse > last) {
          const note = verse <= vulgateLastVerse(p.code, chapter) ? "numbering difference" : "possible typo";
          warnings.push(`${where}: verse ${verse} is past ${p.code} ${chapter}:${last}, ${note} "${raw}"`);
        }
      }
    }
    if (!p) errors.push(`${where}: cannot read "${raw}"`);
    else if (p.endChapter < p.startChapter || (p.endChapter === p.startChapter && p.endVerse < p.startVerse)) {
      errors.push(`${where}: range goes backwards "${raw}"`);
    } else if (!REF_PATTERN.test(ref)) warnings.push(`${where}: unusual format "${raw}"`);
    else if (p.endChapter - p.startChapter > 2) warnings.push(`${where}: spans many chapters "${raw}"`);
  }
}

for (const w of warnings) console.log(`WARNING ${w}`);
for (const e of errors) console.log(`ERROR ${e}`);
console.log(`\nReferences: ${totalRefs}, warnings: ${warnings.length}, errors: ${errors.length}`);
if (errors.length) process.exitCode = 1;
