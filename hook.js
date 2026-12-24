(() => {
  const raw = window.fetch.bind(window);
  let active = "",
    pending,
    serial = 0,
    root = "",
    dir = "",
    last = "",
    timer;
  const formats = /\.(pdf|docx|pptx|xlsx)$/i;
  const read = "/api/fs/read/";
  const name = (p) => p.split("/").pop();
  const parent = (p) => p.split("/").slice(0, -1).join("/");
  const loc = () => new URLSearchParams({ "location[directory]": root });
  const host = document.createElement("div"),
    ui = host.attachShadow({ mode: "open" });
  host.id = "oc-documents";
  ui.innerHTML = `<style>
:host{all:initial;font:14px system-ui;color:#293035;position:fixed;z-index:2147483646;right:12px;top:42vh}
*{box-sizing:border-box} [hidden]{display:none!important}
button,select,input,a{color:inherit;border:1px solid #dce2e3;background:white;font:inherit;padding:7px 10px;border-radius:8px;cursor:pointer;text-decoration:none}
button:hover,a:hover{background:#e9f4f2;color:#00685e}
#toggle{touch-action:none;user-select:none;color:white;background:#135e56;border:0;box-shadow:0 2px 9px #13363233;padding:9px 15px;border-radius:24px}
aside{position:fixed;inset:8px 8px 8px auto;width:min(59vw,1160px);min-width:min(460px,100vw);background:#fafafa;box-shadow:0 6px 36px #0003;display:flex;flex-direction:column;border-radius:14px;overflow:hidden;border:1px solid #ccd3d6}
aside.big{inset:0;width:100vw;border-radius:0}
header,nav{display:flex;align-items:center;padding:10px;gap:6px;border-bottom:1px solid #e6ebea;background:white}
b{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
input,select{min-width:0;flex:1}
main,iframe{flex:1;min-height:0;border:0;width:100%}
main{overflow:auto;padding:12px}
main button{width:100%;display:flex;align-items:center;text-align:left;gap:12px;overflow-wrap:anywhere;margin-bottom:6px;padding:12px}
em{font:600 11px system-ui;color:#11675d;background:#e9f5f1;min-width:54px;text-align:center;padding:5px;border-radius:5px}
p{color:#637274;overflow-wrap:anywhere}
@media(max-width:720px){aside{inset:0;width:100%;border-radius:0}header{font-size:12px}nav{flex-wrap:wrap}}
</style><button id="toggle">文档预览</button>
<aside hidden><header><button id="files">文件</button><b>文档预览</b><a hidden>下载</a><button id="max">展开</button><button id="close">关闭</button></header>
<nav><button id="up">上级</button><select aria-label="工作区"></select><input placeholder="筛选当前目录"></nav><main></main><div id="stage" hidden style="display:flex;flex:1;min-height:0"></div></aside>`;
  const $ = (s) => ui.querySelector(s),
    box = $("aside"),
    list = $("main"),
    stage = $("#stage"),
    select = $("select"),
    title = $("b");
  function reset(show, view = false) {
    ++serial;
    pending?.abort();
    clearTimeout(timer);
    if ($("a").hasAttribute("href")) URL.revokeObjectURL($("a").href);
    $("a").removeAttribute("href");
    $("a").hidden = true;
    stage.replaceChildren();
    stage.hidden = !view;
    list.hidden = view;
    $("nav").hidden = view;
    box.hidden = !show;
    $("#toggle").hidden = show;
    title.textContent = title.title = "文档预览";
    return serial;
  }
  function note(el, text) {
    const p = document.createElement("p");
    p.textContent = text;
    el.replaceChildren(p);
  }
  async function json(url) {
    const r = await raw(url);
    if (!r.ok) throw Error("无法读取目录，请确认登录及项目权限");
    return r.json();
  }
  async function browse(project, folder = "") {
    const id = reset(true);
    note(list, "正在读取工作区…");
    try {
      const projects = await json("/api/project");
      if (id !== serial) return;
      const paths = [
        ...new Set(
          [project, ...projects.map((x) => x.canonical)].filter(
            (x) => typeof x === "string" && x.startsWith("/"),
          ),
        ),
      ];
      if (!paths.length) throw Error("请先在 OpenCode 中打开一个项目");
      select.replaceChildren(...paths.map((p) => new Option(p, p)));
      root = select.value;
      dir = folder;
      $("#up").disabled = !dir;
      $("input").value = "";
      const params = loc();
      params.set("path", dir || ".");
      const { data } = await json("/api/fs/list?" + params);
      if (id !== serial) return;
      note(list, (dir || "项目根目录") + "  ·  PDF / DOCX / PPTX / XLSX");
      const entries = data.filter(
        (x) => x.type === "directory" || formats.test(x.path),
      );
      entries.sort(
        (a, b) =>
          a.type.localeCompare(b.type) ||
          a.path.localeCompare(b.path, "zh-CN", { numeric: true }),
      );
      for (const { type, path: rawPath } of entries) {
        const path = rawPath.endsWith("/") ? rawPath.slice(0, -1) : rawPath;
        const folder = type === "directory",
          btn = document.createElement("button"),
          tag = document.createElement("em");
        tag.textContent = folder
          ? "文件夹"
          : path.split(".").pop().toUpperCase();
        btn.append(tag, name(path));
        btn.onclick = () => (folder ? browse(root, path) : open(root, path));
        list.append(btn);
      }
      if (!entries.length) list.append("这里没有可预览的文档");
    } catch (e) {
      if (id === serial) note(list, e.message);
    }
  }
  async function open(project, path) {
    if (
      !project ||
      !formats.test(path) ||
      path.split("/").some((x) => [".", "..", ""].includes(x))
    )
      return;
    const id = reset(true, true);
    root = project;
    dir = parent(path);
    last = path;
    title.textContent = title.title = name(path);
    note(stage, "正在读取文件…");
    pending = new AbortController();
    timer = setTimeout(() => pending.abort(), 20000);
    try {
      const r = await raw(
        read + path.split("/").map(encodeURIComponent).join("/") + "?" + loc(),
        { signal: pending.signal },
      );
      if (!r.ok) throw Error("无法读取文档（HTTP " + r.status + "）");
      const reader = r.body.getReader(),
        chunks = [];
      let n = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if ((n += value.length) > 33554432) {
          reader.cancel();
          throw Error("文件超过 32 MiB 预览上限");
        }
        chunks.push(value);
      }
      const blob = new Blob(chunks, { type: "application/octet-stream" }),
        bytes = await blob.arrayBuffer();
      if (id !== serial) return;
      clearTimeout(timer);
      $("a").href = URL.createObjectURL(blob);
      $("a").download = name(path);
      $("a").hidden = false;
      const frame = document.createElement("iframe");
      frame.title = "文档内容";
      frame.src = "/__docs/view.html";
      frame.onload = () => {
        if (id === serial)
          frame.contentWindow.postMessage(
            { bytes, ext: path.split(".").pop().toLowerCase() },
            location.origin,
            [bytes],
          );
      };
      stage.replaceChildren(frame);
    } catch (e) {
      if (id === serial)
        note(stage, e.name === "AbortError" ? "读取超时" : e.message);
    }
  }
  const toggle = $("#toggle");
  let drag = null,
    moved = false;
  function position(x, y) {
    host.style.left =
      Math.max(0, Math.min(innerWidth - toggle.offsetWidth, x)) + "px";
    host.style.top =
      Math.max(0, Math.min(innerHeight - toggle.offsetHeight, y)) + "px";
    host.style.right = "auto";
  }
  toggle.title = "打开文档预览 · 可拖动位置";
  toggle.onpointerdown = (e) => {
    if (e.button !== 0) return;
    const rect = toggle.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top };
    moved = false;
    toggle.setPointerCapture(e.pointerId);
  };
  toggle.onpointermove = (e) => {
    if (!drag) return;
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y;
    if (!moved && Math.hypot(x, y) < 6) return;
    moved = true;
    position(drag.left + x, drag.top + y);
  };
  toggle.onlostpointercapture = () => (drag = null);
  toggle.onclick = (e) => {
    if (!moved || !e.detail) browse(root || active, dir);
  };
  window.addEventListener("resize", () => {
    host.style.left = "";
    host.style.top = "";
    host.style.right = "";
  });
  $("#files").onclick = () => browse(root, dir);
  $("#close").onclick = () => reset(false);
  $("#up").onclick = () => browse(root, parent(dir));
  $("#max").onclick = (e) => {
    e.target.textContent = box.classList.toggle("big") ? "还原" : "展开";
  };
  select.onchange = () => browse(select.value);
  $("input").oninput = (e) =>
    list
      .querySelectorAll("button")
      .forEach(
        (b) =>
          (b.hidden = !b.textContent
            .toLowerCase()
            .includes(e.target.value.toLowerCase())),
      );
  window.addEventListener(
    "keydown",
    (e) => {
      if (!box.hidden && e.key === "Escape") {
        reset(false);
        e.stopImmediatePropagation();
      }
    },
    true,
  );
  window.addEventListener("message", (e) => {
    if (
      e.origin === location.origin &&
      e.source === $("iframe")?.contentWindow &&
      e.data === "close"
    )
      reset(false);
  });
  window.fetch = async function (...args) {
    const response = await raw(...args);
    try {
      const u = new URL(response.url);
      if (
        u.origin === location.origin &&
        response.ok &&
        u.pathname.startsWith("/api/fs/")
      ) {
        const project = u.searchParams.get("location[directory]");
        if (project && project.startsWith("/")) {
          active = project;
          if (
            u.pathname.startsWith(read) &&
            performance.now() - clicked < 3500
          ) {
            const path = decodeURIComponent(u.pathname.slice(read.length));
            if (box.hidden || path !== last || root !== project)
              open(project, path);
          }
        }
      }
    } catch {}
    return response;
  };
  let clicked = -10000;
  for (const ev of ["pointerdown", "keydown"])
    window.addEventListener(ev, () => (clicked = performance.now()), true);
  document.addEventListener("DOMContentLoaded", () =>
    document.documentElement.append(host),
  );
})();
