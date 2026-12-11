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

    const name = params.name;
    const amount = params.amount;
    const category = params.category;

    if (!params.date || amount === undefined || !category) {
      return jsonResponse({ success: false, error: "Dati mancanti" });
    }

    // params.date arrives as "YYYY-MM-DD"; parse it as a local date so the
    // year is preserved and no UTC/timezone shift moves it to the wrong day.
    const [y, m, d] = params.date.split("-").map(Number);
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

    return jsonResponse({ success: true, row: targetRow, year: year });

  } catch (error) {
    return jsonResponse({ success: false, error: error.message });
  }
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

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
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
  Logger.log("SECRET_KEY impostata: " + Boolean(PropertiesService.getScriptProperties().getProperty(SECRET_KEY_PROPERTY)));
}
