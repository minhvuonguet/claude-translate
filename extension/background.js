// Service worker: nhận yêu cầu từ trang/popup, chuẩn bị prompt + ảnh, chuyển cho
// native host (host/host.py), host gọi Claude Code trên máy.
importScripts("langs.js");
const HOST = "com.agenthub.claude_translate";
const DEFAULTS = {
  target: "Vietnamese",
  textModel: "sonnet", pageModel: "haiku", imageModel: "sonnet", showButton: true,
};
const IDLE_MS = 5 * 60 * 1000;
// Ngôn ngữ chọn ngay trên khung dịch được ưu tiên hơn mặc định trong popup.
async function settings(target) {
  const s = await chrome.storage.sync.get(DEFAULTS);
  if (Object.hasOwn(CLAUDE_LANGS, target ?? "")) s.target = target;
  return s;
}

/* ---------- native host ---------- */
let native = null, nextId = 1, idleTimer;
const pending = new Map();

function touch() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (pending.size) return touch();
    native?.disconnect();
    native = null;
  }, IDLE_MS);
}

function host() {
  touch();
  if (native) return native;
  const port = chrome.runtime.connectNative(HOST);
  native = port;
  port.onMessage.addListener((m) => {
    const job = pending.get(m.id);
    if (!job) return;
    if (m.type === "delta") return job.onDelta?.(m.text);
    pending.delete(m.id);
    if (m.type === "done") job.resolve(m.text);
    else job.reject(new Error(m.message));
  });
  port.onDisconnect.addListener(() => {
    const why = chrome.runtime.lastError?.message || "";
    if (native === port) native = null;
    const msg = /not found|forbidden/i.test(why)
      ? "Chưa cài cầu nối tới Claude: chạy install.sh trong thư mục claude-translate rồi thử lại."
      : "Mất kết nối tới cầu nối Claude. " + why;
    for (const job of pending.values()) job.reject(new Error(msg));
    pending.clear();
  });
  return port;
}

function ask(payload, { onDelta, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("Đã huỷ"));
    const id = nextId++;
    pending.set(id, { resolve, reject, onDelta });
    signal?.addEventListener("abort", () => {
      if (!pending.delete(id)) return;
      native?.postMessage({ id, type: "cancel" });
      reject(new Error("Đã huỷ"));
    });
    host().postMessage({ type: "translate", ...payload, id });
  });
}

/* ---------- prompt ---------- */
const textPrompt = (text, s) =>
  `Translate the source text into ${s.target}, whatever language it is written in. The output must be in ${s.target}; ` +
  `if the text is already entirely in ${s.target}, repeat it unchanged. ` +
  `Keep line breaks. Output only the translation.\n<source>\n${text}\n</source>`;

const pagePrompt = (items, s) =>
  `Translate every item of this web page into ${s.target}. Items start with a marker line like [[1]]. ` +
  `Output every item, in the same order, as its marker line followed by its translation. ` +
  `Some items contain numbered tags like <1>...</1> marking inline elements: keep every tag exactly once, ` +
  `in the same order, and spread the translated sentence over them so that it reads naturally in sequence, ` +
  `spaces included. Never add other tags. Never skip an item or leave it in another language. Items already in ${s.target} are repeated unchanged.\n` +
  `<source>\n${items.map((t, i) => `[[${i + 1}]]\n${t}`).join("\n")}\n</source>`;

const imagePrompt = (w, h, s) =>
  `This image is ${w}x${h} pixels. Find all readable text in it and translate it into ${s.target}. ` +
  `Group lines that belong together (a paragraph, a speech bubble, a label, a button) into one entry; ` +
  `keep separate things separate. Output only entries in exactly this form, in reading order, with raw unescaped text:\n` +
  `<entry box="x1,y1,x2,y2"><src>original text</src><out>translation</out></entry>\n` +
  `box is the tight bounding box of the original text in absolute pixels, origin top left. ` +
  `Every <out> must be in ${s.target}, never in any other language. Skip text that is already in ${s.target}, ` +
  `watermarks, and text that needs no translation (bare numbers, logos). ` +
  `If there is nothing to translate, output only NONE.`;

function parseItems(out, count) {
  const parts = out.split(/^[ \t]*\[\[(\d+)\]\][ \t]*\n?/m);
  const result = new Array(count).fill(null);
  for (let i = 1; i < parts.length; i += 2) {
    const n = Number(parts[i]) - 1;
    if (n >= 0 && n < count) result[n] = parts[i + 1].replace(/\s*(<\/source>\s*)?$/, "");
  }
  return result;
}

// Đọc từng mục riêng: một mục hỏng không làm mất cả ảnh. Trả null nếu câu trả lời sai dạng hoàn toàn.
function parseBoxes(out) {
  const entries = [...out.matchAll(/<entry\s+box=["'[(\s]*([^"'>]*)[^>]*>([\s\S]*?)(?=<\/entry>|<entry\s|$)/g)];
  if (!entries.length) return !out.trim() || /^\W*NONE\b/.test(out) ? [] : null;
  const list = [];
  for (const [, coords, body] of entries) {
    const box = (coords.match(/-?\d+(\.\d+)?/g) || []).map(Number);
    const src = body.match(/<src>([\s\S]*?)<\/src>/)?.[1].trim() ?? "";
    const text = body.match(/<out>([\s\S]*?)<\/out>/)?.[1].trim();
    if (box.length === 4 && text && text !== src) list.push({ box, src, text });
  }
  return list;
}

async function askBoxes(payload, signal) {
  let out;
  for (let i = 0; i < 2; i++) {
    out = await ask(payload, { signal });
    const boxes = parseBoxes(out);
    if (boxes) return boxes;
  }
  throw new Error("Claude không dịch được ảnh này, trả lời: “" + out.trim().slice(0, 200) + "”");
}

/* ---------- ảnh ---------- */
// Giữ ảnh dưới ngưỡng Claude tự thu nhỏ, để toạ độ trả về khớp ảnh đã gửi.
const MAX_EDGE = 1540, MAX_AREA = 1_100_000;

async function toBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// Lấy màu nền và màu chữ gốc để bản dịch hoà vào ảnh.
function colorsFor(ctx, W, H, [x1, y1, x2, y2]) {
  const x = Math.max(0, Math.floor(x1) - 2), y = Math.max(0, Math.floor(y1) - 2);
  const w = Math.min(W, Math.ceil(x2) + 2) - x, h = Math.min(H, Math.ceil(y2) + 2) - y;
  const { data } = ctx.getImageData(x, y, w, h);
  const edge = [[], [], []];
  const add = (px, py) => { const o = (py * w + px) * 4; for (let c = 0; c < 3; c++) edge[c].push(data[o + c]); };
  for (let i = 0; i < w; i++) { add(i, 0); add(i, h - 1); }
  for (let i = 0; i < h; i++) { add(0, i); add(w - 1, i); }
  const bg = edge.map((a) => a.sort((p, q) => p - q)[a.length >> 1]);
  const far = [];
  const step = Math.max(1, Math.floor((w * h) / 6000));
  for (let i = 0; i < w * h; i += step) {
    const p = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
    far.push([Math.hypot(p[0] - bg[0], p[1] - bg[1], p[2] - bg[2]), p]);
  }
  far.sort((a, b) => b[0] - a[0]);
  const top = far.slice(0, Math.max(1, Math.floor(far.length * 0.04)));
  let fg = [0, 1, 2].map((c) => Math.round(top.reduce((s, t) => s + t[1][c], 0) / top.length));
  const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  if (Math.abs(lum(fg) - lum(bg)) < 90) fg = lum(bg) > 128 ? [17, 17, 17] : [255, 255, 255];
  return { bg: `rgb(${bg})`, fg: `rgb(${fg})` };
}

async function translateSlice(bitmap, slice, s, signal) {
  const { top, height } = slice, W = bitmap.width;
  let k = Math.min(1, MAX_EDGE / Math.max(W, height), Math.sqrt(MAX_AREA / (W * height)));
  if (Math.max(W, height) < 750) k = 2;       // ảnh nhỏ: phóng to cho dễ đọc
  const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(height * k));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, top, W, height, 0, 0, w, h);
  let blob = await canvas.convertToBlob({ type: "image/png" });
  if (blob.size > 3_000_000) blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
  const found = await askBoxes({
    model: s.imageModel, text: imagePrompt(w, h, s),
    image: { media_type: blob.type, data: await toBase64(blob) },
  }, signal);
  const boxes = [];
  for (const b of found) {
    const box = b.box.map((v, i) => Math.min(Math.max(v, 0), i % 2 ? h : w));
    if (box[2] - box[0] < 2 || box[3] - box[1] < 2) continue;
    const mid = top + (box[1] + box[3]) / 2 / k;
    if (mid < slice.from || mid > slice.to) continue;   // phần chồng lấn thuộc lát kế bên
    boxes.push({
      // toạ độ theo tỉ lệ 0..1 của ảnh gốc
      box: [box[0] / w, (top + box[1] / k) / bitmap.height, box[2] / w, (top + box[3] / k) / bitmap.height],
      src: b.src, text: b.text, ...colorsFor(ctx, w, h, box),
    });
  }
  return boxes;
}

async function translateBitmap(bitmap, s, signal) {
  // Ảnh rất dài (webtoon, ảnh chụp cả trang) cắt thành lát, nếu không chữ sẽ bị thu nhỏ mất.
  const { width: W, height: H } = bitmap;
  const slices = [];
  if (H <= W * 2.2 || H <= 1600) slices.push({ top: 0, height: H, from: 0, to: H });
  else {
    const step = Math.max(Math.round(W * 1.4), 900), lap = Math.round(step * 0.12);
    for (let y = 0; y < H; y += step) {
      const top = Math.max(0, y - lap), to = Math.min(H, y + step);
      slices.push({ top, height: Math.min(H, to + lap) - top, from: y, to });
    }
    if (slices.length > 24) throw new Error("Ảnh quá dài. Hãy dùng “Dịch vùng màn hình”.");
  }
  const results = new Array(slices.length);
  let next = 0;
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (next < slices.length) { const i = next++; results[i] = await translateSlice(bitmap, slices[i], s, signal); }
  }));
  return results.flat();
}

async function loadImage(url) {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return createImageBitmap(await res.blob());
}

async function captureRect(tab, { x, y, w, h, vw }) {
  if (!tab.active) throw new Error("Hãy để tab này ở phía trước rồi thử lại.");
  const shot = await loadImage(await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }));
  const k = shot.width / vw;
  const sx = Math.max(0, Math.round(x * k)), sy = Math.max(0, Math.round(y * k));
  return createImageBitmap(shot, sx, sy,
    Math.max(1, Math.min(Math.round(w * k), shot.width - sx)),
    Math.max(1, Math.min(Math.round(h * k), shot.height - sy)));
}

/* ---------- yêu cầu từ trang / popup ---------- */
const handlers = {
  async text(m, ctx) {
    const s = await settings(m.target);
    return ask({ model: s.textModel, text: textPrompt(m.text, s) }, ctx);
  },
  async page(m, { signal }) {
    const s = await settings(m.target);
    const out = await ask({ model: s.pageModel, text: pagePrompt(m.items, s) }, { signal });
    return parseItems(out, m.items.length);
  },
  async image(m, { signal }) {
    let bitmap;
    try { bitmap = await loadImage(m.url); } catch { return { needCapture: true }; }
    return { boxes: await translateBitmap(bitmap, await settings(m.target), signal) };
  },
  async capture(m, { signal, tab, onDelta }) {
    const bitmap = await captureRect(await chrome.tabs.get(tab.id), m.rect);
    onDelta("captured");      // trang hiện lại giao diện đã giấu
    return { boxes: await translateBitmap(bitmap, await settings(m.target), signal) };
  },
  ping() {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      host().postMessage({ id, type: "ping" });
    });
  },
};

chrome.runtime.onConnect.addListener((port) => {
  const abort = new AbortController();
  let open = true;
  const post = (m) => { if (open) port.postMessage(m); };
  port.onDisconnect.addListener(() => { open = false; abort.abort(); });
  port.onMessage.addListener(async (m) => {
    if (!Object.hasOwn(handlers, m.type)) return;
    try {
      const result = await handlers[m.type](m, {
        signal: abort.signal, tab: port.sender.tab,
        onDelta: (text) => post({ type: "delta", text }),
      });
      post({ type: "done", result });
    } catch (e) {
      post({ type: "error", message: e.message });
    }
  });
});

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.type === "warm") {
    settings().then((s) => host().postMessage({ type: "warm", model: s.textModel }));
  } else if (m.type === "command") {   // từ popup
    toTab(m.tabId, m.message).then(() => reply({ ok: true }), (e) => reply({ error: e.message }));
    return true;
  }
});

/* ---------- menu chuột phải + phím tắt ---------- */
async function toTab(tabId, message, frameId = 0) {
  try {
    await chrome.tabs.sendMessage(tabId, message, { frameId });
  } catch {
    // Tab mở từ trước khi cài extension: chèn script rồi gửi lại.
    try {
      await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, files: ["langs.js", "content.js"] });
      await chrome.tabs.sendMessage(tabId, message, { frameId });
    } catch {
      throw new Error("Chrome không cho extension chạy trên trang này.");
    }
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    const add = (id, title, contexts) => chrome.contextMenus.create({ id, title, contexts });
    add("selection", "Dịch đoạn đã chọn", ["selection"]);
    add("image", "Dịch chữ trong ảnh này", ["image"]);
    add("page", "Dịch cả trang / hiện bản gốc", ["page", "selection", "link", "image"]);
    add("region", "Dịch vùng màn hình…", ["page", "selection", "link", "image", "video"]);
  });
});

const quiet = (p) => p.catch((e) => console.warn(e.message));
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;
  const inFrame = info.menuItemId === "selection" || info.menuItemId === "image";
  quiet(toTab(tab.id, { type: info.menuItemId, text: info.selectionText, url: info.srcUrl },
    inFrame ? info.frameId : 0));
});
chrome.commands.onCommand.addListener((command, tab) => {
  if (tab?.id) quiet(toTab(tab.id, { type: command }));
});
