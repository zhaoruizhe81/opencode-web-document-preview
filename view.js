const $ = (s) => document.querySelector(s),
  area = $("main"),
  msg = $("p");
function error(e) {
  msg.hidden = false;
  msg.textContent =
    "无法渲染，请下载原文件查看。" + String(e.message || e).slice(0, 120);
  document.body.dataset.state = "error";
}
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") parent.postMessage("close", location.origin);
});
function pager(index, count, move) {
  function show() {
    const n = index(),
      total = count();
    $("span").textContent = n + 1 + " / " + total;
    $("#prev").disabled = n <= 0;
    $("#next").disabled = n >= total - 1;
  }
  for (const [key, d] of [
    ["prev", -1],
    ["next", 1],
  ])
    $("#" + key).onclick = () => move(index() + d);
  show();
  setInterval(show, 200);
}
async function pdf(bytes) {
  const lib = await import("./pdf.min.mjs");
  lib.GlobalWorkerOptions.workerSrc = "./pdf.worker.min.mjs";
  const doc = await lib.getDocument({
    data: bytes,
    cMapUrl: "/__docs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/__docs/standard_fonts/",
    wasmUrl: "/__docs/wasm/",
    isEvalSupported: false,
    maxImageSize: 24000000,
  }).promise;
  let i = 0,
    zoom = 1,
    seq = 0,
    task;
  async function paint() {
    const id = ++seq;
    task?.cancel();
    const page = await doc.getPage(i + 1);
    if (seq !== id) return;
    const ref = page.getViewport({ scale: 1 });
    const width = Math.max(180, area.clientWidth - 26) * zoom;
    const scale = Math.min(
      (width / ref.width) * Math.min(2, devicePixelRatio),
      Math.sqrt(12000000 / ref.width / ref.height),
      8192 / Math.max(ref.width, ref.height),
    );
    const vp = page.getViewport({ scale }),
      canvas = document.createElement("canvas");
    canvas.id = "page";
    canvas.width = vp.width;
    canvas.height = vp.height;
    canvas.style.width = width + "px";
    task = page.render({ canvas, viewport: vp });
    try {
      await task.promise;
      if (seq === id) area.replaceChildren(canvas);
    } catch (e) {
      if (seq === id) throw e;
    }
  }
  const draw = () => paint().catch(error);
  pager(
    () => i,
    () => doc.numPages,
    (n) => {
      if (n >= 0 && n < doc.numPages) {
        i = n;
        area.scrollTop = 0;
        draw();
      }
    },
  );
  for (const [key, mul] of [
    ["minus", 0.8],
    ["plus", 1.25],
    ["fit", 0],
  ])
    $("#" + key).onclick = () => {
      zoom = mul ? Math.max(0.4, Math.min(4, zoom * mul)) : 1;
      draw();
    };
  await paint();
  let timer;
  window.onresize = () => {
    clearTimeout(timer);
    timer = setTimeout(draw, 120);
  };
}
async function office(ext, bytes) {
  const lib = await import("./" + ext + ".js");
  const C = lib.DocxScrollViewer || lib.PptxScrollViewer || lib.XlsxViewer;
  const v = new C(area, {
    wasmUrl: "/__docs/" + ext + "_parser_bg.wasm",
    resourceLimits: {
      maxArchiveEntryBytes: 33554432,
      maxTotalInflatedBytes: 134217728,
      maxArchiveEntries: 5000,
    },
    xlsxWorksheetLimits: { maxCells: 300000, maxRows: 100000 },
  });
  await v.load(bytes);
  if (ext === "xlsx") {
    $("header").style.display = "none";
    return;
  }
  if (ext === "docx")
    pager(
      () => v.topVisiblePage,
      () => v.pageCount,
      (n) => v.scrollToPage(n),
    );
  else
    pager(
      () => v.topVisibleSlide,
      () => v.slideCount,
      (n) => v.scrollToSlide(n),
    );
  $("#plus").onclick = () => v.zoomIn();
  $("#minus").onclick = () => v.zoomOut();
  $("#fit").onclick = () => v.fitWidth();
}
window.addEventListener("message", async (e) => {
  if (e.origin !== location.origin || e.source !== parent) return;
  const { ext, bytes } = e.data;
  if (
    !["pdf", "docx", "xlsx", "pptx"].includes(ext) ||
    !(bytes instanceof ArrayBuffer)
  )
    return;
  try {
    if (ext === "pdf") await pdf(bytes);
    else await office(ext, bytes);
    msg.hidden = true;
    document.body.dataset.state = "ready";
  } catch (e) {
    error(e);
  }
});
