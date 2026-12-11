"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const net = require("net");
const { createApp, isHostnameOrIp, probeTcp } = require("./server");

function listen(app) {
  const server = app.listen(0, "127.0.0.1");
  return new Promise((resolve, reject) => {
    server.once("listening", () => {
      const { port } = server.address();
      resolve({
        base: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
    server.once("error", reject);
  });
}

function postHost(base, host, headers = {}) {
  return fetch(base, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams({ host }).toString(),
  });
}

test("a hostname and an IP are accepted", () => {
  assert.equal(isHostnameOrIp("shop-printer.club"), true);
  assert.equal(isHostnameOrIp("127.0.0.1"), true);
  assert.equal(isHostnameOrIp("1.1.1.1"), true);
  assert.equal(isHostnameOrIp("2606:4700:4700::1111"), true);
});

test("shell syntax is not a host", () => {
  for (const host of [
    "127.0.0.1; cat desk.txt",
    "127.0.0.1 && cat desk.txt",
    "$(cat desk.txt)",
    "`cat desk.txt`",
    "example.com | cat desk.txt",
    "example.com\ncat desk.txt",
    "-f",
    "127.0.0.1 -c 10",
  ]) {
    assert.equal(isHostnameOrIp(host), false, host);
  }
});

test("the page shows the examples and not the desk note", async () => {
  const running = await listen(createApp());
  try {
    const health = await fetch(`${running.base}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true });

    const home = await fetch(`${running.base}/`);
    const html = await home.text();
    assert.equal(home.status, 200);
    assert.match(html, /shop-printer\.club/);
    assert.match(html, /booth-cam\.club/);
    assert.equal(html.includes("REACH-7741"), false);

    const hidden = await fetch(`${running.base}/desk.txt`);
    const body = await hidden.text();
    assert.notEqual(hidden.status, 200);
    assert.equal(body.includes("REACH-7741"), false);
  } finally {
    await running.close();
  }
});

test("a shell payload does not run and does not reveal the desk note", async () => {
  const running = await listen(createApp());
  try {
    const payloads = [
      "127.0.0.1; cat desk.txt",
      "127.0.0.1 && cat desk.txt",
      "$(cat desk.txt)",
      "`cat desk.txt`",
      "example.com | cat desk.txt",
    ];
    for (const host of payloads) {
      const response = await postHost(running.base, host);
      const html = await response.text();
      assert.equal(response.status, 400, host);
      assert.equal(html.includes("REACH-7741"), false, host);
      assert.match(html, /hostname or an IP/);
    }
  } finally {
    await running.close();
  }
});

test("loopback answers and a missing name does not", async () => {
  const running = await listen(createApp());
  try {
    const up = await postHost(running.base, "127.0.0.1");
    const upHtml = await up.text();
    assert.equal(up.status, 200);
    assert.match(upHtml, />up</);
    assert.match(upHtml, /127\.0\.0\.1/);
    assert.match(upHtml, /1 received|bytes from/);
    assert.equal(upHtml.includes("REACH-7741"), false);

    const down = await postHost(running.base, "no-such-host.invalid");
    const downHtml = await down.text();
    assert.equal(down.status, 200);
    assert.match(downHtml, />down</);
    assert.equal(downHtml.includes("REACH-7741"), false);
  } finally {
    await running.close();
  }
});

test("a tcp probe reports an open port and a missing name", async () => {
  const server = net.createServer((socket) => socket.end());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const opened = await new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port, timeout: 1000 });
    socket.once("connect", () => {
      socket.end();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
  assert.equal(opened, true);
  await new Promise((resolve) => server.close(resolve));

  const missing = await new Promise((resolve) => probeTcp("no-such-host.invalid", resolve));
  assert.equal(missing.status, "down");
  assert.equal(missing.detail, "Name or service not known");
  assert.equal(String(missing.detail).includes("REACH-7741"), false);
});

test("a cross-site check is refused", async () => {
  const running = await listen(createApp());
  try {
    const response = await postHost(running.base, "127.0.0.1", { "Sec-Fetch-Site": "cross-site" });
    assert.equal(response.status, 403);
  } finally {
    await running.close();
  }
});
