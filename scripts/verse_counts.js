const path = require("path");

const dataDir = path.join(__dirname, "..", "data");
// Counts observed on bible.com per version ID; these override the general tables.
const OBSERVED = require(path.join(dataDir, "chapter_last_verse.json"));
const ENGLISH = require(path.join(dataDir, "versification", "eng.json")).maxVerses;
const VULGATE = require(path.join(dataDir, "versification", "vul.json")).maxVerses;

const count = (table, code, chapter) => Number((table[code] || [])[chapter - 1]) || 0;

function lastVerse(versionId, code, chapter) {
  return (OBSERVED[versionId] || {})[`${code}.${chapter}`] || count(ENGLISH, code, chapter);
}

module.exports = {
  lastVerse,
  englishLastVerse: (code, chapter) => count(ENGLISH, code, chapter),
  vulgateLastVerse: (code, chapter) => count(VULGATE, code, chapter),
};
