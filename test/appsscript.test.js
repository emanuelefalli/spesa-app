// Run with: node --test
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "AppsScript.gs"), "utf8");

function fakeSheet(rows, spreadsheet) {
  return {
    rows: rows,
    getParent: () => spreadsheet,
    getLastRow: () => rows.length,
    appendRow: (line) => rows.push(line),
    getRange: (row, column, rowCount, columnCount) => typeof row === "string" ? {
      getValues: () => rows.slice(5, 25)
    } : ({
      getValues: () => Array.from({ length: rowCount }, (_, r) =>
        Array.from({ length: columnCount }, (_, c) => rows[row - 1 + r]?.[column - 1 + c] ?? "")),
      setValues: (values) => {
        values.forEach((line, r) => { rows[row - 1 + r] = ["", ...line]; });
      }
    })
  };
}

function loadScript(sheetRows) {
  const spreadsheet = { getSheetByName: (name) => sheets[name] || null };
  const sheets = Object.fromEntries(
    Object.entries(sheetRows).map(([name, rows]) => [name, fakeSheet(rows, spreadsheet)]));

  const context = vm.createContext({
    Date: Date,
    SpreadsheetApp: { openById: () => spreadsheet },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => "k" }) },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text) => ({ setMimeType: () => text })
    },
    Utilities: {
      formatDate: (date, zone, pattern) =>
        date.toLocaleDateString("sv-SE", { timeZone: zone }).slice(0, pattern.length)
    }
  });
  vm.runInContext(SOURCE, context);

  const post = (payload) =>
    JSON.parse(context.doPost({ postData: { contents: JSON.stringify({ key: "k", ...payload }) } }));
  return { post, sheets };
}

function sampleSheets() {
  return {
    "Spese": [
      ["", "Data acquisto", "Oggetto", "Costo", "Categoria"],
      ["", "", "", "", "", "DICEMBRE"],
      ["", new Date("2026-11-30T12:00:00Z"), "Pane", 2, "Spesa"],
      ["", new Date("2026-12-01T12:00:00Z"), "Latte", 1.5, "spesa"]
    ],
    "Spese Mensili": [
      ["Mese", "Bollette", "Spesa", "", "", "", "", "", "", "", "", "", "", "", "", "Spesa"],
      ["Budget mensile", 50, 200]
    ]
  };
}

test("shortcut expense: emoji stripped, comma amount halved, dated today", () => {
  const { post, sheets } = loadScript(sampleSheets());
  const result = post({ amount: "25,01", category: "🛒 Spesa", name: "Rewe", split: "Con Giulia" });
  assert.equal(result.message, "✓ 12,51 € in Spesa");
  const [, date, name, amount, category] = sheets["Spese"].rows.at(-1);
  assert.equal(date.toDateString(), new Date().toDateString());
  assert.deepEqual([name, amount, category], ["Rewe", 12.51, "Spesa"]);
});

test("web app expense is written as sent", () => {
  const { post, sheets } = loadScript(sampleSheets());
  post({ date: "2026-12-30", amount: 10, category: "Cibo e bevande", name: "Pizza" });
  const [, date, , amount, category] = sheets["Spese"].rows.at(-1);
  assert.deepEqual([date.getDate(), amount, category], [30, 10, "Cibo e bevande"]);
});

test("bad input writes nothing and explains why", () => {
  const { post, sheets } = loadScript(sampleSheets());
  assert.equal(post({ amount: "", category: "Spesa" }).message, "Importo non valido");
  assert.equal(post({ amount: 5 }).message, "Dati mancanti");
  assert.equal(post({ key: "wrong", amount: 5, category: "Spesa" }).message, "Non autorizzato");
  assert.equal(post({ key: "wrong", action: "overview", month: "2026-12" }).error, "Non autorizzato");
  assert.equal(sheets["Spese"].rows.length, 4);
});

test("overview returns only the month asked for, with budgets", () => {
  const { post } = loadScript(sampleSheets());
  const result = post({ action: "overview", month: "2026-12" });
  assert.deepEqual(result.expenses, [{ date: "2026-12-01", name: "Latte", amount: 1.5, category: "spesa" }]);
  assert.equal(result.budgets["Bollette"], 50);
  assert.equal(result.budgets["Spesa"], 200);
  assert.equal(post({ action: "overview", month: "2031-01" }).success, false);
});

test("habits: several at once, dated today, never twice in a day, only from the list", () => {
  const list = [[], [], [], [], ["Abitudine"], ["Corsa"], ["Tedesco"], [""]];
  const { post, sheets } = loadScript({
    "Registro": [["Data", "Abitudine"], [new Date("2026-01-01T12:00:00Z"), "Corsa"]],
    "Riepilogo mensile": list
  });
  const log = sheets["Registro"].rows;

  assert.equal(post({ action: "habit", habits: "Corsa\nTedesco" }).message, "✓ Corsa, Tedesco");
  assert.equal(log.length, 4);
  assert.equal(log[2][0].toDateString(), new Date().toDateString());

  assert.equal(post({ action: "habit", habits: "Corsa" }).message, "Già segnato oggi");
  assert.equal(post({ action: "habit", habits: "Corsa\nYoga" }).message, "Abitudine non presente nel foglio: Yoga");
  assert.equal(post({ action: "habit" }).message, "Nessuna abitudine scelta");
  assert.equal(post({ key: "wrong", action: "habit", habits: "Corsa" }).message, "Non autorizzato");
  assert.equal(log.length, 4);
});
