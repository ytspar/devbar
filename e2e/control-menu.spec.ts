/**
 * Picker controls (DevBarControl with `options`) end to end: the menu opens
 * anchored to its devbar trigger, stays inside the viewport at desktop and
 * phone widths, works by mouse and keyboard, applies the choice without a
 * reload, and opens within a frame.
 */

import * as path from 'node:path';
import { expect, type Page, test } from '@playwright/test';

const DEVBAR_SELECTOR = '[data-devbar="true"][role="toolbar"][aria-label="DevBar"]';
const COMPETITOR_COUNT = 25;
const PRICING_COUNT = 11;

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'phone-390', width: 390, height: 844 },
] as const;

test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium-only interaction suite');

async function installPickers(page: Page): Promise<void> {
  const devbarModuleUrl = `/@fs${path
    .resolve(process.cwd(), 'packages/devbar/src/index.ts')
    .replace(/\\/g, '/')}`;

  await page.addScriptTag({
    type: 'module',
    content: `
      import { GlobalDevBar } from ${JSON.stringify(devbarModuleUrl)};

      GlobalDevBar.clearControls();
      window.__pageLoadMarker = Math.random();
      window.__pickerSelections = [];

      const competitors = Array.from({ length: ${COMPETITOR_COUNT} }, (_, i) => ({
        value: 'competitor-' + i,
        label: 'Competitor ' + String(i).padStart(2, '0'),
      }));
      const pricing = Array.from({ length: ${PRICING_COUNT} }, (_, i) => ({
        value: 'variant-' + i,
        label: i === 0 ? 'Ours' : 'Variant ' + i,
        detail: (24 - i) + ' Dec',
      }));

      function registerCompetitor(value) {
        const current = competitors.find((o) => o.value === value);
        GlobalDevBar.registerControl({
          id: 'competitor',
          label: current ? 'vs ' + current.label : 'Competitor: none',
          menuLabel: 'Competitor pricing overlay',
          group: 'Research',
          options: competitors,
          value,
          onSelect: (next) => {
            window.__pickerSelections.push(['competitor', next]);
            document.body.dataset.competitor = next;
            registerCompetitor(next);
          },
        });
      }

      function registerPricing(value) {
        const current = pricing.find((o) => o.value === value);
        GlobalDevBar.registerControl({
          id: 'pricing',
          label: 'Pricing: ' + current.label,
          menuLabel: 'Pricing variant',
          options: pricing,
          value,
          onSelect: (next) => {
            window.__pickerSelections.push(['pricing', next]);
            document.body.dataset.pricing = next;
            registerPricing(next);
          },
        });
      }

      registerCompetitor(undefined);
      registerPricing('variant-0');
    `,
  });

  await page.waitForFunction(
    () => document.querySelectorAll('[data-devbar-menu-trigger]').length === 2
  );
}

async function setup(page: Page, viewport: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(viewport);
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector(DEVBAR_SELECTOR, { state: 'visible', timeout: 10000 });
  await installPickers(page);
}

function triggerFor(page: Page, id: string) {
  return page.locator(`[data-devbar-menu-trigger="${id}"]`);
}

async function expectInsideViewport(page: Page): Promise<void> {
  const box = await page.locator('[role="listbox"]').boundingBox();
  const viewport = page.viewportSize()!;
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
}

for (const viewport of VIEWPORTS) {
  test.describe(`picker controls @ ${viewport.name}`, () => {
    test.beforeEach(async ({ page }) => {
      await setup(page, viewport);
    });

    test('mouse: opens anchored inside the viewport, selects and applies without reload', async ({
      page,
    }) => {
      const marker = await page.evaluate(() => (window as any).__pageLoadMarker);

      for (const [id, count] of [
        ['competitor', COMPETITOR_COUNT],
        ['pricing', PRICING_COUNT],
      ] as const) {
        const trigger = triggerFor(page, id);
        await trigger.click();
        const listbox = page.locator('[role="listbox"]');
        await expect(listbox).toBeVisible();
        await expect(trigger).toHaveAttribute('aria-expanded', 'true');
        await expect(listbox.locator('[role="option"]')).toHaveCount(count);
        await expectInsideViewport(page);
        // Anchored to the bottom toolbar: the menu opens upward from the trigger.
        const triggerBox = (await trigger.boundingBox())!;
        const listBox = (await listbox.boundingBox())!;
        expect(listBox.y + listBox.height).toBeLessThanOrEqual(triggerBox.y);

        const option = listbox.locator('[role="option"]').nth(3);
        await option.scrollIntoViewIfNeeded();
        await option.click();
        await expect(listbox).toHaveCount(0);
      }

      expect(await page.evaluate(() => (window as any).__pickerSelections)).toEqual([
        ['competitor', 'competitor-3'],
        ['pricing', 'variant-3'],
      ]);
      await expect(page.locator('body')).toHaveAttribute('data-pricing', 'variant-3');
      await expect(triggerFor(page, 'pricing')).toContainText('Pricing: Variant 3');
      await expect(triggerFor(page, 'competitor')).toContainText('vs Competitor 03');
      // Same document: no reload happened.
      expect(await page.evaluate(() => (window as any).__pageLoadMarker)).toBe(marker);
    });

    test('mouse: clicking outside closes the menu', async ({ page }) => {
      await triggerFor(page, 'competitor').click();
      await expect(page.locator('[role="listbox"]')).toBeVisible();
      await page.mouse.click(viewport.width / 2, 40);
      await expect(page.locator('[role="listbox"]')).toHaveCount(0);
      expect(await page.evaluate(() => (window as any).__pickerSelections)).toEqual([]);
    });

    test('keyboard: open, navigate with focus ring, select, Escape and Tab', async ({ page }) => {
      const trigger = triggerFor(page, 'pricing');
      await trigger.focus();
      await page.keyboard.press('Enter');
      const listbox = page.locator('[role="listbox"]');
      await expect(listbox).toBeVisible();
      // Focus starts on the selected option.
      await expect(listbox.locator('[aria-selected="true"]')).toBeFocused();

      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      const focused = listbox.locator('[role="option"]').nth(2);
      await expect(focused).toBeFocused();
      const ring = await focused.evaluate((el) => {
        const style = getComputedStyle(el);
        return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
      });
      expect(ring).toEqual({ outlineStyle: 'solid', outlineWidth: '2px' });

      await page.keyboard.press('End');
      await expect(listbox.locator('[role="option"]').last()).toBeFocused();
      await page.keyboard.press('Home');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await expect(listbox).toHaveCount(0);
      await expect(page.locator('body')).toHaveAttribute('data-pricing', 'variant-1');
      await expect(triggerFor(page, 'pricing')).toBeFocused();
      const triggerRing = await triggerFor(page, 'pricing').evaluate(
        (el) => getComputedStyle(el).outlineStyle
      );
      expect(triggerRing).toBe('solid');

      // ArrowDown opens; Escape closes and returns focus.
      await page.keyboard.press('ArrowDown');
      await expect(listbox).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(listbox).toHaveCount(0);
      await expect(triggerFor(page, 'pricing')).toBeFocused();

      // Tab closes the menu and moves on from the trigger.
      await page.keyboard.press('Space');
      await expect(listbox).toBeVisible();
      // Record where Tab sends focus (a later toolbar re-render may replace
      // the newly focused button, so read the focusin target, not activeElement).
      await page.evaluate(() => {
        (window as any).__focusAfterTab = [];
        document.addEventListener('focusin', (e) => {
          const el = e.target as HTMLElement;
          (window as any).__focusAfterTab.push({
            pricingTrigger: el.dataset.devbarMenuTrigger === 'pricing',
            inDevbar: !!el.closest('[data-devbar]'),
            option: el.getAttribute('role') === 'option',
          });
        });
      });
      await page.keyboard.press('Tab');
      await expect(listbox).toHaveCount(0);
      const afterTab = await page.evaluate(() => (window as any).__focusAfterTab);
      // Focus returns to the trigger, then Tab moves on to the next control.
      expect(afterTab.at(-1)).toEqual({ pricingTrigger: false, inDevbar: true, option: false });
      expect(afterTab.some((f: { pricingTrigger: boolean }) => f.pricingTrigger)).toBe(true);

      // Type-ahead jumps to the matching option.
      await triggerFor(page, 'competitor').focus();
      await page.keyboard.press('Enter');
      await page.keyboard.type('competitor 1');
      await expect(page.locator('[role="option"]').nth(10)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('body')).toHaveAttribute('data-competitor', 'competitor-10');
    });

    test('opens within one frame (time-to-open)', async ({ page }) => {
      const samples = await page.evaluate(async () => {
        const results: { sync: number; frame: number }[] = [];
        for (let i = 0; i < 10; i++) {
          const trigger = document.querySelector<HTMLElement>(
            '[data-devbar-menu-trigger="competitor"]'
          )!;
          const t0 = performance.now();
          trigger.click();
          const listbox = document.querySelector('[role="listbox"]');
          const laidOut = !!listbox && listbox.getBoundingClientRect().height > 0;
          const t1 = performance.now();
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          const t2 = performance.now();
          if (!laidOut) throw new Error('listbox not laid out synchronously');
          results.push({ sync: t1 - t0, frame: t2 - t0 });
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
          (document.querySelector('[role="listbox"]') as HTMLElement | null)?.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
          );
        }
        return results;
      });

      const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;
      const syncMedian = median(samples.map((s) => s.sync));
      const frameMedian = median(samples.map((s) => s.frame));

      const t0 = Date.now();
      await triggerFor(page, 'pricing').click();
      await expect(page.locator('[role="listbox"]')).toBeVisible();
      const wallClock = Date.now() - t0;

      const summary = `time-to-open ${viewport.name}: click->listbox laid out median ${syncMedian.toFixed(
        2
      )} ms, to next frame median ${frameMedian.toFixed(2)} ms, Playwright click->visible ${wallClock} ms`;
      console.log(summary);
      test.info().annotations.push({ type: 'time-to-open', description: summary });
      // Synchronous render from registered options: well inside one 60 Hz frame.
      expect(syncMedian).toBeLessThan(16);
    });
  });
}
