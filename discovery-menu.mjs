// ==============================================================
// ---------Working Code to find urls and product cards----------
// ==============================================================

import { chromium } from 'playwright-extra';
import StealthPluginFn from 'puppeteer-extra-plugin-stealth';

const StealthPlugin = StealthPluginFn();
chromium.use(StealthPlugin);

/**
 * DISCOVERY CONFIGURATION
 */
const TARGET_URL = 'https://catseye.com.bd'; 
const SCROLL_DURATION_SECONDS = 5;
const MAX_PAGES_TO_TEST = 15; // Limit testing to find the pattern quickly
const CURRENCY_REGEX = /(?:BDT|TK|৳|\$|USD|EUR|€|£)\s?[\d,.]+|[\d,.]+\s?(?:BDT|TK|৳|\$|USD|EUR|€|£)/i;

async function discoverArchetype() {
  console.log(`🚀 Starting Deep Archetype Discovery for: ${TARGET_URL}`);

  const browser = await chromium.launch({ 
    headless: false,
    args: ['--disable-web-security', '--disable-features=IsolateOrigins,site-per-process']
  });
  
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 800 }
  });

  const page = await context.newPage();

  // Block analytics to speed up navigation
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('google-analytics') || url.includes('facebook') || url.includes('analytics') || url.includes('doubleclick')) {
      return route.abort();
    }
    return route.continue();
  });

  try {
    // PHASE 1: HARVEST ALL HEADER LINKS
    console.log('🌐 Phase 1: Harvesting all links from Navigation Menu...');
    await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(3000); 

    const allNavLinks = await page.evaluate(() => {
      const navSelectors = [
        'header', 'nav', '[role="navigation"]', 
        '.header', '.nav', '.menu-container', '#navigation', '.main-menu',
        '.mega-menu', '#main-nav', '.navigation-menu'
      ];
      
      const found = [];
      const seen = new Set();
      const currentDomain = window.location.hostname;

      navSelectors.forEach(selector => {
        const area = document.querySelector(selector);
        if (!area) return;

        const links = Array.from(area.querySelectorAll('a'));
        links.forEach(a => {
          const href = a.href;
          const text = a.innerText.trim();
          
          if (!href || !href.startsWith('http') || seen.has(href)) return;
          if (!href.includes(currentDomain)) return; // Internal only
          
          // Filter out obvious non-category pages
          const isJunk = /contact|about|privacy|terms|login|account|cart|wishlist/i.test(href);
          if (isJunk || text.length < 2) return;

          found.push({ label: text.replace(/\n/g, ' '), url: href });
          seen.add(href);
        });
      });
      return found;
    });

    console.log(`✅ Discovered ${allNavLinks.length} total links in navigation.`);
    allNavLinks.forEach((l, i) => console.log(`   [${i + 1}] ${l.label} -> ${l.url}`));

    // PHASE 2: TRAVEL THROUGH LINKS UNTIL ARCHETYPE IS FOUND
    console.log('\n🌐 Phase 2: Traveling through links to find Product Archetype...');
    let discoveredArchetype = null;

    for (let i = 0; i < Math.min(allNavLinks.length, MAX_PAGES_TO_TEST); i++) {
      const target = allNavLinks[i];
      console.log(`\n🔍 [${i + 1}/${MAX_PAGES_TO_TEST}] Testing: ${target.label} (${target.url})`);
      
      try {
        await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(3000);

        // Scroll briefly to trigger lazy loads
        const startTime = Date.now();
        while (Date.now() - startTime < 3000) {
          await page.mouse.wheel(0, 500);
          await page.waitForTimeout(300);
        }

        const gridResult = await page.evaluate((currencyPattern) => {
          const regex = new RegExp(currencyPattern, 'i');
          const allElements = Array.from(document.querySelectorAll('div, section, ul, main'));
          const candidates = [];

          allElements.forEach(el => {
            if (el.closest('header') || el.closest('footer') || el.closest('nav')) return;

            const children = Array.from(el.children);
            if (children.length < 4) return; 

            let validProductChildren = 0;
            const childData = [];

            children.forEach(child => {
              const text = child.innerText || '';
              const hasPrice = regex.test(text);
              const hasImg = child.querySelector('img') || child.querySelector('picture');
              
              if (hasPrice && hasImg) {
                validProductChildren++;
                if (childData.length < 2) {
                  childData.push({ html: child.outerHTML.substring(0, 800) });
                }
              }
            });

            const ratio = validProductChildren / children.length;
            if (validProductChildren >= 4 && ratio > 0.3) {
              candidates.push({
                tagName: el.tagName,
                className: el.className,
                productMatches: validProductChildren,
                samples: childData
              });
            }
          });

          candidates.sort((a, b) => b.productMatches - a.productMatches);
          return candidates[0] || null;
        }, CURRENCY_REGEX.source);

        if (gridResult) {
          discoveredArchetype = gridResult;
          console.log(`✨ SUCCESS! Found pattern on: ${target.url}`);
          break; // Stop once we find the code pattern
        } else {
          console.log('   ❌ No grid pattern found here.');
        }
      } catch (e) {
        console.log(`   ⚠️ Navigation failed for ${target.label}`);
      }
    }

    // FINAL OUTPUT
    if (discoveredArchetype) {
      console.log('\n--- 🎯 Final Product Archetype Discovered ---');
      console.log(`Container Tag:   <${discoveredArchetype.tagName.toLowerCase()}>`);
      console.log(`Container Class: .${discoveredArchetype.className.split(' ').join('.')}`);
      console.log(`Typical Card Count: ${discoveredArchetype.productMatches}`);
      
      console.log('\n--- 📑 Sample Card HTML (Raw Analysis) ---');
      discoveredArchetype.samples.forEach((s, i) => {
        console.log(`\n[SAMPLE CARD ${i + 1}]`);
        console.log(s.html);
        console.log('-----------------------------------------');
      });
    } else {
      console.log('\n❌ Could not find a product grid pattern after visiting several pages.');
      console.log('💡 Note: The site might be using heavily obfuscated code or iFrames.');
    }

  } catch (err) {
    console.error('💥 Discovery Failed:', err.message);
  } finally {
    console.log('\n👋 Discovery analysis complete. Closing browser...');
    await browser.close();
  }
}

discoverArchetype();




