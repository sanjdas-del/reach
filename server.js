"use strict";

const express = require("express");
const { execFile } = require("child_process");
const net = require("net");
const path = require("path");

const recent = [
  { host: "shop-printer.club", status: "up", detail: "1 packet, 12 ms" },
  { host: "booth-cam.club", status: "down", detail: "no reply" },
];

function isHostnameOrIp(value) {
  if (typeof value !== "string") return false;
  const host = value.trim();
  if (!host || host.length > 253 || host.startsWith("-")) return false;
  if (net.isIP(host)) return true;
  if (!/^[A-Za-z0-9.-]+$/.test(host)) return false;
  return host.split(".").every((label) =>
    label.length >= 1 &&
    label.length <= 63 &&
    /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label)
  );
}

function pingDenied(err, stderr) {
  const code = err && err.code;
  const text = `${stderr || ""} ${(err && err.message) || ""}`;
  return code === "EPERM" || code === "ENOENT" || /EPERM|ENOENT|operation not permitted/i.test(text);
}

function probeTcp(host, done) {
  const started = Date.now();
  const ports = [443, 80];
  let nameError = false;

  const tryPort = (index) => {
    if (index >= ports.length) {
      done({ status: "down", detail: nameError ? "Name or service not known" : "no reply" });
      return;
    }
    const port = ports[index];
    const options = { host, port, timeout: 3000 };
    const family = net.isIP(host);
    if (family) options.family = family;
    const socket = net.connect(options);
    let finished = false;
    const stop = (ok, err) => {
      if (finished) return;
      finished = true;
      socket.destroy();
      if (ok) {
        done({ status: "up", detail: `tcp ${port} open, ${Date.now() - started} ms` });
        return;
      }
      if (err && (err.code === "ENOTFOUND" || err.code === "EAI_AGAIN")) nameError = true;
      tryPort(index + 1);
    };
    socket.once("connect", () => stop(true));
    socket.once("timeout", () => stop(false));
    socket.once("error", (err) => stop(false, err));
  };

  tryPort(0);
}

function checkHost(host, done) {
  let settled = false;
  const finish = (result) => {
    if (settled) return;
    settled = true;
    done(result);
  };
  let child;
  try {
    child = execFile("ping", ["-c", "1", "-W", "2", host], { timeout: 4000 }, (err, stdout, stderr) => {
      if (pingDenied(err, stderr)) {
        probeTcp(host, finish);
        return;
      }
      finish({
        status: err ? "down" : "up",
        detail: String(stdout || stderr || (err && err.message) || "no reply").slice(0, 800),
      });
    });
  } catch (err) {
    if (pingDenied(err, "")) probeTcp(host, finish);
    else finish({ status: "down", detail: "no reply" });
    return;
  }
  child.on("error", (err) => {
    if (pingDenied(err, "")) probeTcp(host, finish);
    else finish({ status: "down", detail: "no reply" });
  });
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function page(error, result) {
  const rows = recent
    .map(
      (row) => `<tr><td>${escapeHtml(row.host)}</td><td>${escapeHtml(row.status)}</td><td>${escapeHtml(row.detail)}</td></tr>`
    )
    .join("");
  const card = result
    ? `<article class="card"><p class="status">${escapeHtml(result.status)}</p><h2>${escapeHtml(result.host)}</h2><pre>${escapeHtml(result.detail)}</pre></article>`
    : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Reach</title>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <div class="shell">
    <header class="top">
      <a class="brand" href="/"><span class="mark">Rh</span><span><strong>Reach</strong><em>Is the host up?</em></span></a>
    </header>
    <main>
      <section class="hero">
        <h1>One host. One reply.</h1>
        <p class="lede">Reach pings a club host and keeps the reply. No account.</p>
      </section>
      <form method="post" action="/" class="stack">
        <label><span>Host</span><input name="host" placeholder="shop-printer.club" required maxlength="253"></label>
        <button type="submit">Check</button>
      </form>
      ${error ? `<p class="flash">${escapeHtml(error)}</p>` : ""}
      ${card}
      <h2 class="section">Recent checks</h2>
      <table>
        <thead><tr><th>Host</th><th>Status</th><th>Reply</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </main>
    <footer>Reach is unofficial. It only pings what you type.</footer>
  </div>
</body>
</html>`;
}

function createApp() {
  const app = express();
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self'; img-src 'self'; form-action 'self'; base-uri 'self'; frame-ancestors 'none'"
    );
    next();
  });

  app.use((req, res, next) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
    const site = req.get("Sec-Fetch-Site");
    if (site && site !== "same-origin" && site !== "none") {
      return res.status(403).type("html").send(page("Cross-site checks are refused.", null));
    }
    return next();
  });

  app.use(express.urlencoded({ extended: false, limit: "8kb" }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/favicon.ico", (_req, res) => {
    res.type("image/svg+xml").sendFile(path.join(__dirname, "public", "favicon.svg"));
  });

  app.get("/", (_req, res) => {
    res.type("html").send(page(null, null));
  });

  app.post("/", (req, res) => {
    const host = String((req.body && req.body.host) || "").trim();
    if (!isHostnameOrIp(host)) {
      return res.status(400).type("html").send(page("Enter a hostname or an IP address.", null));
    }
    checkHost(host, (result) => {
      if (res.headersSent) return;
      res.type("html").send(page(null, { host, status: result.status, detail: result.detail }));
    });
  });

  app.use(express.static(path.join(__dirname, "public")));

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  createApp().listen(port, "0.0.0.0", () => {
    console.log(`Reach listening on ${port}`);
  });
}

module.exports = { createApp, isHostnameOrIp, probeTcp };
