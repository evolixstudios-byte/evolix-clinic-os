import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

test("only the platform host can activate the first owner and each code works once", async ({ page, request }) => {
  const platform = "http://admin.localhost:3041";
  const workspace = "http://app.localhost:3041";
  const loopback = "http://127.0.0.1:3041";
  const platformHost = new URL(platform).host;
  const workspaceHost = new URL(workspace).host;
  const email = process.env.CLINICOS_BOOTSTRAP_EMAIL!;
  const code = process.env.CLINICOS_TEST_ACTIVATION_CODE!;
  const password = process.env.CLINICOS_BOOTSTRAP_PASSWORD!;
  expect(password).toMatch(/^[a-z]{12}$/);
  const data = { action: "owner.activate", data: { email, code, password, confirmation: password } };

  const wrongHost = await request.post(loopback + "/api/clinic", { headers: { host: workspaceHost, origin: workspace }, data });
  expect(wrongHost.status()).toBe(401);
  const wrongOrigin = await request.post(loopback + "/api/clinic", { headers: { host: platformHost, origin: workspace }, data });
  expect(wrongOrigin.status()).toBe(403);
  expect((await request.get(loopback + "/activate", { headers: { host: workspaceHost } })).status()).toBe(404);

  await page.goto(platform + "/activate");
  await expect(page.getByLabel("New password")).toHaveAttribute("minlength", "12");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("One-time code").fill((code[0] === "A" ? "B" : "A") + code.slice(1));
  await page.getByLabel("New password").fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Activate account" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText("This activation code is invalid, expired, or already used.");
  await page.getByLabel("One-time code").fill(code.toLowerCase());
  await page.getByRole("button", { name: "Activate account" }).click();
  await expect(page.getByText("Account activated. Sign in with your new password.", { exact: true })).toBeVisible();

  const replay = await request.post(loopback + "/api/clinic", { headers: { host: platformHost, origin: platform }, data });
  expect(replay.status()).toBe(403);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Clinic directory" })).toBeVisible();

  execFileSync(process.execPath, ["--import", "tsx", "tests-clinicos/seed-fixtures.ts"], { stdio: "inherit" });
});
