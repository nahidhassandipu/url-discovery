import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";

const USER_DATA_DIR = path.resolve(process.cwd(), ".pw-catseye");
if (!fs.existsSync(USER_DATA_DIR)) fs.mkdirSync(USER_DATA_DIR, { recursive: true });

(async () => {
  const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless: false,
    viewport: { width: 1366, height: 840 },
  });
  const page = context.pages()[0] || (await context.newPage());

  const url = "https://catseye.com.bd";
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(3000);

  const diag = await page.evaluate(() => {
    const title = document.title;
    const hasTurnstile = !!document.querySelector(".cf-turnstile, iframe[src*='challenges.cloudflare.com']");
    const hasChallengeForm = !!document.querySelector("#challenge-form, #cf-wrapper, #cf-spinner, #challenge-running");
    const bodyText = (document.body?.innerText || "").slice(0, 500);

    // What response are we actually on?
    const isCaptchaLike = /verify|human|moment|attention|required/i.test(title + " " + bodyText);

    return {
      title,
      url: location.href,
      hasTurnstile,
      hasChallengeForm,
      isCaptchaLike,
      bodyTextPreview: bodyText,
    };
  });

  const cookies = await context.cookies();
  const cfCookies = cookies
    .filter(c => c.domain.includes("catseye.com.bd") && /(cf|__cf|cfl|turnstile)/i.test(c.name))
    .map(c => ({ name: c.name, valuePreview: (c.value || "").slice(0, 12), domain: c.domain, path: c.path }));

  console.log("DIAG:", diag);
  console.log("CF_COOKIES:", cfCookies);

  // keep open so you can try solving once manually
  console.log("Try solving manually now. Wait 15s...");
  await page.waitForTimeout(15000);

  const diag2 = await page.evaluate(() => ({
    title: document.title,
    url: location.href,
    hasTurnstile: !!document.querySelector(".cf-turnstile, iframe[src*='challenges.cloudflare.com']"),
    hasChallengeForm: !!document.querySelector("#challenge-form, #cf-wrapper, #cf-spinner, #challenge-running"),
  }));

  const cookies2 = await context.cookies();
  const cfCookies2 = cookies2
    .filter(c => c.domain.includes("catseye.com.bd") && /(cf|__cf|cfl|turnstile)/i.test(c.name))
    .map(c => ({ name: c.name, valuePreview: (c.value || "").slice(0, 12), domain: c.domain, path: c.path }));

  console.log("AFTER_SOLVE_DIAG:", diag2);
  console.log("AFTER_SOLVE_CF_COOKIES:", cfCookies2);

  await context.close();
})();
