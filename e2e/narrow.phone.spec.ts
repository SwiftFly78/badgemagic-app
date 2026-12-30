import { expect, test } from "./app";
import { views } from "./views";

/** What leaves the window or needs sideways scrolling, except for rows that are meant to slide. */
function findOverflow(): string[] {
  const slides = ".strip__list, .frames__list, .studio__options, .overview";
  const found: string[] = [];
  for (const element of document.querySelectorAll<HTMLElement>("#root *")) {
    if (element.closest(slides) || element.closest(".canvas") || !element.checkVisibility())
      continue;
    const { left, right, width } = element.getBoundingClientRect();
    const scrolls = /auto|scroll/.test(getComputedStyle(element).overflowX);
    if (
      (width > 1 && (right > innerWidth + 1 || left < -1)) ||
      (scrolls && element.scrollWidth > element.clientWidth + 1)
    )
      found.push(`${element.tagName} ${element.className}`);
  }
  return found;
}

/** Buttons that are hard to hit with a finger. */
function findSmallButtons(): string[] {
  return [...document.querySelectorAll<HTMLElement>("button")].flatMap((button) => {
    const { width, height } = button.getBoundingClientRect();
    if (!button.checkVisibility() || getComputedStyle(button).display === "contents") return [];
    const name = button.ariaLabel ?? button.textContent;
    return Math.min(width, height) < 36 ? `${name}: ${width} x ${height}` : [];
  });
}

test.use({ viewport: { width: 320, height: 568 }, fake: { firmware: "open" } });

for (const [name, open] of Object.entries(views))
  test(`${name} fits on a tiny phone`, async ({ page }) => {
    await open(page);
    await expect(page.getByRole("heading").first()).toBeAttached();
    expect(await page.evaluate(findOverflow)).toEqual([]);
    expect(await page.evaluate(findSmallButtons)).toEqual([]);
  });
