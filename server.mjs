import http from "node:http";
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const base = fileURLToPath(new URL("./dist/", import.meta.url));
const host = process.env.BIND || "127.0.0.1",
  port = 49375;
const up = process.env.UPSTREAM || "127.0.0.1",
  target = up + ":49374";
const types = {
  html: "text/html; charset=utf-8",
  js: "text/javascript",
  mjs: "text/javascript",
  wasm: "application/wasm",
  bcmap: "application/octet-stream",
  ttf: "font/ttf",
  pfb: "application/octet-stream",
  bin: "application/octet-stream",
};
function allowed(r) {
  return (
    r.headers.host === host + ":" + port &&
    r.url.startsWith("/") &&
    !r.url.startsWith("//") &&
    (!r.headers.origin || r.headers.origin === "http://" + r.headers.host)
  );
}
function headers(r) {
  const h = { ...r.headers, host: target };
  if (h.origin) h.origin = "http://" + target;
  if (h.referer) delete h.referer;
  return h;
}
function checkLogin(auth) {
  return new Promise((resolve) => {
    if (!auth) return resolve(401);
    const req = http.get(
      {
        host: up,
        port: 49374,
        path: "/api/info",
        headers: { authorization: auth },
      },
      (resp) => {
        resp.resume();
        resolve(resp.statusCode === 200 ? 200 : 401);
      },
    );
    req.setTimeout(5000, () => req.destroy());
    req.on("error", () => resolve(502));
  });
}
const app = http.createServer(async (r, s) => {
  if (!allowed(r)) return s.writeHead(403).end();
  const url = r.url.split("?")[0];
  if (url.startsWith("/__docs/")) {
    const rel = url.slice(8),
      type = types[path.extname(rel).slice(1)];
    if (!type || !/^[\w.-]+(?:\/[\w.-]+)*$/.test(rel) || rel.includes(".."))
      return s.writeHead(404).end();
    const file = path.join(base, rel);
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile())
      return s.writeHead(404).end();
    s.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src http://" +
        r.headers.host +
        "/__docs/ blob:; worker-src 'self' blob:; img-src blob: data:; font-src blob: data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
    );
    s.writeHead(200, {
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache",
    });
    return fs
      .createReadStream(file)
      .on("error", () => s.destroy())
      .pipe(s);
  }
  const h = headers(r);
  const doc =
    r.method === "GET" &&
    !url.startsWith("/api/") &&
    r.headers.accept?.includes("text/html");
  if (doc) {
    const code = await checkLogin(r.headers.authorization);
    if (code !== 200)
      return s
        .writeHead(
          code,
          code === 401
            ? { "WWW-Authenticate": 'Basic realm="Secure Area"' }
            : {},
        )
        .end();
  }
  if (doc) {
    h["accept-encoding"] = "identity";
    delete h["if-none-match"];
    delete h["if-modified-since"];
  }
  const q = http.request(
    { host: up, port: 49374, path: r.url, method: r.method, headers: h },
    (u) => {
      u.on("error", () => s.destroy());
      if (
        !doc ||
        u.statusCode !== 200 ||
        !u.headers["content-type"]?.startsWith("text/html") ||
        u.headers["content-encoding"]
      ) {
        s.writeHead(u.statusCode, u.headers);
        return u.pipe(s);
      }
      let html = "";
      u.setEncoding("utf8").on("data", (d) => {
        html += d;
        if (html.length > 2000000) u.destroy(Error("html limit"));
      });
      u.on("end", () => {
        const out = { ...u.headers, "cache-control": "no-store" };
        for (const k of ["content-length", "etag", "transfer-encoding"])
          delete out[k];
        s.writeHead(200, out);
        s.end(
          html.includes("boot.js?")
            ? html.replace(
                "<script",
                '<script src="/__docs/hook.js"></script><script',
              )
            : html,
        );
      });
    },
  );
  q.on("error", () => (s.headersSent ? s.destroy() : s.writeHead(502).end()));
  s.on("close", () => q.destroy());
  r.pipe(q);
});
app.on("upgrade", (r, s, head) => {
  if (!allowed(r) || r.headers.upgrade?.toLowerCase() !== "websocket")
    return s.destroy();
  const dest = net.connect(49374, up, () => {
    dest.write(
      "GET " +
        r.url +
        " HTTP/1.1\r\n" +
        Object.entries(headers(r))
          .map(([k, v]) => k + ": " + v)
          .join("\r\n") +
        "\r\n\r\n",
    );
    dest.write(head);
    dest.pipe(s);
    s.pipe(dest);
  });
  s.on("error", () => dest.destroy()).on("close", () => dest.destroy());
  dest.on("error", () => s.destroy()).on("close", () => s.destroy());
});
app.listen(port, host);
