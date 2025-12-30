import { chromium } from 'playwright-extra';
import StealthPluginFn from 'puppeteer-extra-plugin-stealth';
import path from 'node:path';
import fs from 'node:fs';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const StealthPlugin = StealthPluginFn();
chromium.use(StealthPlugin);

/**
 * DISCOVERY CONFIGURATION
 */
const TARGET_URL = 'https://catseye.com.bd'; 
const USER_DATA_DIR = path.resolve(process.cwd(), '.pw-catseye-chrome');
const MAX_PAGES_TO_TEST = 15; 
const CURRENCY_REGEX = /(?:BDT|TK|৳|Tk)\s?[\d,.]+/i;

async function discoverArchetype() {
  console.log(`🚀 Starting Deep Archetype Discovery for: ${TARGET_URL}`);
  console.log(`📂 Using Persistence Dir: ${USER_DATA_DIR}`);

  const browser = await chromium.launchPersistentContext(USER_DATA_DIR, { 
    headless: false,
    channel: "chrome", 
    viewport: { width: 1366, height: 900 },
    args: ['--disable-blink-features=AutomationControlled']
  });
  
  const page = browser.pages()[0] || (await browser.newPage());

  try {
    console.log('🌐 Navigating to Homepage...');
    await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    
    // --- MANUAL SOLVE PAUSE ---
    const checkBlock = async () => {
      const title = await page.title();
      return /Just a moment|Attention Required|Verify you are human/i.test(title);
    };

    if (await checkBlock()) {
      console.log("\n🧩 Cloudflare challenge detected!");
      console.log("👉 Solve it manually, then press ENTER...");
      const rl = readline.createInterface({ input, output });
      await rl.question("✅ Once homepage is visible, press ENTER: ");
      rl.close();
      await page.waitForTimeout(2000);
    }

    // --- PHASE 1: DEEP MENU HARVESTING ---
    console.log('🔍 Phase 1: Deep Menu Harvesting (Triggering Dropdowns)...');
    
    // Move mouse over top-level items to trigger Magento dynamic menus
    const menuItems = await page.locator('nav.navigation > ul > li, .nav-sections ul > li').all();
    for (const item of menuItems) {
      try {
        await item.hover({ timeout: 1000 });
        await page.waitForTimeout(200);
      } catch (e) {}
    }

    const allNavLinks = await page.evaluate(() => {
      const navSelectors = ['nav.navigation', 'ul#ui-id-2', '.nav-sections', '.header', '.page-header'];
      const found = [];
      const seen = new Set();
      const currentDomain = window.location.hostname;

      navSelectors.forEach(selector => {
        const area = document.querySelector(selector);
        if (!area) return;

        // Collect ALL links in the nav area, including hidden sub-menus
        const links = Array.from(area.querySelectorAll('a'));
        links.forEach(a => {
          const href = a.href;
          const text = (a.innerText || a.textContent || '').trim();
          
          if (!href || !href.startsWith('http') || seen.has(href)) return;
          if (!href.includes(currentDomain)) return; 
          
          // Allow URLs with fragments if they have a real path
          if (href.endsWith('.com.bd/')) return;

          const isJunk = /contact|about|privacy|terms|login|account|cart|wishlist|checkout|setting|menu|bangladesh/i.test(href);
          const isJunkText = /menu|setting|bangladesh|account|login|my wishlist|compare/i.test(text);
          
          if (isJunk || isJunkText || text.length < 2) return;

          found.push({ label: text.replace(/\n/g, ' '), url: href });
          seen.add(href);
        });
      });
      return found;
    });

    console.log(`✅ Discovered ${allNavLinks.length} potential category/sub-category links.`);

    // --- PHASE 2: GRID & SUB-CATEGORY DISCOVERY ---
    let discoveredArchetype = null;
    const finalCategoryList = [];

    for (let i = 0; i < Math.min(allNavLinks.length, MAX_PAGES_TO_TEST); i++) {
      const target = allNavLinks[i];
      console.log(`\n🔍 [${i + 1}/${MAX_PAGES_TO_TEST}] Testing: ${target.label}`);
      
      try {
        await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(3000);

        // Analyze page for Grid or Sub-Category Landing blocks
        const pageAnalysis = await page.evaluate((currencyPattern) => {
          const clean = (s) => (s || '').toString().replace(/\s+/g, ' ').trim();
          const regex = new RegExp(currencyPattern, 'i');
          
          // 1. Check for Product Grid (Archetype)
          const allElements = Array.from(document.querySelectorAll('div, section, ul, ol, main'));
          let bestGrid = null;
          let gridProductCount = 0;

          allElements.forEach(el => {
            if (el.closest('header') || el.closest('footer') || el.closest('nav')) return;
            const children = Array.from(el.children);
            if (children.length < 3) return; 

            let validProductChildren = 0;
            let sample = null;

            children.forEach(child => {
              const hasPrice = regex.test(child.innerText || '') || child.querySelector('.price, .price-box');
              const hasImg = child.querySelector('img') || child.querySelector('picture');
              if (hasPrice && hasImg) {
                validProductChildren++;
                if (!sample) sample = { html: child.outerHTML.substring(0, 600), className: child.className };
              }
            });

            if (validProductChildren >= 4 && (validProductChildren / children.length) > 0.3) {
              if (validProductChildren > gridProductCount) {
                gridProductCount = validProductChildren;
                bestGrid = {
                    tagName: el.tagName,
                    className: el.className,
                    productMatches: validProductChildren,
                    childClassName: sample.className,
                    sampleHtml: sample.html
                };
              }
            }
          });

          // 2. Check for Sub-Category Links (Landing Page Detection)
          // If no products, look for image-blocks or lists that link deeper
          const subLinks = [];
          if (gridProductCount < 4) {
             const landingLinks = Array.from(document.querySelectorAll('main a, .category-view a, .columns a'));
             landingLinks.forEach(a => {
                 const t = clean(a.innerText);
                 const h = a.href;
                 if (h && h.includes('.html') && t.length > 2 && t.length < 30 && !h.includes(window.location.href)) {
                    subLinks.push({ label: t, url: h });
                 }
             });
          }

          return { grid: bestGrid, subLinks: subLinks.slice(0, 20) };
        }, CURRENCY_REGEX.source);

        if (pageAnalysis.grid) {
          discoveredArchetype = pageAnalysis.grid;
          console.log(`   ✨ SUCCESS! Grid pattern detected. (${pageAnalysis.grid.productMatches} items)`);
          finalCategoryList.push(target);
          // Don't break immediately if we still want to see the links list, 
          // but usually one success is enough for the "Code Pattern"
        } else if (pageAnalysis.subLinks.length > 0) {
          console.log(`   📂 Landing Page! Found ${pageAnalysis.subLinks.length} sub-links.`);
          pageAnalysis.subLinks.forEach(sl => {
              console.log(`      🔗 Deeper: ${sl.label} -> ${sl.url}`);
              // Add to discovery queue if not already seen
              if (!allNavLinks.some(anl => anl.url === sl.url)) {
                  allNavLinks.push(sl);
              }
          });
        }
      } catch (e) {
        console.log(`   ⚠️ Page failed: ${target.label}`);
      }
    }

    // --- FINAL SUMMARY ---
    if (discoveredArchetype) {
      console.log('\n' + '='.repeat(50));
      console.log('🎯 FINAL ARCHETYPE DISCOVERED');
      console.log('='.repeat(50));
      const cleanClass = (cls) => cls ? cls.trim().split(/\s+/).join('.') : '';
      console.log(`Container:  <${discoveredArchetype.tagName.toLowerCase()} class="${discoveredArchetype.className}">`);
      console.log(`Card Class: .${cleanClass(discoveredArchetype.childClassName)}`);
      console.log(`\nSample Card Snippet:\n${discoveredArchetype.sampleHtml}`);
    }

    console.log('\n' + '='.repeat(50));
    console.log(`📦 TOP DISCOVERED CATEGORIES (${allNavLinks.length} total)`);
    console.log('='.repeat(50));
    allNavLinks.slice(0, 30).forEach((l, i) => {
        console.log(`[${i+1}] ${l.label.padEnd(25)} | ${l.url}`);
    });

  } catch (err) {
    console.error('💥 Error:', err.message);
  } finally {
    console.log('\n👋 Discovery complete.');
    await browser.close();
  }
}

discoverArchetype();