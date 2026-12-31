const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { parseReference } = require("../scripts/bible_data");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "site", "index.html"), "utf8");
const inlineScript = /<script>([\s\S]*?)<\/script>/.exec(html)[1];

// Runs the page's own script against a minimal stand-in DOM, pretending today is `date`.
function openPage(date) {
  const element = () => ({
    style: {}, dataset: {}, value: "", textContent: "", innerHTML: "",
    classList: { add() {}, remove() {}, toggle() {} }, addEventListener(type, fn) { this[type] = fn; },
  });
  const items = [...html.matchAll(/<li data-date="([\d-]+)"/g)].map((m) => ({ ...element(), dataset: { date: m[1] } }));
  const byId = {};
  const get = (id) => (byId[id] = byId[id] || element());
  get("plan-list").querySelectorAll = () => items;
  vm.runInNewContext(inlineScript, {
    URLSearchParams,
    location: { search: `?date=${date}` },
    document: {
      getElementById: (id) => get(id === "month-filter" ? "month" : id),
      querySelector: (s) => (s === "input.filter" ? get("search") : null),
      querySelectorAll: () => [],
    },
  });
  return { get, visible: items.filter((li) => li.style.display !== "none").map((li) => li.dataset.date) };
}

test("parses same-chapter and cross-chapter references", () => {
  assert.strictEqual(parseReference("Mark 10:35-45").endVerse, 45);
  assert.strictEqual(parseReference("Isaiah 51:15-52:3").endChapter, 52);
  assert.strictEqual(parseReference("Nothing 1:1"), null);
});

test("title has no year", () => {
  assert.doesNotMatch(/<title>.*<\/title>/.exec(html)[0], /\d{4}/);
  assert.doesNotMatch(/<h1>.*<\/h1>/.exec(html)[0], /\d{4}/);
});

test("the list only shows the current year", () => {
  const years = new Set([...html.matchAll(/<li data-date="(\d{4})/g)].map((m) => m[1]));
  for (const year of years) {
    const page = openPage(`${year}-03-15`);
    assert.strictEqual(page.visible.length, 31);
    assert.ok(page.visible.every((d) => d.startsWith(`${year}-03`)));
  }
});

test("a year without data shows a notice, not another year's readings", () => {
  const page = openPage("2099-01-01");
  assert.match(page.get("today-body").innerHTML, /not been added/);
  assert.deepStrictEqual(page.visible, []);
});

test("the arrow crosses from December 31 to January 1", () => {
  const page = openPage("2026-12-31");
  assert.strictEqual(page.get("next-day").disabled, false);
  page.get("next-day").click();
  assert.strictEqual(page.get("today-date").textContent, "Friday, January 1, 2027");
  assert.doesNotMatch(page.get("today-body").innerHTML, /not been added/);
});

test("a very long range is shown once, marked as selections", () => {
  const card = openPage("2027-07-15").get("today-body").innerHTML;
  assert.match(card, /Genesis 4:1[^<]*50:26 \(selections\)<\/span><span class="pills">/);
  assert.strictEqual(card.match(/\/1987\/GEN\./g).length, 1);
});

test("confirmed source typos are corrected", () => {
  assert.match(openPage("2027-01-31").get("today-body").innerHTML, /2 Timothy 2:15/);
});

test("the Grabar button comes just before the Armenian one", () => {
  const card = openPage("2027-01-01").get("today-body").innerHTML;
  assert.match(card, /\/2909\/HEB\.12\.5-17\.%D4%B3%D5%90%D4%B21895"[^>]*>Գրաբար<\/a><a class="pill arm"/);
});

test("every day of each embedded year is on the page", () => {
  const years = new Set([...html.matchAll(/<li data-date="(\d{4})/g)].map((m) => m[1]));
  for (const year of years) {
    const plan = require(path.join(root, "data", `armenian_${year}_plan.json`));
    for (const d of plan.calendar) {
      const date = `${year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
      assert.ok(html.includes(`data-date="${date}"`), `${date} missing; run npm run gen:site`);
    }
  }
});
