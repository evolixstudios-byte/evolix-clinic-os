"use strict";

const root = document.querySelector("#subscription-panel");
const message = document.querySelector("#subscription-message");
const checkoutState = document.querySelector("#checkout-state");
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
let signup;
let plan;
let ownerCode;

async function API(path, body) {
  const res = await fetch("/subscribe/api/" + path, body === undefined ? undefined : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || "Unable to continue. Please try again.");
  }
  return res.json();
}
function frame(title, content) {
  root.innerHTML = `<div class="panelhead"><h2>${title}</h2></div><div class="panelbody stack">${content}</div>`;
}
function render() {
  if (signup?.state === "ready") {
    checkoutState.textContent = "Payment confirmed. Your clinic is ready for owner setup.";
    checkoutState.className = "panelbody checkout-state complete";
    frame("Your clinic website is ready", `<p>${escapeHtml(signup.name)} has an active subscription.</p>
      <div class="actions"><a class="btn outline" href="${escapeHtml(signup.siteUrl)}">Open patient website</a>
      ${signup.hasOwner ? `<a class="btn" href="${escapeHtml(signup.siteUrl)}#roles">Staff sign in</a>` :
      ownerCode ? "" : '<button class="btn" type="button" data-action="code">Get owner setup code</button>'}</div>
      ${ownerCode ? `<p>Copy this code, then open owner setup to choose your sign-in details.</p>
      <output class="platform-code">${escapeHtml(ownerCode.code)}</output>
      <a class="btn" href="${escapeHtml(ownerCode.url)}" target="_blank" rel="noopener">Open owner setup</a>` : ""}`);
  } else if (signup?.state === "awaiting-payment") {
    checkoutState.textContent = "Awaiting payment confirmation from Razorpay.";
    checkoutState.className = "panelbody checkout-state waiting";
    frame("Complete your subscription", `<p>Open Razorpay to authorize payment for ${escapeHtml(signup.name)}. Keep this page open and check its status after payment.</p>
      <div class="actions">${signup.checkoutUrl ? `<a class="btn" href="${escapeHtml(signup.checkoutUrl)}" target="_blank" rel="noopener noreferrer">Continue to hosted Razorpay checkout</a>` : ""}
      <button class="btn outline" type="button" data-action="refresh">Check payment status</button></div>`);
  } else if (signup?.state === "expired") {
    checkoutState.textContent = "The checkout session has expired.";
    checkoutState.className = "panelbody checkout-state waiting";
    frame("This checkout has expired", `<p>Check whether Razorpay completed your payment. Platform support can help restore access to your clinic address.</p>
      <button type="button" class="btn outline" data-action="refresh">Check payment status</button>`);
  } else if (plan) {
    checkoutState.textContent = "Enter the clinic details to start checkout.";
    checkoutState.className = "panelbody checkout-state";
    const term = plan.interval === 1
      ? ({ daily: "day", weekly: "week", monthly: "month", quarterly: "quarter", yearly: "year" })[plan.period]
      : plan.interval + " " + ({ daily: "days", weekly: "weeks", monthly: "months", quarterly: "quarters", yearly: "years" })[plan.period];
    frame(escapeHtml(plan.name), `<p><strong>${currency.format(plan.amount / 100)}</strong> every ${escapeHtml(term)} · ${plan.cycles} billing cycles</p>
      <form class="stack" id="subscribe-form">
        <div class="field"><label for="signup-name">Clinic name</label><input id="signup-name" name="name" minlength="2" maxlength="120" required></div>
        <div class="field"><label for="signup-slug">Clinic web address</label><input id="signup-slug" name="slug" minlength="3" maxlength="45" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" placeholder="maple-clinic" required><small>Use lowercase letters, numbers, and hyphens.</small></div>
        <button class="btn" type="submit">Continue to secure checkout</button>
      </form>`);
  } else {
    checkoutState.textContent = "Checkout unavailable";
    frame("Clinic subscriptions", '<p>Online checkout has not been configured on this installation.</p>');
  }
}
async function refresh() {
  ({ signup, plan } = await API("state"));
  render();
}
async function run(button, work) {
  button.disabled = true;
  message.textContent = "";
  try {
    await work();
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}
root.addEventListener("submit", (event) => {
  if (event.target.id !== "subscribe-form") return;
  event.preventDefault();
  run(event.submitter, async () => {
    signup = await API("start", Object.fromEntries(new FormData(event.target)));
    render();
  });
});
root.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  run(button, async () => {
    if (button.dataset.action === "code") {
      ownerCode = await API("owner-code", {});
      render();
    } else {
      await refresh();
      if (signup?.state === "awaiting-payment") message.textContent = "The payment has not been confirmed yet.";
    }
  });
});
refresh().catch((error) => {
  checkoutState.textContent = "Unable to load the checkout status.";
  frame("Clinic subscriptions", '<p>Could not load subscription options.</p><button class="btn outline" type="button" data-action="refresh">Try again</button>');
  message.textContent = error.message;
});

