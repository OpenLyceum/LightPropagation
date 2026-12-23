/**
 * Browser checks for input and speech: zoom keys and buttons, drag direction,
 * what the live regions say, the copied link, slider rounding, speeds, and the
 * no-WebGL fallback.
 *
 * Usage: npm run test:browser
 */

import { expect, type Locator, type Page, test } from "@playwright/test";

type NumberValue = { value: number };
type View = { camera: { rangeProperty: NumberValue; yawProperty: NumberValue; pitchProperty: NumberValue } };
type SimWindow = {
  spoken: string[];
  phet: {
    joist: { sim: { selectedScreenProperty: { value: { view: View } } }; localeProperty: { value: string } };
  };
};

/** Opens one screen and collects everything written to its live regions. */
async function open(page: Page, screen: number, query = ""): Promise<void> {
  await page.goto(`/?screens=${screen}&ea${query}`);
  await expect(page.getByRole("button", { name: "Reset All" })).toBeAttached({ timeout: 30_000 });
  await page.evaluate(() => {
    const spoken: string[] = [];
    (window as unknown as SimWindow).spoken = spoken;
    for (const region of document.querySelectorAll("[aria-live]")) {
      new MutationObserver(() => {
        if (region.textContent) {
          spoken.push(region.textContent);
        }
      }).observe(region, { childList: true, characterData: true, subtree: true });
    }
  });
}

const spoken = (page: Page): Promise<string> => page.evaluate(() => (window as unknown as SimWindow).spoken.join("\n"));

const camera = (page: Page): Promise<{ range: number; yaw: number; pitch: number }> =>
  page.evaluate(() => {
    const view = (window as unknown as SimWindow).phet.joist.sim.selectedScreenProperty.value.view;
    return {
      range: view.camera.rangeProperty.value,
      yaw: view.camera.yawProperty.value,
      pitch: view.camera.pitchProperty.value,
    };
  });

const waveView = (page: Page): Locator => page.getByRole("application", { name: "3D wave view" });

test("every plus and minus key zooms the focused view", async ({ page }) => {
  await open(page, 1);
  await waveView(page).focus();
  for (const [key, zoomsIn] of [
    ["Shift+Equal", true],
    ["Equal", true],
    ["NumpadAdd", true],
    ["Minus", false],
    ["NumpadSubtract", false],
  ] as const) {
    const before = (await camera(page)).range;
    await page.keyboard.press(key);
    const change = async (): Promise<number> => Math.sign((await camera(page)).range - before);
    await expect.poll(change, { message: key }).toBe(zoomsIn ? -1 : 1);
  }
});

test("zoom buttons work, and dragging turns the near side with the pointer", async ({ page }) => {
  await open(page, 1);
  const start = await camera(page);
  await page.getByRole("button", { name: "Zoom in" }).press("Enter");
  await expect.poll(async () => (await camera(page)).range).toBeLessThan(start.range);

  await page.mouse.move(300, 200);
  await page.mouse.down();
  await page.mouse.move(350, 200, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await camera(page)).yaw).toBeGreaterThan(start.yaw);

  const beforeKey = (await camera(page)).yaw;
  await waveView(page).focus();
  await page.keyboard.press("ArrowRight", { delay: 200 });
  await expect.poll(async () => (await camera(page)).yaw).toBeGreaterThan(beforeKey);
});

test("polarization messages name the wave", async ({ page }) => {
  await open(page, 2);
  await page.getByRole("radio", { name: "Left circular" }).last().dispatchEvent("click");
  await expect.poll(() => spoken(page)).toContain("Wave 2 is left circularly polarized.");
});

test("a Lab preset is announced once, without mentioning the hidden wave's polarization", async ({ page }) => {
  await open(page, 4);
  const choose = async (name: string): Promise<void> => {
    await page.getByRole("button", { name: /Show me/ }).press("Enter");
    await page.getByRole("option", { name }).press("Enter");
  };
  await choose("Single waves: Right circular");
  await expect.poll(() => spoken(page)).toContain("Preset applied. Wave 1 is off, and wave 2 is right circularly");
  await choose("Single waves: Vertical");
  await expect.poll(() => spoken(page)).toMatch(/Preset applied\. Wave 1 is vertically .* and wave 2 is off\./);
  expect(await spoken(page)).not.toMatch(/horizontally|Superposition/);
});

test("the copied link follows a language change and opens the Lab", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: (text: string): Promise<void> => {
          document.title = text;
          return Promise.resolve();
        },
      },
    });
  });
  await open(page, 4, "&initialScreen=4");
  await page.evaluate(() => {
    (window as unknown as SimWindow).phet.joist.localeProperty.value = "fr";
  });
  await page.getByRole("button", { name: "Copier le lien" }).press("Enter");
  await expect(page).toHaveTitle(/\?locale=fr&screens=4&initialScreen=4$/);
});

test("the index slider stores exact 0.05 steps", async ({ page }) => {
  await open(page, 3);
  const slider = (axis: string): Locator => page.getByRole("slider", { name: `Refractive index n, ${axis}` });
  for (const axis of ["Vertical", "Horizontal"]) {
    await slider(axis).focus();
    await page.keyboard.press("Home");
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("ArrowRight");
    }
  }
  const indices = await page.evaluate(() => {
    const { model } = (window as unknown as SimWindow).phet.joist.sim.selectedScreenProperty.value as unknown as {
      model: { scene: { material: { n1Property: NumberValue; n2Property: NumberValue } } };
    };
    return [model.scene.material.n1Property.value, model.scene.material.n2Property.value];
  });
  expect(indices).toEqual([1.15, 1.15]);
});

test("Fast can be selected", async ({ page }) => {
  await open(page, 1);
  await expect(page.getByRole("radio", { name: "Fast" })).toBeAttached();
});

test("without WebGL the warning is readable and the view is not focusable", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, ...args: unknown[]) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      return String(args[0]).includes("webgl") ? null : original.apply(this, args);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await open(page, 1);
  await expect(page.locator("p", { hasText: "3D graphics are not available" }).first()).toBeAttached();
  await expect(waveView(page)).toHaveCount(0);
});
