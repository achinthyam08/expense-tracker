'use strict';

// ===== Constants =====
const STORAGE_KEY = 'transactions';
const THEME_KEY = 'theme';
const CATEGORIES = {
  income: ['Salary', 'Allowance', 'Freelance', 'Gift', 'Other'],
  expense: ['Food', 'Travel', 'Rent', 'Education', 'Shopping', 'Bills', 'Other'],
};

// ===== DOM elements =====
const $ = (selector) => document.querySelector(selector);
const form = $('#transaction-form');
const filterSelect = $('#filter');
const list = $('#transaction-list');

// ===== Storage =====
// localStorage can be blocked or hold bad data, so both actions use try/catch
const loadTransactions = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
};

const saveItem = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn('Could not save:', error);
  }
};

// ===== State =====
let transactions = loadTransactions();
let editingId = null; // id of the transaction being edited, or null

// ===== Helpers =====
const formatMoney = (value, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(value);

const today = () => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`; // local date, not UTC
};

const sumByType = (type) =>
  transactions
    .filter((item) => item.type === type)
    .reduce((total, item) => total + item.amount, 0);

// Rounding avoids results like 0.30000000000000004
const getBalance = () => Math.round((sumByType('income') - sumByType('expense')) * 100) / 100;

// Creating elements with textContent keeps user input from running as HTML
const createElement = (tag, className = '', text = '') => {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
};

// ===== Rendering =====
const renderSummary = () => {
  const balance = getBalance();
  $('#total-income').textContent = formatMoney(sumByType('income'));
  $('#total-expense').textContent = formatMoney(sumByType('expense'));
  $('#balance').textContent = formatMoney(balance);
  $('#balance').classList.toggle('negative', balance < 0);
  $('#converted').textContent = ''; // the old conversion is now out of date
};

const createButton = (action, label, description) => {
  const button = createElement('button', 'btn', label);
  button.type = 'button';
  button.dataset.action = action;
  button.setAttribute('aria-label', `${label} ${description}`);
  return button;
};

const createListItem = ({ id, description, amount, type, category, date }) => {
  const item = createElement('li', `transaction ${type}`);
  item.dataset.id = id;

  const info = createElement('div', 'transaction-info');
  info.append(
    createElement('strong', '', description),
    createElement('small', '', `${category} · ${date}`),
  );

  const sign = type === 'income' ? '+' : '−';
  item.append(
    info,
    createElement('span', 'transaction-amount', `${sign} ${formatMoney(amount)}`),
    createButton('edit', 'Edit', description),
    createButton('delete', 'Delete', description),
  );
  return item;
};

const renderList = () => {
  const filter = filterSelect.value;
  const visible = transactions
    .filter((item) => filter === 'all' || item.type === filter)
    .sort((a, b) => b.date.localeCompare(a.date)); // newest first

  list.replaceChildren(...visible.map(createListItem));

  $('#empty-state').hidden = visible.length > 0;
  $('#empty-state').textContent = transactions.length === 0
    ? 'No transactions yet. Add your first one to get started!'
    : 'No transactions match this filter.';
};

const renderChart = () => {
  // Build an object like { Food: 500, Travel: 200 }
  const totals = transactions
    .filter((item) => item.type === 'expense')
    .reduce((result, { category, amount }) => ({
      ...result,
      [category]: (result[category] || 0) + amount,
    }), {});

  const spent = sumByType('expense');
  const rows = Object.entries(totals)
    .sort(([, a], [, b]) => b - a)
    .map(([category, amount]) => {
      const percent = Math.round((amount / spent) * 100);
      const row = createElement('li');
      const label = createElement('div', 'chart-label');
      label.append(
        createElement('span', '', category),
        createElement('span', '', `${formatMoney(amount)} (${percent}%)`),
      );
      const bar = createElement('div', 'bar');
      const fill = createElement('span');
      fill.style.width = `${percent}%`;
      bar.append(fill);
      row.append(label, bar);
      return row;
    });

  $('#chart').replaceChildren(...rows);
  $('#chart-empty').hidden = rows.length > 0;
};

const render = () => {
  renderSummary();
  renderList();
  renderChart();
};

const saveAndRender = () => {
  saveItem(STORAGE_KEY, JSON.stringify(transactions));
  render();
};

// ===== Form =====
const fillCategories = (type) => {
  const names = CATEGORIES[type] || [];
  const placeholder = type ? 'Select category' : 'Select a type first';
  form.category.replaceChildren(
    new Option(placeholder, ''),
    ...names.map((name) => new Option(name, name)),
  );
};

const readForm = () => ({
  description: form.description.value.trim(),
  amount: Number(form.amount.value),
  type: form.type.value,
  category: form.category.value,
  date: form.date.value,
});

// Returns an object of error messages; an empty object means the form is valid
const validate = ({ description, amount, type, category, date }) => {
  const errors = {};
  if (!description) errors.description = 'Please enter a description.';
  if (!form.amount.value) errors.amount = 'Please enter an amount.';
  else if (!Number.isFinite(amount) || amount < 0.01) errors.amount = 'Amount must be a positive number.';
  if (!type) errors.type = 'Please choose Income or Expense.';
  if (!category) errors.category = 'Please choose a category.';
  if (!date) errors.date = 'Please pick a date.';
  return errors;
};

const showErrors = (errors) => {
  ['description', 'amount', 'type', 'category', 'date'].forEach((name) => {
    $(`#${name}-error`).textContent = errors[name] || '';
    form.elements[name].setAttribute('aria-invalid', Boolean(errors[name]));
  });
};

const resetForm = () => {
  editingId = null;
  form.reset();
  form.date.value = today();
  fillCategories('');
  showErrors({});
  $('#form-heading').textContent = 'Add transaction';
  $('#submit-btn').textContent = 'Add transaction';
  $('#cancel-btn').hidden = true;
};

const startEdit = (id) => {
  const transaction = transactions.find((item) => item.id === id);
  if (!transaction) return;

  resetForm();
  editingId = id;
  const { description, amount, type, category, date } = transaction;
  fillCategories(type); // options must exist before we select one
  Object.entries({ description, amount, type, category, date })
    .forEach(([name, value]) => { form.elements[name].value = value; });

  $('#form-heading').textContent = 'Edit transaction';
  $('#submit-btn').textContent = 'Save changes';
  $('#cancel-btn').hidden = false;
  form.description.focus();
};

const deleteTransaction = (id) => {
  transactions = transactions.filter((item) => item.id !== id);
  if (id === editingId) resetForm();
  saveAndRender();
};

const handleSubmit = (event) => {
  event.preventDefault(); // stop the page from reloading
  const data = readForm();
  const errors = validate(data);
  showErrors(errors);

  const [firstInvalid] = Object.keys(errors);
  if (firstInvalid) {
    form.elements[firstInvalid].focus();
    return;
  }

  transactions = editingId
    ? transactions.map((item) => (item.id === editingId ? { ...data, id: editingId } : item))
    : [...transactions, { ...data, id: `${Date.now()}-${Math.random()}` }];

  resetForm();
  saveAndRender();
};

// ===== Export CSV =====
const toCsvCell = (value) => {
  let text = String(value);
  // Stops spreadsheet apps from treating user text as a formula
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
};

const exportCsv = () => {
  if (transactions.length === 0) {
    alert('There are no transactions to export.');
    return;
  }
  const header = ['Date', 'Description', 'Type', 'Category', 'Amount'];
  const rows = transactions.map(({ date, description, type, category, amount }) =>
    [date, description, type, category, amount]);
  const csv = [header, ...rows].map((row) => row.map(toCsvCell).join(',')).join('\n');

  const link = createElement('a');
  link.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv' }));
  link.download = 'transactions.csv';
  link.click();
  URL.revokeObjectURL(link.href);
};

// ===== Currency conversion =====
const convertBalance = async () => {
  const currency = $('#currency').value;
  const output = $('#converted');
  output.textContent = 'Fetching rate…';

  try {
    const response = await fetch('https://open.er-api.com/v6/latest/INR');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { rates } = await response.json();
    if (!rates?.[currency]) throw new Error('Rate missing');
    output.textContent = `Your balance is about ${formatMoney(getBalance() * rates[currency], currency)}`;
  } catch (error) {
    console.error(error);
    output.textContent = 'Could not get the exchange rate. Check your connection and try again.';
  }
};

// ===== Theme =====
const applyTheme = (theme) => {
  document.documentElement.dataset.theme = theme;
  $('#theme-toggle').textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
};

const toggleTheme = () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  saveItem(THEME_KEY, next);
};

const loadTheme = () => {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch { /* storage blocked: use the system setting */ }
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));
};

// ===== Events =====
form.addEventListener('submit', handleSubmit);
form.type.addEventListener('change', () => fillCategories(form.type.value));
filterSelect.addEventListener('change', renderList);
$('#cancel-btn').addEventListener('click', resetForm);
$('#export-btn').addEventListener('click', exportCsv);
$('#convert-btn').addEventListener('click', convertBalance);
$('#currency').addEventListener('change', () => { $('#converted').textContent = ''; });
$('#theme-toggle').addEventListener('click', toggleTheme);

// Event delegation: one listener handles every Edit and Delete button
list.addEventListener('click', ({ target }) => {
  const button = target.closest('button[data-action]');
  if (!button) return;
  const { id } = button.closest('li').dataset;
  if (button.dataset.action === 'delete') deleteTransaction(id);
  else startEdit(id);
});

// ===== Start =====
loadTheme();
resetForm();
render();
