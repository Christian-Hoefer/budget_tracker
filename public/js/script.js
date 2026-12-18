let tipBox = document.querySelector("#moneyTip");
let rateBox = document.querySelector("#currencyRate");
let expenseForm = document.querySelector("#expenseForm");
let budgetForm = document.querySelector("#budgetForm");

async function getMoneyTip() {
  if (!tipBox) {
    return;
  }
  let response = await fetch("https://api.adviceslip.com/advice");
  let data = await response.json();
  tipBox.textContent = data.slip.advice;
}

async function getCurrencyRate() {
  if (!rateBox) {
    return;
  }
  let response = await fetch("https://open.er-api.com/v6/latest/USD");
  let data = await response.json();
  let euro = data.rates.EUR;
  let peso = data.rates.MXN;
  rateBox.textContent = "1 USD = " + euro + " EUR, " + peso + " MXN";
}

getMoneyTip();
getCurrencyRate();

if (expenseForm) {
  let categorySelect = document.querySelector("#category");
  let savedCategory = localStorage.getItem("lastCategory");
  if (savedCategory && categorySelect.value === "") {
    categorySelect.value = savedCategory;
  }
  categorySelect.addEventListener("change", function() {
    localStorage.setItem("lastCategory", categorySelect.value);
  });

  expenseForm.addEventListener("submit", function(event) {
    let amount = document.querySelector("#amount").value;
    let category = document.querySelector("#category").value;
    let date = document.querySelector("#expenseDate").value;
    let payment = document.querySelector("input[name='payment_method']:checked");
    let description = document.querySelector("#description").value;
    let errorBox = document.querySelector("#formError");
    errorBox.textContent = "";

    if (amount === "" || Number(amount) <= 0) {
      errorBox.textContent = "Amount must be more than 0.";
      event.preventDefault();
      return;
    }
    if (category === "") {
      errorBox.textContent = "Please pick a category.";
      event.preventDefault();
      return;
    }
    if (date === "") {
      errorBox.textContent = "Please pick a date.";
      event.preventDefault();
      return;
    }
    if (!payment) {
      errorBox.textContent = "Please pick a payment method.";
      event.preventDefault();
      return;
    }
    if (description.trim() === "") {
      errorBox.textContent = "Description cannot be empty.";
      event.preventDefault();
      return;
    }
    localStorage.setItem("lastCategory", category);
  });
}

if (budgetForm) {
  let monthInput = document.querySelector("#budgetMonth");
  let savedMonth = localStorage.getItem("lastMonth");
  if (savedMonth) {
    monthInput.value = savedMonth;
  }
  budgetForm.addEventListener("submit", function(event) {
    let amount = document.querySelector("#budgetAmount").value;
    let errorBox = document.querySelector("#formError");
    errorBox.textContent = "";
    if (monthInput.value === "") {
      errorBox.textContent = "Please pick a month.";
      event.preventDefault();
      return;
    }
    if (amount === "" || Number(amount) <= 0) {
      errorBox.textContent = "Budget amount must be more than 0.";
      event.preventDefault();
      return;
    }
    localStorage.setItem("lastMonth", monthInput.value);
  });
}
