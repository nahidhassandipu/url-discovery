import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const USER_DATA_DIR = path.resolve(process.cwd(), ".pw-catseye-chrome");
if (!fs.existsSync(USER_DATA_DIR)) fs.mkdirSync(USER_DATA_DIR, { recursive: true });

async function getCfCookies(context) {
  const cookies = await context.cookies();
  return cookies
    .filter(c => c.domain.includes("catseye.com.bd") && /(cf|__cf|turnstile|clearance)/i.test(c.name))
    .map(c => ({ name: c.name, valuePreview: (c.value || "").slice(0, 14), domain: c.domain, path: c.path }));
}

(async () => {
  const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless: false,
    channel: "chrome",                 // <-- IMPORTANT (real installed Chrome)
    viewport: { width: 1366, height: 840 },
    args: ["--disable-blink-features=AutomationControlled"],
  });

  const page = context.pages()[0] || (await context.newPage());

  await page.goto("https://catseye.com.bd", {
    waitUntil: "domcontentloaded",
    timeout: 90000,
  });
  await page.waitForTimeout(2500);

  console.log("BEFORE:", { title: await page.title().catch(() => ""), url: page.url() });
  console.log("CF_COOKIES_BEFORE:", await getCfCookies(context));

  console.log("\n👉 If you see verification, solve it in the browser window.");
  const rl = readline.createInterface({ input, output });
  await rl.question("✅ After you reach the real Catseye page (not 'Just a moment'), press ENTER here... ");
  rl.close();

  await page.waitForTimeout(1500);

  console.log("AFTER:", { title: await page.title().catch(() => ""), url: page.url() });
  console.log("CF_COOKIES_AFTER:", await getCfCookies(context));

  const after = await getCfCookies(context);
  const hasClearance = after.some(c => c.name === "cf_clearance");

  if (!hasClearance) {
    console.log("\n❌ Still no cf_clearance cookie.");
    console.log("This means Cloudflare is NOT accepting the session (likely IP/network reputation).");
    console.log("Try: mobile hotspot / no VPN / different network.");
  } else {
    console.log("\n✅ cf_clearance detected. Your scraper can use this profile dir now:");
    console.log(USER_DATA_DIR);
  }

  await context.close();
})();
