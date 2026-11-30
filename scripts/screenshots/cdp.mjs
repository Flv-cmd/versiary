// Minimal Chrome DevTools Protocol client for driving the Versiary WebView2 window.
import { writeFileSync } from "node:fs";

export async function connect(port = 9333) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find((t) => t.type === "page" && t.url.startsWith("http://tauri.localhost")) ?? list.find((t) => t.type === "page");
  if (!page) throw new Error("no page target");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { ok, bad } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? bad(new Error(JSON.stringify(msg.error))) : ok(msg.result);
    }
  };
  const send = (method, params = {}) =>
    new Promise((ok, bad) => { const i = ++id; pending.set(i, { ok, bad }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const invoke = (cmd, args = {}) => ev(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(cmd)}, ${JSON.stringify(args)})`);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const viewport = (width, height, deviceScaleFactor = 2) =>
    send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor, mobile: false });
  const shot = async (file, clip) => {
    const r = await send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
    writeFileSync(file, Buffer.from(r.data, "base64"));
    return file;
  };
  // Click the first visible element whose text matches (exact, then substring) within an optional CSS scope.
  const clickText = (text, scope = "body", tags = "button,a,[role=button],li,div,span") =>
    ev(`(() => {
      const els = [...document.querySelector(${JSON.stringify(scope)}).querySelectorAll(${JSON.stringify(tags)})]
        .filter(e => e.offsetParent !== null);
      const t = ${JSON.stringify(text)};
      const el = els.find(e => e.textContent.trim() === t) || els.find(e => e.textContent.trim().includes(t));
      if (!el) throw new Error('not found: ' + t);
      el.click(); return el.tagName + ' ' + el.className;
    })()`);
  const click = (selector) => ev(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) throw new Error('no ' + ${JSON.stringify(selector)}); e.click(); return true; })()`);
  return { send, ev, invoke, wait, viewport, shot, clickText, click, close: () => ws.close() };
}
