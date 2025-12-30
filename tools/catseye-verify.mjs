import { chromium } from "playwright";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import path from "node:path";
import fs from "node:fs";

const USER_DATA_DIR = path.resolve(process.cwd(), ".pw-catseye");
if (!fs.existsSync(USER_DATA_DIR)) fs.mkdirSync(USER_DATA_DIR, { recursive: true });

async function isBlocked(page) {
  const title = await page.title().catch(() => "");
  if (/Just a moment|Attention Required|Verify you are human/i.test(title)) return true;

  const hasTurnstile = await page
    .locator(".cf-turnstile, iframe[src*='challenges.cloudflare.com'], #challenge-form, #cf-wrapper, #cf-spinner")
    .count()
    .catch(() => 0);

  return hasTurnstile > 0;
}

(async () => {
  const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless: false,
    viewport: { width: 1366, height: 840 },
    // keep defaults; don't block requests
  });

  const page = context.pages()[0] || (await context.newPage());
  await page.goto("https://catseye.com.bd/", { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(2000);

  const blocked = await isBlocked(page);
  if (blocked) {
    console.log("🧩 Cloudflare challenge detected.");
    console.log("👉 Solve it in the opened browser window.");
  } else {
    console.log("✅ Looks unblocked already.");
  }

  const rl = readline.createInterface({ input, output });
  await rl.question("✅ When you can browse Catseye normally, press ENTER here to save session... ");
  rl.close();

  // Touch a category after solve to ensure cookies apply site-wide
  await page.goto("https://catseye.com.bd", { waitUntil: "domcontentloaded", timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(1500);

  console.log("✅ Session saved in .pw-catseye. You can now run catseye.mjs.");
  await context.close();
})();
