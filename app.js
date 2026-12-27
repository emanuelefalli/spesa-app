// ---------- Elements ----------

const keyScreen      = document.getElementById("keyScreen");
const keyInput       = document.getElementById("keyInput");
const keySaveButton  = document.getElementById("keySaveButton");
const keyError       = document.getElementById("keyError");

const entryScreen    = document.getElementById("entryScreen");
const submitButton   = document.getElementById("submitButton");
const navTitle       = document.getElementById("navTitle");

const dateToggle          = document.getElementById("dateToggle");
const dateChevron         = document.getElementById("dateChevron");
const datePickerWrapper   = document.getElementById("datePickerWrapper");
const dateInput           = document.getElementById("dateInput");
const dateLabel           = document.getElementById("dateLabel");

const nameInput      = document.getElementById("nameInput");
const categorySelect = document.getElementById("categorySelect");
const amountInput    = document.getElementById("amountInput");
const noteInput      = document.getElementById("noteInput");
const giuliaCheckbox = document.getElementById("giuliaCheckbox");
const giuliaHint     = document.getElementById("giuliaHint");

const backButton       = document.getElementById("backButton");

const overviewScreen   = document.getElementById("overviewScreen");
const previousMonth    = document.getElementById("previousMonth");
const nextMonth        = document.getElementById("nextMonth");
const monthLabel       = document.getElementById("monthLabel");
const overviewStatus   = document.getElementById("overviewStatus");
const overviewContent  = document.getElementById("overviewContent");
const totalLabel       = document.getElementById("totalLabel");
const totalAmount      = document.getElementById("totalAmount");
const totalPills       = document.getElementById("totalPills");
const spentPill        = document.getElementById("spentPill");
const earnedPill       = document.getElementById("earnedPill");
const filterChip       = document.getElementById("filterChip");
const budgetCards      = document.getElementById("budgetCards");
const expenseList      = document.getElementById("expenseList");
const newExpenseButton = document.getElementById("newExpenseButton");

const overlay        = document.getElementById("overlay");
const alertTitle     = document.getElementById("alertTitle");
const alertMessage   = document.getElementById("alertMessage");
const alertButton    = document.getElementById("alertButton");

// ---------- State ----------

let submitting = false;
let screenAfterKey = null;

let overviewMonth = todayDateString().slice(0, 7);
let overviewRequestId = 0;
let overview = { expenses: [], budgets: {} };
let selectedCategoryName = null;

// ---------- Screens ----------

function showScreen(screen) {
  [keyScreen, entryScreen, overviewScreen].forEach((candidate) => {
    candidate.classList.toggle("hidden", candidate !== screen);
  });
}

function openOverview() {
  showScreen(overviewScreen);
  loadOverview();
}

// ---------- Secret key ----------

function loadSecretKey() {
  try {
    return localStorage.getItem(CONFIG.secretKeyStorageName);
  } catch (err) {
    return null;
  }
}

function saveSecretKey(secretKey) {
  try {
    localStorage.setItem(CONFIG.secretKeyStorageName, secretKey);
    return true;
  } catch (err) {
    return false;
  }
}

function clearSecretKey() {
  try {
    localStorage.removeItem(CONFIG.secretKeyStorageName);
  } catch (err) {
    // Storage unavailable: nothing to clear.
  }
}

function showKeyScreen(nextScreen, errorMessage) {
  screenAfterKey = nextScreen;
  keyInput.value = "";
  keySaveButton.disabled = true;
  keyError.textContent = errorMessage || "";
  keyError.classList.toggle("hidden", !errorMessage);
  showScreen(keyScreen);
  keyInput.focus();
}

// ---------- Setup ----------

function populateCategories() {
  categorySelect.innerHTML = "";
  CATEGORIES.forEach((cat) => {
    const option = document.createElement("option");
    option.value = cat.name;
    option.textContent = `${cat.emoji} ${cat.name}`;
    if (cat.name === "Cibo e bevande") option.selected = true;
    categorySelect.appendChild(option);
  });
}

function todayDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const MONTHS_IT = ["gennaio","febbraio","marzo","aprile","maggio","giugno",
                   "luglio","agosto","settembre","ottobre","novembre","dicembre"];

function formatDateLabel(dateStr) {
  const [year, month, day] = dateStr.split("-").map(Number);
  return `${day} ${MONTHS_IT[month - 1]} ${year}`;
}

function updateDateLabel() {
  dateLabel.textContent = formatDateLabel(dateInput.value);
}

function updateNavTitle() {
  navTitle.textContent = nameInput.value.trim() === "" ? "Nuova spesa" : nameInput.value.trim();
}

function showAlert(title, message) {
  alertTitle.textContent = title;
  alertMessage.textContent = message;
  overlay.classList.add("visible");
}

function hideAlert() {
  overlay.classList.remove("visible");
}

function parseAmount(raw) {
  const cleaned = raw.replace(",", ".").trim();
  const value = parseFloat(cleaned);
  return isNaN(value) ? null : value;
}

function halveToCents(amount) {
  const amountInCents = Math.round(amount * 100);
  return Math.round(amountInCents / 2) / 100;
}

function sheetAmount(amount) {
  return giuliaCheckbox.checked ? halveToCents(amount) : amount;
}

function formatEuro(amount) {
  return amount.toLocaleString("it-IT", { style: "currency", currency: "EUR", useGrouping: "always" });
}

function updateGiuliaHint() {
  const amount = parseAmount(amountInput.value);

  if (!giuliaCheckbox.checked || amount === null) {
    giuliaHint.textContent = "Se selezionato, sul foglio va metà dell'importo.";
    return;
  }

  giuliaHint.textContent = `Sul foglio: ${formatEuro(halveToCents(amount))}`;
}

function updateSubmitState() {
  const amount = parseAmount(amountInput.value);
  submitButton.disabled = amount === null || submitting;
}

function resetForm() {
  nameInput.value = "";
  amountInput.value = "";
  noteInput.value = "";
  giuliaCheckbox.checked = false;
  dateInput.value = todayDateString();
  updateDateLabel();
  updateNavTitle();
  updateGiuliaHint();
  updateSubmitState();
}

// ---------- Overview ----------

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

// The sheet has hand-typed variants such as "Salute e Benessere"; its own formulas ignore case too.
function findCategory(name) {
  const match = CATEGORIES.find((cat) => cat.name.toLowerCase() === name.trim().toLowerCase());
  return match || { name: name, emoji: "❔", color: "#5d5d63" };
}

function isIncome(expense) {
  return findCategory(expense.category).name === "Entrate";
}

function sumAmounts(expenses) {
  return expenses.reduce((total, expense) => total + expense.amount, 0);
}

function balanceOf(expenses) {
  const income = expenses.filter(isIncome);
  const outgoing = expenses.filter((expense) => !isIncome(expense));
  return sumAmounts(income) - sumAmounts(outgoing);
}

function expensesOfCategory(categoryName) {
  return overview.expenses.filter((expense) => findCategory(expense.category).name === categoryName);
}

function shiftMonth(month, offset) {
  const [year, monthNumber] = month.split("-").map(Number);
  const shifted = new Date(year, monthNumber - 1 + offset, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, "0")}`;
}

function selectCategory(categoryName) {
  selectedCategoryName = categoryName;
  renderOverview();
  window.scrollTo(0, 0);
}

function changeMonth(offset) {
  overviewMonth = shiftMonth(overviewMonth, offset);
  selectedCategoryName = null;
  loadOverview();
}

async function loadOverview() {
  overviewRequestId += 1;
  const requestId = overviewRequestId;

  const [year, monthNumber] = overviewMonth.split("-").map(Number);
  monthLabel.textContent = `${MONTHS_IT[monthNumber - 1]} ${year}`;
  overviewStatus.textContent = "Caricamento…";
  overviewStatus.classList.remove("hidden");
  overviewContent.classList.add("hidden");

  try {
    const result = await SheetsClient.fetchOverview({
      secretKey: loadSecretKey(),
      month: overviewMonth
    });

    // A newer request is on its way: its answer is the one to show.
    if (requestId !== overviewRequestId) return;

    overview = { expenses: result.expenses, budgets: result.budgets };
    overviewStatus.classList.add("hidden");
    overviewContent.classList.remove("hidden");
    renderOverview();
  } catch (err) {
    if (requestId !== overviewRequestId) return;

    if (err instanceof UnauthorizedError) {
      clearSecretKey();
      showKeyScreen(overviewScreen, "Chiave non valida. Inseriscila di nuovo.");
      return;
    }
    overviewStatus.textContent = err.message || "Si è verificato un errore.";
  }
}

function renderOverview() {
  const filtered = selectedCategoryName !== null;
  const expenses = filtered ? expensesOfCategory(selectedCategoryName) : overview.expenses;

  totalLabel.textContent = filtered ? "Totale categoria" : "Totale";
  totalAmount.textContent = formatEuro(balanceOf(expenses));

  totalPills.classList.toggle("hidden", filtered);
  spentPill.textContent = formatEuro(sumAmounts(expenses.filter((expense) => !isIncome(expense))));
  earnedPill.textContent = formatEuro(sumAmounts(expenses.filter(isIncome)));

  filterChip.classList.toggle("hidden", !filtered);
  if (filtered) {
    filterChip.textContent = `${findCategory(selectedCategoryName).emoji} ${selectedCategoryName} ✕`;
  }

  budgetCards.classList.toggle("hidden", filtered);
  renderBudgetCards();
  renderExpenseList(expenses);
}

function renderBudgetCards() {
  const cards = CATEGORIES
    .filter((cat) => cat.name !== "Entrate" && overview.budgets[cat.name] > 0)
    .map((cat) => ({
      category: cat,
      budget: overview.budgets[cat.name],
      spent: sumAmounts(expensesOfCategory(cat.name))
    }))
    .sort((a, b) => b.spent / b.budget - a.spent / a.budget);

  budgetCards.replaceChildren(...cards.map(createBudgetCard));
  budgetCards.scrollLeft = 0;
}

function createBudgetCard({ category, budget, spent }) {
  const left = budget - spent;

  const card = createElement("button", "budget-card", "");
  card.style.background = category.color;

  const bar = createElement("div", "budget-bar", "");
  const fill = createElement("div", "budget-bar-fill", "");
  fill.style.width = `${Math.min(spent / budget, 1) * 100}%`;
  bar.append(fill);

  card.append(
    createElement("div", "budget-name", `${category.emoji} ${category.name}`),
    createElement("div", "budget-left", formatEuro(Math.abs(left))),
    createElement("div", "budget-detail", left < 0 ? "oltre il budget" : "rimasti"),
    createElement("div", "budget-detail", `Spesi ${formatEuro(spent)} su ${formatEuro(budget)}`),
    bar
  );
  card.addEventListener("click", () => selectCategory(category.name));
  return card;
}

function renderExpenseList(expenses) {
  // Rows of the same day keep the sheet order, latest entry first.
  const newestFirst = [...expenses].reverse().sort((a, b) => b.date.localeCompare(a.date));
  const dates = [...new Set(newestFirst.map((expense) => expense.date))];

  if (dates.length === 0) {
    expenseList.replaceChildren(createElement("div", "overview-status", "Nessuna spesa in questo mese."));
    return;
  }

  expenseList.replaceChildren(...dates.map((date) =>
    createDaySection(date, newestFirst.filter((expense) => expense.date === date))
  ));
}

function createDaySection(date, expenses) {
  const section = createElement("div", "section", "");
  const header = createElement("div", "section-header day-header", "");
  const body = createElement("div", "section-body", "");

  header.append(
    createElement("span", "", date === todayDateString() ? "Oggi" : formatDateLabel(date)),
    createElement("span", "", formatEuro(balanceOf(expenses)))
  );
  body.append(...expenses.map(createExpenseRow));
  section.append(header, body);
  return section;
}

function createExpenseRow(expense) {
  const category = findCategory(expense.category);
  const income = isIncome(expense);

  const row = createElement("button", "row expense-row", "");
  const icon = createElement("span", "expense-icon", category.emoji);
  icon.style.background = category.color;

  const text = createElement("span", "expense-text", "");
  text.append(
    createElement("span", "expense-category", category.name),
    createElement("span", "expense-name", expense.name || category.name)
  );

  row.append(
    icon,
    text,
    createElement("span", income ? "expense-amount income" : "expense-amount",
                  formatEuro(income ? expense.amount : -expense.amount))
  );
  row.addEventListener("click", () => selectCategory(category.name));
  return row;
}

// ---------- Event wiring ----------

previousMonth.addEventListener("click", () => changeMonth(-1));
nextMonth.addEventListener("click", () => changeMonth(1));
filterChip.addEventListener("click", () => selectCategory(null));
newExpenseButton.addEventListener("click", () => showScreen(entryScreen));
backButton.addEventListener("click", openOverview);

dateToggle.addEventListener("click", () => {
  const expanded = datePickerWrapper.classList.toggle("expanded");
  dateChevron.classList.toggle("expanded", expanded);
});

dateInput.addEventListener("change", () => {
  updateDateLabel();
  datePickerWrapper.classList.remove("expanded");
  dateChevron.classList.remove("expanded");
});

nameInput.addEventListener("input", updateNavTitle);

amountInput.addEventListener("input", () => {
  amountInput.value = amountInput.value.replace(/[^0-9.,]/g, "");
  updateGiuliaHint();
  updateSubmitState();
});

giuliaCheckbox.addEventListener("change", updateGiuliaHint);

alertButton.addEventListener("click", hideAlert);

keyInput.addEventListener("input", () => {
  keySaveButton.disabled = keyInput.value.trim() === "";
});

keySaveButton.addEventListener("click", () => {
  const secretKey = keyInput.value.trim();
  if (secretKey === "") return;

  if (!saveSecretKey(secretKey)) {
    showKeyScreen(screenAfterKey, "Impossibile salvare la chiave su questo browser.");
    return;
  }

  keyInput.value = "";

  if (screenAfterKey === entryScreen) {
    showScreen(entryScreen);
    return;
  }
  openOverview();
});

submitButton.addEventListener("click", async () => {
  const amount = parseAmount(amountInput.value);
  if (amount === null || submitting) return;

  const secretKey = loadSecretKey();
  if (secretKey === null) {
    showKeyScreen(entryScreen);
    return;
  }

  submitting = true;
  updateSubmitState();
  const originalLabel = submitButton.textContent;
  submitButton.innerHTML = '<div class="spinner"></div>';

  const name = nameInput.value.trim() !== "" ? nameInput.value.trim() : noteInput.value.trim();

  try {
    const result = await SheetsClient.appendExpense({
      secretKey: secretKey,
      date: dateInput.value,
      name: name,
      amount: sheetAmount(amount),
      category: categorySelect.value
    });

    resetForm();
    showAlert("Salvato", result.year
      ? `Spesa aggiunta al foglio ${result.year}.`
      : "Spesa aggiunta al foglio.");
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      clearSecretKey();
      showKeyScreen(entryScreen, "Chiave non valida. Inseriscila di nuovo: la spesa non è stata salvata.");
      return;
    }
    showAlert("Errore", err.message || "Si è verificato un errore.");
  } finally {
    submitting = false;
    submitButton.textContent = originalLabel;
    updateSubmitState();
  }
});

// ---------- Boot ----------

populateCategories();
dateInput.value = todayDateString();
updateDateLabel();

// A Wallet transaction link goes straight to the form.
const openedByWallet = new URLSearchParams(window.location.search).has("amount");

if (loadSecretKey() === null) {
  showKeyScreen(openedByWallet ? entryScreen : overviewScreen);
} else if (openedByWallet) {
  showScreen(entryScreen);
} else {
  openOverview();
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}


function applyWalletTransaction() {
  const params = new URLSearchParams(window.location.search);

  const rawAmount = params.get("amount");
  const merchant = params.get("merchant");

  // Only activate when opened by a Wallet transaction link.
  if (rawAmount === null) return;

  const normalized = rawAmount.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return;

  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount <= 0) return;

  // This app currently stores amounts in EUR.
  const currency = params.get("currency") || "EUR";
  if (currency !== "EUR") {
    showAlert("Valuta non supportata",
              "Controlla e converti l'importo in EUR.");
    return;
  }

  amountInput.value = amount.toFixed(2).replace(".", ",");

  if (merchant) {
    nameInput.value = merchant.slice(0, 150);
  }

  updateNavTitle();
  updateSubmitState();

  // Clear parameters to prevent restoring an old transaction.
  history.replaceState(null, "", window.location.pathname);
}

applyWalletTransaction();

