import { chromium } from "playwright-core";
const origin = process.env.URL_BASE || "http://127.0.0.1:49375";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    httpCredentials: {
      username: "opencode",
      password: process.env.OC_PASS,
      origin,
    },
    viewport: { width: 1400, height: 850 },
  });
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => console.log("error", e.message.slice(0, 120)));
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 110));
  });
  page.on("response", (r) => {
    if (r.status() >= 400)
      console.log(r.status(), new URL(r.url()).pathname.slice(0, 42));
  });
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  const root = page.locator("#oc-documents");
  await root.locator("#toggle").click();
  await page.locator("canvas").first().waitFor({ state: "attached" });
  await root.locator("select option").first().waitFor({ state: "attached" });
  const path = await root.locator("select").evaluate(
    (s, suffix) =>
      Array.from(s.options)
        .map((o) => o.value)
        .find((x) => x.endsWith(suffix)),
    process.env.PROJECT_SUFFIX,
  );
  await root.locator("select").selectOption(path);
  if (!path) throw Error("Missing test project");
  const file = page.frameLocator('iframe[title="文档内容"]');
  async function check(ext) {
    try {
      await file.locator("body[data-state]").waitFor({ timeout: 15000 });
      const state = await file.locator("body").getAttribute("data-state");
      if (state === "error") throw Error(await file.locator("p").innerText());
      await file.locator("canvas").first().waitFor();
      await page.waitForTimeout(850);
      console.log(
        ext,
        await file.locator("span").first().textContent(),
        await file
          .locator("canvas")
          .first()
          .evaluate((c) => {
            const x = c.getContext("2d");
            if (!x) return "gpu";
            const colors = new Set();
            for (let i = 1; i < c.width; i += 11)
              for (let j = 1; j < c.height; j += 9)
                colors.add(x.getImageData(i, j, 1, 1).data.join());
            return [c.width, c.height, colors.size];
          }),
      );
      if (ext !== "xlsx") {
        await file.locator("#plus").click();
        await file.locator("#fit").click();
        if (await file.locator("#next").isEnabled()) {
          await file.locator("#next").click();
          await page.waitForTimeout(600);
          console.log("next", await file.locator("span").first().textContent());
        }
      }
    } catch (e) {
      console.log(ext, e.message.slice(0, 180));
      process.exitCode = 1;
    }
  }
  await root
    .locator("main button")
    .filter({ hasText: process.env.FOLDER })
    .first()
    .click();
  await root
    .locator("main button")
    .filter({ hasText: "output" })
    .first()
    .click();
  for (const ext of ["pptx", "docx", "xlsx"]) {
    await root
      .locator("main button")
      .filter({ hasText: new RegExp("\\." + ext + "$", "i") })
      .first()
      .click();
    await check(ext);
    await root.locator("#files").click();
  }
  const pdf = await page.evaluate(async (path) => {
    async function find(dir) {
      const ps = new URLSearchParams({
        "location[directory]": path,
        path: dir,
      });
      const items = (await (await fetch("/api/fs/list?" + ps)).json()).data;
      const f = items.find((x) => /\.pdf$/i.test(x.path));
      if (f) return f.path;
      for (const item of items.filter(
        (x) =>
          x.type === "directory" &&
          x.path.split("/").length < 6 &&
          !x.path.startsWith("."),
      )) {
        const p = await find(item.path);
        if (p) return p;
      }
    }
    return find(".");
  }, path);
  await root.locator("#close").click();
  await page.mouse.click(6, 6);
  await page.evaluate(
    async ([pdf, path]) => {
      await fetch(
        "/api/fs/read/" +
          pdf.split("/").map(encodeURIComponent).join("/") +
          "?" +
          new URLSearchParams({ "location[directory]": path }),
      );
    },
    [pdf, path],
  );
  await check("pdf");
} finally {
  await browser.close();
}
