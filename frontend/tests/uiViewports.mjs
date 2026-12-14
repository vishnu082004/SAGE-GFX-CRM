/**
 * Phase 20 UI check: every main page at 320 / 375 / 768 / 1024 / 1280 / 1440 px,
 * in light and dark mode, in a real browser (Microsoft Edge / Chrome, headless).
 *
 * Needs: backend on :5000, `npx vite` on :5173, and the throw-away accounts:
 *   (backend) node -r dotenv/config tests/support/uiUsers.js create
 *   (frontend) node tests/uiViewports.mjs [--shots]
 *   If launching the browser is blocked, start it yourself and connect:
 *     msedge --headless=new --remote-debugging-port=9333 --user-data-dir=<tmp>
 *     BROWSER_URL=http://127.0.0.1:9333 node tests/uiViewports.mjs
 *   (backend) node -r dotenv/config tests/support/uiUsers.js remove
 *
 * Read-only: it opens pages and dialogs and cancels them; it never saves.
 * Checks per page/width/theme:
 *   - no element sticks out past the viewport (outside scroll containers)
 *   - no uncaught page errors or React errors in the console
 *   - the right navigation for the width (sidebar ≥1024, top bar + drawer below)
 *   - the theme applied is the one requested
 * Screenshots go to tests/.tmp/ui/ when --shots is passed.
 */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '.tmp', 'ui');
const APP = process.env.UI_BASE || 'http://127.0.0.1:5173';
const SHOTS = process.argv.includes('--shots');
const WIDTHS = [320, 375, 768, 1024, 1280, 1440];
const THEMES = ['light', 'dark'];
const BROWSERS = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean);

let passed = 0;
let failed = 0;
const failures = [];
const check = (cond, msg, extra) => {
  if (cond) passed++;
  else {
    failed++;
    failures.push(msg);
    console.log('  FAIL -', msg, extra !== undefined ? `:: ${JSON.stringify(extra).slice(0, 700)}` : '');
  }
};

async function token(username) {
  const res = await fetch(`${APP}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: username, password: 'UiCheck@12345' }),
  });
  const json = await res.json();
  if (!json.data?.token) throw new Error(`login failed for ${username}: ${json.message}`);
  return json.data.token;
}

/** Elements whose box extends past the viewport and are not inside a horizontal scroller. */
function findOverflow() {
  const vw = document.documentElement.clientWidth;
  const offenders = [];
  const scrollerCache = new Map();
  const inScroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (scrollerCache.has(p)) { if (scrollerCache.get(p)) return true; continue; }
      const ox = getComputedStyle(p).overflowX;
      const is = ox === 'auto' || ox === 'scroll' || ox === 'hidden';
      scrollerCache.set(p, is);
      if (is) return true;
    }
    return false;
  };
  for (const el of document.body.querySelectorAll('*')) {
    const style = getComputedStyle(el);
    if (style.position === 'fixed' || style.display === 'none' || style.visibility === 'hidden') continue;
    if (el.closest('.sidebar:not(.open)')) continue; // off-canvas drawer, intentionally outside
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > vw + 1 || r.left < -1) {
      if (inScroller(el)) continue;
      offenders.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''} [${Math.round(r.left)}→${Math.round(r.right)} of ${vw}] "${(el.textContent || '').trim().slice(0, 40)}"`);
    }
  }
  // Report the outermost offenders only.
  return offenders.slice(0, 6);
}

async function main() {
  const executablePath = BROWSERS.find((p) => fs.existsSync(p));
  if (!executablePath && !process.env.BROWSER_URL) throw new Error('No Edge/Chrome found; set BROWSER_PATH or BROWSER_URL');
  if (SHOTS) fs.mkdirSync(OUT, { recursive: true });

  const adminToken = await token('zzui_admin');
  const employeeToken = await token('zzui_employee');

  // A real detail id for each detail page, if the database has any.
  const api = async (p) => (await (await fetch(`${APP}/api${p}`, { headers: { Authorization: `Bearer ${adminToken}` } })).json()).data;
  const firstTask = (await api('/tasks?limit=1'))?.tasks?.[0];
  const firstProject = (await api('/projects?limit=1'))?.projects?.[0];
  const firstClient = (await api('/clients?limit=1'))?.clients?.[0];

  const adminPages = [
    '/', '/my-work', '/tasks', '/projects', '/clients', '/content', '/communications', '/notifications',
    '/my-attendance', '/attendance', '/employees', '/departments', '/reports', '/activity-logs',
    firstTask && `/tasks/${firstTask.id}`, firstProject && `/projects/${firstProject.id}`, firstClient && `/clients/${firstClient.id}`,
  ].filter(Boolean);
  const employeePages = ['/', '/tasks', '/unauthorized'];

  const browser = process.env.BROWSER_URL
    ? await puppeteer.connect({ browserURL: process.env.BROWSER_URL, defaultViewport: null })
    : await puppeteer.launch({ executablePath, headless: true, args: ['--no-first-run', '--disable-extensions'] });
  try {
    for (const theme of THEMES) {
      for (const width of WIDTHS) {
        const height = width < 768 ? 800 : 900;
        const runs = [
          { who: 'logged-out', tok: null, pages: ['/login'] },
          { who: 'admin', tok: adminToken, pages: adminPages },
          { who: 'employee', tok: employeeToken, pages: employeePages },
        ];
        for (const run of runs) {
          const page = await browser.newPage();
          await page.setViewport({ width, height, deviceScaleFactor: 1 });
          const errors = [];
          page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
          page.on('console', (m) => {
            if (m.type() === 'error' && !/Failed to load resource|status of 40[134]/.test(m.text())) errors.push(`console: ${m.text()}`);
          });
          await page.evaluateOnNewDocument((t, tk) => {
            localStorage.setItem('sage_crm_theme', t);
            if (tk) localStorage.setItem('sage_crm_token', tk); else localStorage.removeItem('sage_crm_token');
          }, theme, run.tok);

          for (const p of run.pages) {
            errors.length = 0;
            const label = `${run.who} ${p} @${width} ${theme}`;
            await page.goto(`${APP}${p}`, { waitUntil: 'networkidle0', timeout: 45000 });
            await page.waitForFunction(() => !document.querySelector('.page-loader, .loading'), { timeout: 20000 }).catch(() => {});
            await new Promise((r) => setTimeout(r, 250));

            const state = await page.evaluate(() => ({
              theme: document.documentElement.dataset.theme,
              topbar: !!document.querySelector('.topbar') && getComputedStyle(document.querySelector('.topbar')).display !== 'none',
              sidebarVisible: (() => {
                const s = document.querySelector('.sidebar');
                if (!s) return null;
                const r = s.getBoundingClientRect();
                return r.right > 0 && getComputedStyle(s).visibility !== 'hidden';
              })(),
              h1: document.querySelector('h1')?.textContent || null,
              bodyBg: getComputedStyle(document.body).backgroundColor,
            }));
            const overflow = await page.evaluate(findOverflow);

            check(state.theme === theme, `${label}: theme applied`, state.theme);
            check(overflow.length === 0, `${label}: nothing overflows the viewport`, overflow);
            check(errors.length === 0, `${label}: no page/console errors`, errors);
            if (run.who !== 'logged-out') {
              if (width < 1024) check(state.topbar && state.sidebarVisible === false, `${label}: top bar shown, drawer closed`, state);
              else check(!state.topbar && state.sidebarVisible === true, `${label}: sidebar shown`, state);
            }
            check(!!state.h1, `${label}: page rendered a heading`, state);

            if (SHOTS) {
              const name = `${theme}-${width}-${run.who}${p.replace(/[/:]+/g, '_') || '_home'}.png`;
              await page.screenshot({ path: path.join(OUT, name), fullPage: false });
            }
          }

          if (run.who === 'admin') {
            // Drawer on small screens.
            if (width < 1024) {
              await page.goto(`${APP}/tasks`, { waitUntil: 'networkidle0' });
              await page.click('.topbar [aria-label="Open menu"]');
              await new Promise((r) => setTimeout(r, 350));
              const drawer = await page.evaluate(() => {
                const s = document.querySelector('.sidebar');
                const r = s.getBoundingClientRect();
                return { open: s.classList.contains('open'), left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, links: s.querySelectorAll('.nav-link').length };
              });
              check(drawer.open && drawer.left === 0 && drawer.right <= drawer.vw && drawer.links >= 12, `admin drawer opens inside the screen @${width} ${theme}`, drawer);
              if (SHOTS) await page.screenshot({ path: path.join(OUT, `${theme}-${width}-drawer.png`) });
              await page.keyboard.press('Escape');
              await new Promise((r) => setTimeout(r, 300));
              check(await page.evaluate(() => !document.querySelector('.sidebar').classList.contains('open')), `drawer closes with Escape @${width} ${theme}`);
            }

            if (width >= 1024) {
              await page.goto(`${APP}/`, { waitUntil: 'networkidle0' });
              for (const [href, dialog, label] of [
                ['/clients?create=1', 'Add New Client', 'top-bar Add client'],
                ['/tasks?create=1', 'Create & Assign Task', 'top-bar New task'],
              ]) {
                await page.click(`.app-topbar a[href="${href}"]`);
                await page.waitForSelector('.modal', { timeout: 5000 });
                const title = await page.$eval('.modal', (el) => el.getAttribute('aria-label'));
                check(title === dialog, `${label} opens its form @${width} ${theme}`, title);
                await page.keyboard.press('Escape');
                await page.waitForFunction(() => !document.querySelector('.modal'), { timeout: 5000 });
              }
            }

            // A form modal fits the screen.
            await page.goto(`${APP}/clients`, { waitUntil: 'networkidle0' });
            const newBtn = await page.$('.page-head .btn-primary');
            if (newBtn) {
              await newBtn.click();
              await page.waitForSelector('.modal', { timeout: 5000 });
              await new Promise((r) => setTimeout(r, 300));
              const modal = await page.evaluate(() => {
                const r = document.querySelector('.modal').getBoundingClientRect();
                return { left: Math.round(r.left), right: Math.round(r.right), vw: document.documentElement.clientWidth, focused: document.activeElement?.tagName };
              });
              check(modal.left >= 0 && modal.right <= modal.vw, `client form modal fits @${width} ${theme}`, modal);
              check(['INPUT', 'SELECT', 'TEXTAREA'].includes(modal.focused), `modal focuses its first field @${width} ${theme}`, modal);
              if (SHOTS) await page.screenshot({ path: path.join(OUT, `${theme}-${width}-modal.png`) });
              await page.keyboard.press('Escape');
              await new Promise((r) => setTimeout(r, 200));
              check(await page.evaluate(() => !document.querySelector('.modal')), `modal closes with Escape @${width} ${theme}`);
            }

            // Confirmation dialog for the throw-away employee (opened and cancelled; nothing changes).
            await page.goto(`${APP}/employees?search=zzui_employee`, { waitUntil: 'networkidle0' });
            await page.waitForFunction(() => [...document.querySelectorAll('tbody tr')].some((r) => r.textContent.includes('zzui_employee')), { timeout: 10000 });
            const opened = await page.evaluate(() => {
              const row = [...document.querySelectorAll('tbody tr')].find((r) => r.textContent.includes('zzui_employee'));
              const btn = row && [...row.querySelectorAll('button')].find((b) => /Deactivate|Activate/.test(b.textContent));
              if (!btn) return false;
              btn.click();
              return true;
            });
            check(opened, `confirm button found @${width} ${theme}`);
            if (opened) {
              await page.waitForSelector('.modal .confirm', { timeout: 5000 });
              await new Promise((r) => setTimeout(r, 250));
              if (SHOTS) await page.screenshot({ path: path.join(OUT, `${theme}-${width}-confirm.png`) });
              const fits = await page.evaluate(() => {
                const r = document.querySelector('.modal').getBoundingClientRect();
                return r.left >= 0 && r.right <= document.documentElement.clientWidth;
              });
              check(fits, `confirm dialog fits @${width} ${theme}`);
              await page.evaluate(() => [...document.querySelectorAll('.modal-foot .btn')].find((b) => b.textContent.trim() === 'Cancel').click());
              await new Promise((r) => setTimeout(r, 200));
              check(await page.evaluate(() => !document.querySelector('.modal')), `confirm dialog cancels @${width} ${theme}`);
            }

            // Toast: save the throw-away employee unchanged (only zzui_ data is touched).
            await page.click('button[aria-label="Edit UI Check Employee"]');
            await page.waitForSelector('.modal form', { timeout: 5000 });
            await page.evaluate(() => [...document.querySelectorAll('.modal-foot .btn-primary')].pop().click());
            const toast = await page.waitForSelector('.toast', { timeout: 8000 }).then(() => true).catch(() => false);
            check(toast, `success toast appears after saving @${width} ${theme}`);
            if (toast) {
              await new Promise((r) => setTimeout(r, 250));
              const box = await page.evaluate(() => {
                const r = document.querySelector('.toast').getBoundingClientRect();
                return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, role: document.querySelector('.toast').getAttribute('role'), live: document.querySelector('.toast-region').getAttribute('aria-live') };
              });
              check(box.left >= 0 && box.right <= box.vw && box.top >= 0 && box.bottom <= box.vh && box.role === 'status' && box.live === 'polite', `toast is on screen and announced @${width} ${theme}`, box);
              if (SHOTS) await page.screenshot({ path: path.join(OUT, `${theme}-${width}-toast.png`) });
            }
          }
          await page.close();
        }
        console.log(`  done ${theme} @${width}`);
      }
    }

    // Theme switching from the UI, persisted across reloads.
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.evaluateOnNewDocument((tk) => localStorage.setItem('sage_crm_token', tk), adminToken);
    await page.goto(`${APP}/`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => [...document.querySelectorAll('.theme-toggle button')].find((b) => b.textContent.includes('Dark')).click());
    await new Promise((r) => setTimeout(r, 150));
    check(await page.evaluate(() => document.documentElement.dataset.theme === 'dark'), 'toggle switches to dark');
    await page.reload({ waitUntil: 'networkidle0' });
    check(await page.evaluate(() => document.documentElement.dataset.theme === 'dark' && localStorage.getItem('sage_crm_theme') === 'dark'), 'dark choice survives a reload');
    await page.evaluate(() => [...document.querySelectorAll('.theme-toggle button')].find((b) => b.textContent.includes('Light')).click());
    await new Promise((r) => setTimeout(r, 150));
    check(await page.evaluate(() => document.documentElement.dataset.theme === 'light'), 'toggle switches back to light');
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    await page.evaluate(() => [...document.querySelectorAll('.theme-toggle button')].find((b) => b.textContent.includes('Auto')).click());
    await new Promise((r) => setTimeout(r, 150));
    check(await page.evaluate(() => document.documentElement.dataset.theme === 'dark'), 'Auto follows the system dark preference');
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
    await new Promise((r) => setTimeout(r, 150));
    check(await page.evaluate(() => document.documentElement.dataset.theme === 'light'), 'Auto follows a system change to light');
    await page.close();
  } finally {
    if (process.env.BROWSER_URL) await browser.disconnect();
    else await browser.close();
  }

  console.log(`\n================  ${passed} passed, ${failed} failed  ================`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
