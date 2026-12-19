// Rend chaque carte HTML de ce dossier en PNG (docs/architecture/cartes/*.png).
// Usage : node docs/architecture/cartes/src/render.cjs [fichier.html]
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
(async () => {
  const dir = __dirname;
  const only = process.argv[2];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".html") && (!only || f === only));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1800, height: 1000 }, deviceScaleFactor: 2 });
  for (const f of files) {
    await page.goto("file://" + path.join(dir, f));
    await page.evaluate(() => document.fonts.ready);
    const out = path.join(dir, "..", f.replace(".html", ".png"));
    await page.screenshot({ path: out, fullPage: true });
    console.log(out);
  }
  await browser.close();
})();
