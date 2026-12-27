// Apps Script standalone — incolla questo in un nuovo progetto da script.google.com

// Un file Google Sheets per anno. La spesa va nel file dell'anno della sua data:
// una spesa del 30/12/2026 inserita il 2 gennaio finisce comunque nel 2026.
// Per un nuovo anno: duplica il file, aggiungi qui una riga con il suo ID
// (la parte dell'URL tra /d/ e /edit) e crea un nuovo deployment.
const SPREADSHEET_IDS_BY_YEAR = {
  2026: "1dPJ71TdgfUUCy1_BzMt5XED1zkeC-nj5IMOFZIrJ_Ho", // Expense Tracker '26
  2027: "1zHl9Qq49VoVDajJVx6TvUStBgnAeu_9lGyBB2-SkWJ8"  // Expense Tracker '27
};
const SHEET_NAME = "Spese";
const MONTHLY_SHEET_NAME = "Spese Mensili";
const BUDGET_ROW_LABEL = "Budget mensile";
const TIME_ZONE = "Europe/Rome";

const HABITS_SPREADSHEET_ID = "1tI6WRpr8v1e92Cp7v2AFafj0jJXlZ4haic0nbFZb0Tk"; // Habit Tracker
const HABITS_LOG_SHEET_NAME = "Registro";
const HABITS_REVIEW_SHEET_NAME = "Riepilogo mensile";
const HABITS_LIST_RANGE = "A6:A25";

// La chiave segreta NON sta nel codice: impostala in
// Impostazioni progetto → Proprietà script → SECRET_KEY (vedi README).
const SECRET_KEY_PROPERTY = "SECRET_KEY";

function doPost(e) {
  try {
    const params = JSON.parse(e.postData.contents);

    const secretKey = PropertiesService.getScriptProperties().getProperty(SECRET_KEY_PROPERTY);

    if (!secretKey) {
      return jsonResponse({ success: false, error: "SECRET_KEY non configurata nelle Proprietà script" });
    }

    if (params.key !== secretKey) {
      return jsonResponse({ success: false, error: "Non autorizzato" });
    }

    if (params.action === "overview") {
      return jsonResponse(monthOverview(params.month));
    }

    if (params.action === "habit") {
      return jsonResponse(logHabits(params.habits));
    }

    const name = params.name;
    // Il Comando Rapido manda "🛒 Spesa": sul foglio va solo "Spesa".
    const category = String(params.category || "").replace(/^[^\p{L}]+/u, "");

    if (params.amount === undefined || !category) {
      return jsonResponse({ success: false, error: "Dati mancanti" });
    }

    const paidAmount = Number(String(params.amount).replace(",", "."));

    if (!Number.isFinite(paidAmount) || paidAmount <= 0) {
      return jsonResponse({ success: false, error: "Importo non valido" });
    }

    // Solo il Comando Rapido manda "split": la webapp dimezza già da sola.
    const amount = params.split === "Con Giulia" ? halveToCents(paidAmount) : paidAmount;

    // params.date arrives as "YYYY-MM-DD"; parse it as a local date so the
    // year is preserved and no UTC/timezone shift moves it to the wrong day.
    // The Shortcut sends no date: the expense is dated today.
    const dateString = params.date || Utilities.formatDate(new Date(), TIME_ZONE, "yyyy-MM-dd");
    const [y, m, d] = dateString.split("-").map(Number);
    const date = new Date(y, m - 1, d);

    if (isNaN(date.getTime())) {
      return jsonResponse({ success: false, error: "Data non valida" });
    }

    const year = date.getFullYear();
    const result = sheetForYear(year);

    if (result.error) {
      return jsonResponse({ success: false, error: result.error });
    }

    const sheet = result.sheet;
    const targetRow = sheet.getLastRow() + 1;

    sheet.getRange(targetRow, 2, 1, 4).setValues([[date, name, amount, category]]);

    return jsonResponse({
      success: true,
      row: targetRow,
      year: year,
      message: `✓ ${amount.toFixed(2).replace(".", ",")} € in ${category}`
    });

  } catch (error) {
    return jsonResponse({ success: false, error: error.message });
  }
}

function halveToCents(amount) {
  const amountInCents = Math.round(amount * 100);
  return Math.round(amountInCents / 2) / 100;
}

// month is "YYYY-MM". Returns that month's rows and the monthly budget of each category.
function monthOverview(month) {
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return { success: false, error: "Mese non valido" };
  }

  const result = sheetForYear(Number(month.slice(0, 4)));

  if (result.error) {
    return { success: false, error: result.error };
  }

  const sheet = result.sheet;

  const expenses = sheet.getRange(1, 2, sheet.getLastRow(), 4).getValues()
    .filter(([date]) => date instanceof Date)
    .map(([date, name, amount, category]) => ({
      date: Utilities.formatDate(date, TIME_ZONE, "yyyy-MM-dd"),
      name: String(name),
      amount: Number(amount),
      category: String(category)
    }))
    .filter((expense) => expense.date.startsWith(month));

  return { success: true, expenses: expenses, budgets: monthlyBudgets(sheet.getParent()) };
}

function monthlyBudgets(spreadsheet) {
  const sheet = spreadsheet.getSheetByName(MONTHLY_SHEET_NAME);

  if (!sheet) return {};

  // Columns A-N only: further right the sheet repeats the category names for the chart.
  const rows = sheet.getRange(1, 1, sheet.getLastRow(), 14).getValues();
  const categories = rows[0];
  const budgetRow = rows.find((row) => row[0] === BUDGET_ROW_LABEL);

  if (!budgetRow) return {};

  const budgets = {};
  for (let column = 1; column < categories.length; column++) {
    budgets[categories[column]] = Number(budgetRow[column]);
  }
  return budgets;
}

// habits is one habit per line, as the Shortcut sends a multiple choice.
// Each one is logged for today; a habit already logged today is not repeated.
function logHabits(habits) {
  const requested = String(habits || "").split("\n").map((name) => name.trim()).filter(Boolean);

  if (requested.length === 0) {
    return { success: false, error: "Nessuna abitudine scelta" };
  }

  const spreadsheet = SpreadsheetApp.openById(HABITS_SPREADSHEET_ID);
  const known = spreadsheet.getSheetByName(HABITS_REVIEW_SHEET_NAME)
    .getRange(HABITS_LIST_RANGE).getValues()
    .map(([name]) => String(name).trim())
    .filter(Boolean);

  const unknown = requested.filter((name) => !known.includes(name));

  if (unknown.length > 0) {
    return { success: false, error: `Abitudine non presente nel foglio: ${unknown.join(", ")}` };
  }

  const logSheet = spreadsheet.getSheetByName(HABITS_LOG_SHEET_NAME);
  const today = Utilities.formatDate(new Date(), TIME_ZONE, "yyyy-MM-dd");

  const loggedToday = logSheet.getRange(1, 1, logSheet.getLastRow(), 2).getValues()
    .filter(([date]) => date instanceof Date && Utilities.formatDate(date, TIME_ZONE, "yyyy-MM-dd") === today)
    .map(([, name]) => name);

  const newHabits = [...new Set(requested)].filter((name) => !loggedToday.includes(name));

  if (newHabits.length === 0) {
    return { success: true, message: "Già segnato oggi" };
  }

  const [y, m, d] = today.split("-").map(Number);
  newHabits.forEach((name) => logSheet.appendRow([new Date(y, m - 1, d), name]));

  return { success: true, message: `✓ ${newHabits.join(", ")}` };
}

// Returns { sheet } for the given year, or { error } with a message for the app.
function sheetForYear(year) {
  const spreadsheetId = SPREADSHEET_IDS_BY_YEAR[year];

  if (!spreadsheetId) {
    return { error: `Nessun file configurato per il ${year}. Aggiungilo in SPREADSHEET_IDS_BY_YEAR nello script.` };
  }

  const sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(SHEET_NAME);

  if (!sheet) {
    return { error: `Foglio '${SHEET_NAME}' non trovato nel file del ${year}` };
  }

  return { sheet: sheet };
}

// The Shortcut always shows "message", so errors are repeated there.
function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify({ message: obj.error, ...obj }))
    .setMimeType(ContentService.MimeType.JSON);
}

// Funzione di test - eseguila manualmente da Apps Script per verificare che tutto funzioni
function testAppend() {
  Object.keys(SPREADSHEET_IDS_BY_YEAR).forEach((year) => {
    const result = sheetForYear(Number(year));
    if (result.error) {
      Logger.log(year + ": " + result.error);
    } else {
      Logger.log(year + ": foglio trovato in '" + result.sheet.getParent().getName() +
                 "', ultima riga " + result.sheet.getLastRow());
    }
  });
  Logger.log("Abitudini: foglio trovato in '" + SpreadsheetApp.openById(HABITS_SPREADSHEET_ID).getName() + "'");
  Logger.log("SECRET_KEY impostata: " + Boolean(PropertiesService.getScriptProperties().getProperty(SECRET_KEY_PROPERTY)));
}
