import assert from "node:assert/strict";

const BASE = "http://127.0.0.1:3000";

class CookieJar {
  constructor() {
    this.map = new Map();
  }
  ingest(res) {
    const setCookies =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : [];
    for (const raw of setCookies) {
      const pair = raw.split(";")[0];
      const idx = pair.indexOf("=");
      if (idx > 0) {
        this.map.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
      }
    }
  }
  header() {
    return Array.from(this.map.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
  async fetch(path, init = {}) {
    const headers = new Headers(init.headers || {});
    const cookie = this.header();
    if (cookie) headers.set("Cookie", cookie);
    const res = await fetch(`${BASE}${path}`, {
      ...init,
      headers,
      redirect: "manual",
    });
    this.ingest(res);
    return res;
  }
}

async function signIn(jar, email, password) {
  const csrfRes = await jar.fetch("/api/auth/csrf");
  assert.equal(csrfRes.status, 200, "CSRF endpoint failed");
  const { csrfToken } = await csrfRes.json();

  const body = new URLSearchParams({
    csrfToken,
    email,
    password,
    json: "true",
  });
  const loginRes = await jar.fetch("/api/auth/callback/credentials", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  assert.ok(
    loginRes.status === 200 || loginRes.status === 302,
    `Login failed for ${email}: HTTP ${loginRes.status}`
  );
}

async function main() {
  console.log("1. Verifying public storefront & catalog API...");
  const homeRes = await fetch(`${BASE}/`);
  assert.equal(homeRes.status, 200);
  const homeHtml = await homeRes.text();
  assert.ok(homeHtml.includes("Khmer Tech SMM"), "Brand name missing on homepage");
  assert.ok(homeHtml.includes("DEMO MODE"), "Demo Mode banner missing on homepage");

  const catRes = await fetch(`${BASE}/api/services`);
  assert.equal(catRes.status, 200);
  const { services } = await catRes.json();
  assert.ok(services.length >= 10, "Expected seeded demo services");
  assert.equal(
    services.some((s) => s.type === "Subscriptions"),
    false,
    "Unsupported service type leaked into public catalog!"
  );
  assert.equal(
    "providerRate" in services[0],
    false,
    "Wholesale providerRate leaked into public catalog!"
  );

  const refillService = services.find((s) => s.supportsRefill && s.type === "Default");
  assert.ok(refillService, "Could not find a Default refillable service");

  console.log("2. Signing in as Demo Customer...");
  const customerJar = new CookieJar();
  await signIn(customerJar, "customer@khmertech.local", "DemoCustomer123!");

  console.log("3. Testing invalid quantity validation on server...");
  const badQtyRes = await customerJar.fetch("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      checkoutToken: `e2e_bad_${Date.now()}`,
      serviceId: refillService.id,
      targetLink: "https://instagram.com/khmertech",
      quantity: 1, // below min 50
      paymentMethod: "ABA Pay / KHQR",
      paymentReference: "ABA-BAD-QTY",
    }),
  });
  assert.equal(badQtyRes.status, 400, "Server should reject quantity below min");

  console.log("4. Testing checkout + duplicate checkout token protection...");
  const token = `e2e_tok_${Date.now()}`;
  const orderPayload = {
    checkoutToken: token,
    serviceId: refillService.id,
    targetLink: "https://instagram.com/khmertech_demo",
    quantity: 200,
    paymentMethod: "ABA Pay / KHQR",
    paymentReference: "ABA-E2E-88421",
  };

  const createRes1 = await customerJar.fetch("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(orderPayload),
  });
  assert.equal(createRes1.status, 201, "Expected 201 on first checkout");
  const created1 = await createRes1.json();
  assert.equal(created1.deduplicated, false);
  assert.equal(created1.order.paymentStatus, "PENDING_REVIEW");
  assert.equal(created1.order.fulfillmentStatus, "AWAITING_PAYMENT");

  const createRes2 = await customerJar.fetch("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(orderPayload),
  });
  assert.equal(createRes2.status, 200, "Expected 200 on duplicate checkoutToken");
  const created2 = await createRes2.json();
  assert.equal(created2.deduplicated, true);
  assert.equal(created2.order.id, created1.order.id);

  console.log("5. Testing cross-account ownership & admin route protection...");
  const otherEmail = `other_${Date.now()}@khmertech.local`;
  const otherJar = new CookieJar();
  const regRes = await otherJar.fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Other Customer",
      email: otherEmail,
      password: "OtherPassword123!",
    }),
  });
  assert.equal(regRes.status, 201, "Failed to register second customer");
  await signIn(otherJar, otherEmail, "OtherPassword123!");

  const stealGet = await otherJar.fetch(`/api/orders/${created1.order.id}`);
  assert.equal(stealGet.status, 403, "Cross-account GET order must return 403");

  const stealRefresh = await otherJar.fetch(`/api/orders/${created1.order.id}/refresh`, {
    method: "POST",
  });
  assert.equal(stealRefresh.status, 403, "Cross-account POST refresh must return 403");

  const stealAdmin = await otherJar.fetch("/api/admin/orders");
  assert.equal(stealAdmin.status, 403, "Customer accessing admin API must return 403");

  console.log("6. Signing in as Admin, testing API connection & approving payment...");
  const adminJar = new CookieJar();
  await signIn(adminJar, "admin@khmertech.local", "ChangeMeAdmin123!");

  const connRes = await adminJar.fetch("/api/admin/test-connection", { method: "POST" });
  assert.equal(connRes.status, 200, "Test API Connection failed");
  const connData = await connRes.json();
  assert.equal(connData.ok, true);
  assert.equal(connData.mode, "DEMO");
  assert.equal(connData.currency, "USD");

  const approveRes = await adminJar.fetch(`/api/admin/orders/${created1.order.id}/payment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision: "CONFIRM" }),
  });
  assert.equal(approveRes.status, 200, "Admin payment approval failed");
  const approveData = await approveRes.json();
  assert.equal(approveData.ok, true);
  assert.ok(approveData.fulfillment.providerOrderId, "Provider order ID missing");

  console.log("7. Verifying customer status refresh & refill...");
  const ref1 = await customerJar.fetch(`/api/orders/${created1.order.id}/refresh`, {
    method: "POST",
  });
  assert.equal(ref1.status, 200);
  const d1 = await ref1.json();
  assert.equal(d1.order.fulfillmentStatus, "IN_PROGRESS");
  assert.ok(d1.order.progressPercent > 0 && d1.order.progressPercent < 100);

  const ref2 = await customerJar.fetch(`/api/orders/${created1.order.id}/refresh`, {
    method: "POST",
  });
  assert.equal(ref2.status, 200);
  const d2 = await ref2.json();
  assert.equal(d2.order.fulfillmentStatus, "COMPLETED");
  assert.equal(d2.order.progressPercent, 100);
  assert.equal(d2.order.canRefill, true);

  const refillRes = await customerJar.fetch(`/api/orders/${created1.order.id}/refill`, {
    method: "POST",
  });
  assert.equal(refillRes.status, 200);
  const refillData = await refillRes.json();
  assert.equal(refillData.order.refillStatus, "Pending");

  console.log("8. Verifying Khmer language switch...");
  const langJar = new CookieJar();
  const locRes = await langJar.fetch("/api/locale", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ locale: "km" }),
  });
  assert.equal(locRes.status, 200);
  const kmHome = await langJar.fetch("/");
  const kmHtml = await kmHome.text();
  assert.ok(kmHtml.includes("សេវាកម្ម SMM"), "Khmer UI text missing after switching locale");

  console.log("\nALL E2E CHECKS PASSED!");
}

main().catch((err) => {
  console.error("E2E verification failed:", err);
  process.exit(1);
});
