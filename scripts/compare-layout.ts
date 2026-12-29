/**
 * Renders the GUI half transparent over the product photo, with the photo's lights
 * lit, so that a misplaced control shows up as a double image.
 *
 *   bun scripts/compare-layout.ts out.png
 */
import { chromium } from "@playwright/test";
import { startServer } from "../src/server.ts";

const out = process.argv[2];
if (!out || out === "--help") {
  console.log("usage: compare-layout.ts <out.png>");
  process.exit(out ? 0 : 1);
}
const photo = await Bun.file(new URL("../docs/reference/starlight-top-view.jpg", import.meta.url)).bytes();
const server = startServer({ host: "127.0.0.1", port: 0, midi: null });
const LIT = [
  [0x91, 0x03], [0x91, 0x05], [0x91, 0x06], [0x91, 0x07], [0x91, 0x0c], [0x92, 0x05], [0x92, 0x06],
  [0x92, 0x07], [0x92, 0x0c], [0x96, 0x00], [0x96, 0x03], [0x97, 0x01], [0x97, 0x02],
];
server.receive([0x90, 0x24, 0x00]);
for (const [status, note] of LIT) server.receive([status!, note!, 0x7f]);

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1682, height: 900 } });
  await page.goto(String(server.url));
  await page.waitForSelector("body[data-connected]");
  await page.locator("#panel").evaluate((svg, src) => {
    const image = document.createElementNS("http://www.w3.org/2000/svg", "image");
    image.setAttribute("href", src);
    image.setAttribute("width", "1800");
    image.setAttribute("opacity", "0.5");
    svg.append(image);
  }, `data:image/jpeg;base64,${Buffer.from(photo).toString("base64")}`);
  await page.waitForTimeout(500);
  await page.locator("#panel").screenshot({ path: out });
} finally {
  await browser.close();
  await server.stop();
}
