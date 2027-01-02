import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./app";
import { views } from "./views";

for (const colorScheme of ["light", "dark"] as const)
  test.describe(colorScheme, () => {
    test.use({ colorScheme, reducedMotion: "reduce", fake: { firmware: "open" } });

    for (const [name, open] of Object.entries(views))
      test(`${name} is accessible`, async ({ page }) => {
        await open(page);
        await expect(page.getByRole("heading").first()).toBeVisible();
        // Colors are wrong while they still change.
        await page.evaluate(async () => {
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          for (const one of document.getAnimations())
            if (one instanceof CSSTransition) one.finish();
        });
        const { violations } = await new AxeBuilder({ page })
          .options({ rules: { "target-size": { enabled: true } } })
          .analyze();
        const found = violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map(({ target, failureSummary }) => `${target} ${failureSummary}`),
        }));
        expect(found).toEqual([]);
      });
  });
