# Armenian Apostolic Daily Bible Readings

Live site: https://mikaeljoukakelian-code.github.io/ArmenianBiblePlan/

## How it works

```mermaid
flowchart LR
  A[Western Prelacy PDFs] -->|gen:armenian| B[data/armenian_YEAR_plan.json]
  B -->|gen:site| C[site/index.html]
  C -->|push to main| D[GitHub Actions] --> E[GitHub Pages]
  C -->|reading links| F[bible.com]
```

- **Static site.** One self-contained HTML file with the data embedded. There is no server or database.
- **Hosting.** GitHub Pages, from the `mikaeljoukakelian-code/ArmenianBiblePlan` repository. [deploy-pages.yml](.github/workflows/deploy-pages.yml) publishes the `site/` folder on every push to `main`. It does not rebuild or test, so `site/index.html` must be built and committed.
- **Analytics.** Cloudflare Web Analytics.
- **Years.** The two newest data files are embedded, so the arrows work across New Year. The list, month filter and search show only the current year, taken from the visitor's device date. A date with no data shows a "not added yet" notice.

## Where the data comes from

| Data | Source |
|---|---|
| Daily readings and day titles (English) | Monthly PDFs linked from https://westernprelacy.org/daily-bible-readings/ (compiled by AREC, Western Prelacy) |
| Cross-check (optional) | The church calendar PDF (Armenian, Catholicosate of Cilicia), saved as `data/Church-Calendar-YEAR.pdf` and committed with the data. It is not part of the published site, but anyone who can see the repository can see it |
| Old Testament links | bible.com version 1987 (WARMB) |
| New Testament links | bible.com version 2325 (WANTACOC) |
| Deuterocanonical links | bible.com version 2860 (New Ejmiatsin) |
| English links | bible.com version 114 (NKJV) |
| Classical Armenian links | bible.com version 2909 (ԳՐԲ1895) |

The Prelacy also publishes Armenian editions (`...-YEAR-Armenian.pdf`). The site does not use them.

## Files

| Path | Purpose |
|---|---|
| `scripts/scrape_armenian_readings.js` | Downloads and parses the 12 PDFs |
| `scripts/validate_armenian_refs.js` | Missing days, unknown books, backwards ranges, verses past the end of a chapter |
| `scripts/compare_church_calendar.js` | Compares with the church PDF |
| `scripts/verse_counts.js` | Chapter lengths, without contacting bible.com |
| `scripts/bible_data.js` | Book codes, Bible versions, typo corrections |
| `scripts/build_site.js` | Generates the page (HTML, CSS and script) |
| `data/versification/` | English and Vulgate verse counts, from the [Copenhagen Alliance versification specification](https://github.com/Copenhagen-Alliance/versification-specification) (data licensed CC BY-SA 4.0) |
| `data/chapter_last_verse.json` | Chapters where a linked Bible is known to differ; overrides the English counts |
| `test/site.test.js` | Automated tests |
| `CALENDAR-ERRATA.md` | Errors found in the source calendars |

`scripts/generate_nt_plan.js` is a separate New Testament plan that the site does not use.

## Rules

- **One part per chapter.** A passage that crosses chapters is shown as Part 1, Part 2 and so on, one for each chapter.
- **Follow precedent.** Before deciding how to handle anything unusual, check how the previous year handled it (these rules, `REFERENCE_FIXES`, [CALENDAR-ERRATA.md](CALENDAR-ERRATA.md), git history, the live site) and do the same. Record any new decision here.
- **Ranges over 10 chapters are selections.** The church draws readings from them; nobody reads them straight through. Show them as one reading, for example "Genesis 4:1&ndash;50:26 (selections)", with the buttons on the same row opening the first chapter. This is how 2026 showed it.
- **The readings come first on a phone.** The daily card is at the top, with the arrows at its bottom and the page title below it.
- **Three buttons:** Գրաբար (bible.com version 2909), Armenian, English. Deuterocanonical readings get the Armenian button only.
- **No scripted requests to bible.com.** It treats them as an attack and blocks the computer. Do not add scripts, loops or AI agent page fetches that open bible.com, even slowly. Check verse numbers offline (step 2) and check links by clicking them yourself (step 6).
- **Do not silently change a reading.** Record it in [CALENDAR-ERRATA.md](CALENDAR-ERRATA.md) first.

## Annual update (every December)

To have Copilot do it, say: **"Process the 2027 calendar following the README. Stop before publishing."**

Replace `2027` with the new year. Run the commands from the project folder.

### 0. Prepare
Needs Node.js 18 or later. Work on a branch: only `main` is published.
```powershell
npm install
git switch -c calendar-2027
```
Confirm that the 12 PDFs for the new year are listed on the source page. For 2027 they appeared on December 22, 2026.

### 1. Fetch and parse
```powershell
npm run gen:armenian -- 2027
```
Every month should report all of its days parsed. Downloads are cached in `raw_pdfs/`; delete a file there to fetch a corrected copy.

### 2. Check for typos
```powershell
npm run check:data -- 2027
```
Fix every `ERROR` and review every `WARNING`. A "numbering difference" is normally left alone; a "possible typo" goes in [CALENDAR-ERRATA.md](CALENDAR-ERRATA.md). Once confirmed, add the correction to `REFERENCE_FIXES` in [scripts/bible_data.js](scripts/bible_data.js), not to the JSON, so that it survives a re-run.

### 3. Cross-check with the church calendar (optional)
Save the church PDF as `data/Church-Calendar-2027.pdf`.
```powershell
npm run check:church -- 2027
```
Review the "Conflicts" section. The second section is expected: on major feasts the church PDF lists only the Divine Liturgy readings, while the Prelacy also lists those of other services.

### 4. Update the errata
Add the new year's findings from steps 2 and 3 to [CALENDAR-ERRATA.md](CALENDAR-ERRATA.md), and send it to the compilers.

### 5. Build and test
```powershell
npm run gen:site
npm test
```

### 6. Preview privately
Open the page on your computer:
```powershell
Start-Process site\index.html
```
In the address bar, add `?date=2027-01-01` to see the page as it will look that day. Check:
- December 31 to January 1 with both arrows.
- The list and search show only the chosen year.
- A few feast days, Holy Week, and a two-part reading.
- Armenian and English buttons open the right passage. Click a handful yourself, including one Old Testament, one New Testament and one marked with a dagger. If a chapter's length differs from what the page shows, add it to `data/chapter_last_verse.json` and rebuild.

To preview on a phone on the same Wi-Fi (needs Python):
```powershell
python -m http.server 8000 --directory site
```
Open `http://YOUR-PC-IP:8000/?date=2027-01-01` (`ipconfig` shows the IP). Press Ctrl+C when done. Anyone on that network can reach it while it runs.

### 7. Publish
```powershell
git add .gitignore README.md CALENDAR-ERRATA.md package.json data scripts site test
git status
git commit -m "Add 2027 readings"
git switch main
git merge calendar-2027
git push origin main
```
Watch the **Actions** tab on GitHub, then reload the live site.

### Undo a publish
```powershell
git revert HEAD
git push origin main
```
This assumes the publish was the single latest commit.

## If something breaks

- **"No ... PDF linked"**: not published yet, or the Prelacy changed the file names.
- **Days missing or merged**: the PDF layout changed. Inspect with `node scripts/inspect_pdf.js raw_pdfs/01-January-2027.pdf`.
- **"Unknown chapter lengths"** during the build: the reading names a chapter that does not exist. Treat it as a typo (step 2).
