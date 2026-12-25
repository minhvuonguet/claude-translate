(() => {
  if (window.__claudeTranslate) return;
  window.__claudeTranslate = true;

  /* ---------- giao diện (shadow DOM, không đụng CSS của trang) ---------- */
  const hostEl = document.createElement("claude-translate");
  hostEl.style.cssText = "all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647";
  const root = hostEl.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet();      // không bị CSP của trang chặn như thẻ <style>
  sheet.replaceSync(`
    * { box-sizing: border-box }
    .ui { font: 14px/1.5 -apple-system, "Segoe UI", system-ui, sans-serif; color: #1f1e1c; background: #fff;
      border: 1px solid #0002; border-radius: 10px; box-shadow: 0 6px 24px #0003; position: fixed }
    button { font: inherit; color: inherit; background: none; border: 0; border-radius: 6px; padding: 3px 8px; cursor: pointer }
    button:hover { background: #8882 }
    button:focus-visible { outline: 2px solid #c15f3c }
    select { font: inherit; color: inherit; background: transparent; border: 1px solid #8886; border-radius: 6px; padding: 2px 4px; max-width: 170px }
    option { color: #1f1e1c; background: #fff }
    .bar select { margin-right: auto }
    .src { padding: 10px 14px 8px; border-bottom: 1px solid #8884; opacity: .75; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 30vh; flex-shrink: 0; user-select: text }
    .side { width: 300px; max-height: min(70vh, 560px); display: flex; flex-direction: column }
    .side .bar { justify-content: flex-start }
    .side ol { list-style: none; margin: 0; padding: 0 6px 6px; overflow: auto }
    .side li { padding: 6px 8px; border-radius: 6px; user-select: text }
    .side li:hover { background: #8882 }
    .side li div:first-child { opacity: .7; font-size: 13px }
    .side li div { overflow-wrap: anywhere }
    .layer.both .box { visibility: hidden }
    .layer.both .box.hit { visibility: visible }
    .tools select { max-width: 112px }
    .grab { cursor: grab; touch-action: none; user-select: none }
    .grab.moving, .grab.moving * { cursor: grabbing }
    .grip { opacity: .5; padding: 0 5px; font-size: 13px; line-height: 1 }
    .go { background: #b05232; color: #fff; font-size: 13px }
    .bubble { width: 380px; max-width: calc(100vw - 16px); display: flex; flex-direction: column; max-height: min(420px, 70vh) }
    .bubble .text { padding: 12px 14px 4px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text }
    .bar { display: flex; align-items: center; justify-content: flex-end; gap: 2px; padding: 4px 6px; font-size: 12px }
    .pill { right: 16px; bottom: 16px; display: flex; align-items: center; gap: 4px; padding: 5px 8px 5px 14px; font-size: 13px; max-width: calc(100vw - 32px) }
    .err { color: #b3261e }
    .wait { opacity: .7 }
    .layer { position: fixed; pointer-events: none }
    .layer.busy { background: #c15f3c22; outline: 2px solid #c15f3c }
    .layer .box { position: absolute; display: flex; align-items: center; justify-content: center; text-align: center;
      font-family: -apple-system, "Segoe UI", system-ui, sans-serif; line-height: 1.2; overflow-wrap: break-word;
      border-radius: 3px; pointer-events: auto; user-select: text; white-space: pre-wrap }
    .layer .tools { position: absolute; top: 6px; right: 6px; display: flex; align-items: center; pointer-events: auto; font-size: 12px; padding: 2px 4px }
    .layer.off .box { display: none }
    .pick { position: fixed; inset: 0; cursor: crosshair; background: #0003 }
    .pick div { position: absolute; outline: 2px solid #c15f3c; background: #fff3 }
    .pick p { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); margin: 0; padding: 6px 14px }
    @media (prefers-color-scheme: dark) {
      .ui { background: #2a2927; color: #f3f1ec; border-color: #fff2 }
      .go { background: #b05232; color: #fff }
      .err { color: #ff9a8f }
    }`);
  root.adoptedStyleSheets = [sheet];
  const mount = () => { if (!hostEl.isConnected) document.documentElement.append(hostEl); };

  function el(tag, cls, text, parent) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    parent?.append(e);
    return e;
  }
  // Chỉ nhận click thật của người dùng, không nhận click do script trang tạo ra.
  function button(label, parent, fn, title) {
    const b = el("button", "", label, parent);
    if (title) { b.title = title; b.setAttribute("aria-label", title); }
    b.addEventListener("click", (e) => { e.stopPropagation(); if (e.isTrusted) fn(b); });
    return b;
  }
  // Kéo `box` bằng cách nắm bất kỳ chỗ nào trên `bar` (cả nút; nhấc chuột sau khi kéo không tính là bấm).
  function draggable(box, bar = box) {
    const grip = el("span", "grip", "⠿");
    grip.title = "Kéo để di chuyển";
    bar.prepend(grip);
    bar.classList.add("grab");
    let dx = 0, dy = 0, from, moved = false;
    bar.addEventListener("pointerdown", (e) => {
      moved = false;
      if (e.button !== 0 || e.target.closest("select")) return;
      const r = box.getBoundingClientRect();
      from = { x: e.clientX, y: e.clientY, dx, dy, r };
      // Nghe trên cả cửa sổ: chuột đi nhanh ra khỏi thanh vẫn bám theo.
      addEventListener("pointermove", move, true);
      addEventListener("pointerup", end, true);
      addEventListener("pointercancel", end, true);
    });
    bar.addEventListener("mousedown", (e) => { if (!e.target.closest("select")) e.preventDefault(); });  // không bôi đen chữ của trang
    function move(e) {
      let mx = e.clientX - from.x, my = e.clientY - from.y;
      if (!moved) {
        if (Math.hypot(mx, my) < 4) return;
        moved = true;
        bar.setPointerCapture(e.pointerId);
        bar.classList.add("moving");
      }
      // Không cho kéo ra ngoài cửa sổ.
      const { r } = from, clamp = (v, lo, hi) => Math.max(Math.min(lo, 0), Math.min(v, Math.max(hi, 0)));
      mx = clamp(mx, 4 - r.left, innerWidth - 4 - r.right);
      my = clamp(my, 4 - r.top, innerHeight - 4 - r.bottom);
      dx = from.dx + mx; dy = from.dy + my;
      box.style.transform = `translate(${dx}px, ${dy}px)`;
    }
    function end() {
      bar.classList.remove("moving");
      removeEventListener("pointermove", move, true);
      removeEventListener("pointerup", end, true);
      removeEventListener("pointercancel", end, true);
    }
    bar.addEventListener("click", (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  }
  function copyButton(parent, getText) {
    button("Chép", parent, async (b) => {
      try { await navigator.clipboard.writeText(getText()); b.textContent = "Đã chép"; }
      catch { b.textContent = "Không chép được"; }
      setTimeout(() => { b.textContent = "Chép"; }, 1200);
    });
  }

  // Đổi ngôn ngữ ngay tại chỗ; chỉ áp dụng cho bản dịch đó, mặc định nằm trong popup.
  function langPicker(parent, value, fn) {
    const s = el("select", "", null, parent);
    s.title = "Ngôn ngữ đích";
    s.setAttribute("aria-label", "Ngôn ngữ đích");
    for (const [v, t] of Object.entries(CLAUDE_LANGS)) s.add(new Option(t, v));
    s.value = value;
    s.addEventListener("change", (e) => { e.stopPropagation(); if (e.isTrusted) fn(s.value); });
    return s;
  }

  // Kiểu hiển thị dùng chung mọi nơi và được ghi nhớ: "replace" chỉ bản dịch, "both" song song gốc và dịch.
  let view = "replace";
  const viewButtons = new Set();
  const viewLabel = (b) => {
    b.textContent = view === "both" ? "Chỉ bản dịch" : "Song song";
    b.title = view === "both" ? "Chỉ hiện bản dịch" : "Hiện cả bản gốc và bản dịch";
  };
  function viewButton(parent) {
    const b = button("", parent, () => { setView(view === "both" ? "replace" : "both"); chrome.storage.sync.set({ view }); });
    viewLabel(b);
    viewButtons.add(b);
  }
  function setView(v) {
    if (v === view) return;
    view = v;
    for (const b of viewButtons) if (b.isConnected) viewLabel(b); else viewButtons.delete(b);
    page.redraw();
    bubble?.redraw();
    for (const l of layers) l.redraw();
  }

  /* ---------- gọi background ---------- */
  function job(message, onDelta) {
    let port;
    const promise = new Promise((resolve, reject) => {
      try { port = chrome.runtime.connect(); }
      catch { return reject(new Error("Extension vừa được cập nhật, hãy tải lại trang.")); }
      port.onMessage.addListener((m) => {
        if (m.type === "delta") return onDelta?.(m.text);
        port.disconnect();
        if (m.type === "done") resolve(m.result); else reject(new Error(m.message));
      });
      port.onDisconnect.addListener(() => reject(new Error("Mất kết nối, hãy thử lại.")));
      port.postMessage(message);
    });
    return { promise, cancel: () => port?.disconnect() };
  }

  /* ---------- dịch đoạn chọn ---------- */
  let goBtn = null, bubble = null, showButton = true, target = "Vietnamese";
  chrome.storage.sync.get({ showButton: true, target, view }).then((s) => { ({ showButton, target } = s); setView(s.view); page.setDefault(target); });
  chrome.storage.onChanged.addListener((c) => {
    if (c.showButton) showButton = c.showButton.newValue;
    if (c.view) setView(c.view.newValue);
    if (c.target) { target = c.target.newValue; page.setDefault(target); }
  });

  const closeGo = () => { goBtn?.remove(); goBtn = null; };
  const closeBubble = () => { bubble?.cancel(); bubble?.box.remove(); bubble = null; };

  function selectionRect() {
    const sel = getSelection();
    if (!sel?.rangeCount) return null;
    const r = sel.getRangeAt(0).getBoundingClientRect();
    return r.width || r.height ? r : null;
  }
  function place(box, rect) {
    const w = box.offsetWidth, h = box.offsetHeight;
    const r = rect || { left: innerWidth / 2 - w / 2, bottom: innerHeight / 4, top: innerHeight / 4 };
    let y = r.bottom + 8;
    if (y + h > innerHeight - 8) y = r.top - h - 8;
    box.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + "px";
    box.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + "px";
  }

  async function translateText(text, rect) {
    closeGo(); closeBubble();
    if (!text?.trim()) return toast("Hãy bôi đen đoạn cần dịch trước.");
    mount();
    const box = el("div", "ui bubble", null, root);
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Bản dịch");
    const src = el("div", "src", text, box);
    const out = el("div", "text wait", "Claude đang dịch…", box);
    const bar = el("div", "bar", null, box);
    draggable(box, bar);
    const mine = bubble = { box, cancel() {}, redraw() { src.style.display = view === "both" ? "" : "none"; place(box, rect); } };
    mine.redraw();
    async function go(lang) {
      mine.cancel();
      out.className = "text wait";
      out.textContent = "Claude đang dịch…";
      place(box, rect);
      let got = "";
      const j = job({ type: "text", text, target: lang }, (d) => {
        if (mine.cancel !== j.cancel) return;
        got += d;
        out.className = "text";
        out.textContent = got;
        place(box, rect);
      });
      mine.cancel = j.cancel;
      let result, cls = "text";
      try { result = (await j.promise).trim(); } catch (e) { result = e.message; cls = "text err"; }
      if (mine.cancel !== j.cancel) return;     // đã đổi sang ngôn ngữ khác
      out.textContent = result;
      out.className = cls;
      place(box, rect);
    }
    langPicker(bar, target, go);
    viewButton(bar);
    copyButton(bar, () => out.textContent);
    button("Đóng", bar, closeBubble);
    await go(target);
  }

  document.addEventListener("mouseup", (e) => {
    if (!e.isTrusted || e.button !== 0 || e.composedPath().includes(hostEl)) return;
    setTimeout(() => {
      closeGo();
      if (!showButton || picker) return;
      const text = getSelection()?.toString().trim(), rect = selectionRect();
      if (!text || text.length < 2 || !/\p{L}/u.test(text) || !rect) return;
      mount();
      goBtn = el("div", "ui go", null, root);
      button("Dịch", goBtn, () => translateText(text, rect));
      place(goBtn, { left: e.clientX + 6, top: e.clientY - 6, bottom: e.clientY + 4 });
      try { chrome.runtime.sendMessage({ type: "warm" }).catch(() => {}); } catch { closeGo(); }
    }, 10);
  }, true);
  document.addEventListener("mousedown", (e) => {
    if (e.composedPath().includes(hostEl)) return;
    closeGo(); closeBubble();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    closeGo(); closeBubble(); picker?.close();
  }, true);

  /* ---------- dịch cả trang ---------- */
  const SKIP = "script,style,noscript,template,textarea,input,select,pre,svg,math,canvas,iframe,claude-translate," +
    "[contenteditable=''],[contenteditable=true],[translate=no],.notranslate";
  const KEEP = "code,kbd,samp,var";       // gửi kèm cho đủ câu nhưng không thay
  const isKept = (n) => !!n.parentElement?.closest(KEEP);

  const page = (() => {
    const BATCH_CHARS = 1800, BATCH_ITEMS = 30, PARALLEL = 3;
    let on = false, pill, status, picker, toggleBtn, timer, lang = target;
    let units = new Set();              // đoạn đã dịch: { block, nodes, orig, tr, full, el }
    let cache = new Map();              // văn bản gửi đi -> bản dịch
    let blocks = new Map();             // khối -> các đơn vị chờ hiện ra màn hình
    let seen = new WeakSet();
    let queue = [], total = 0, finished = 0;
    const running = new Set();

    const seeBlock = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        seeBlock.unobserve(target);
        queue.push(...(blocks.get(target) || []));
        blocks.delete(target);
      }
      schedule();
    }, { rootMargin: "500px 0px" });

    const watch = new MutationObserver((list) => {
      for (const m of list) for (const n of m.addedNodes) if (n !== hostEl) collect(n);
      if (units.size > 3000) for (const u of units) if (!u.nodes.some((n) => n.isConnected)) units.delete(u);
    });

    function blockOf(start, memo) {
      if (memo.has(start)) return memo.get(start);
      let e = start;
      while (e.parentElement && /^(inline|contents)$/.test(getComputedStyle(e).display)) e = e.parentElement;
      memo.set(start, e);
      return e;
    }

    function textNodes(from) {
      if (from.nodeType === 3) return [from];
      const walker = document.createTreeWalker(from, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) =>
        n.nodeType === 3 ? NodeFilter.FILTER_ACCEPT : n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP);
      const list = [];
      while (walker.nextNode()) list.push(walker.currentNode);
      return list;
    }

    function collect(from) {
      const base = from.nodeType === 3 ? from.parentElement : from;
      if (base?.nodeType !== 1 || base.closest(SKIP)) return;
      const memo = new Map();
      let unit = null;
      const flush = () => {
        if (!unit) return;
        const { block, nodes } = unit;
        unit = null;
        const own = nodes.filter((n) => !isKept(n)).map((n) => n.nodeValue).join(" ");
        if (!/\p{L}{2}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(own)) return;
        nodes.forEach((n) => seen.add(n));
        if (!blocks.has(block)) blocks.set(block, []);
        blocks.get(block).push({ block, nodes });
        seeBlock.observe(block);
      };
      for (const n of textNodes(from)) {
        if (!n.nodeValue.trim() || seen.has(n) || !n.parentElement) continue;
        const block = blockOf(n.parentElement, memo);
        if (unit?.block !== block) { flush(); unit = { block, nodes: [] }; }
        unit.nodes.push(n);
      }
      flush();
    }

    const flat = (s) => s.replace(/\s+/g, " ");
    function encode(unit) {
      unit.nodes = unit.nodes.filter((n) => n.isConnected);
      unit.orig = unit.nodes.map((n) => n.nodeValue);
      return unit.nodes.length === 1 ? flat(unit.orig[0]).trim()
        : unit.orig.map((t, i) => `<${i + 1}>${flat(t)}</${i + 1}>`).join("");
    }
    function apply(unit, text) {
      const { nodes, orig } = unit, parts = new Map();
      if (nodes.length === 1) parts.set(0, text.trim());
      else {
        for (const m of text.matchAll(/<(\d+)>([\s\S]*?)<\/\1>/g)) parts.set(m[1] - 1, m[2]);
        if (!parts.size) parts.set(nodes.findIndex((n) => !isKept(n)), text.replace(/<\/?\d+>/g, ""));
      }
      unit.full = flat(text.replace(/<\/?\d+>/g, "")).trim();
      unit.tr = nodes.map((n, i) => {
        if (isKept(n)) return null;
        let tr = parts.get(i) ?? "";
        if (/^\s/.test(orig[i]) && !/^\s/.test(tr)) tr = " " + tr;
        if (/\s$/.test(orig[i]) && !/\s$/.test(tr)) tr += " ";
        return tr;
      });
      // Trang đã tự đổi nội dung trong lúc chờ thì thôi.
      if (nodes.some((n, i) => n.nodeValue !== orig[i])) return;
      units.add(unit);
      show(unit);
    }
    function show(unit) {
      const { nodes, orig, tr, full, block } = unit;
      if (view !== "both") return nodes.forEach((n, i) => { if (tr[i] != null && n.nodeValue === orig[i]) n.nodeValue = tr[i]; });
      if (unit.el || !full || full === flat(orig.join("")).trim()) return;
      let after = nodes.at(-1);
      if (!block.contains(after)) return;
      while (after.parentNode !== block) after = after.parentNode;
      const e = unit.el = document.createElement("span");
      e.setAttribute("translate", "no");
      e.style.cssText = "display:block;margin:.15em 0 .35em;padding-left:.5em;border-left:2px solid #c15f3c;opacity:.85;white-space:normal";
      e.textContent = full;
      after.after(e);
    }
    function hide(unit) {
      unit.el?.remove();
      unit.el = null;
      unit.nodes.forEach((n, i) => { if (unit.tr[i] != null && n.nodeValue === unit.tr[i]) n.nodeValue = unit.orig[i]; });
    }

    function schedule() { clearTimeout(timer); timer = setTimeout(pump, 80); }
    function pump() {
      if (!on) return;
      while (queue.length && running.size < PARALLEL) {
        const batch = [];
        let chars = 0;
        while (queue.length && batch.length < BATCH_ITEMS && chars < BATCH_CHARS) {
          const unit = queue.shift(), src = encode(unit);
          if (!unit.nodes.length) continue;
          total++;
          if (cache.has(src)) { apply(unit, cache.get(src)); finished++; continue; }
          batch.push({ unit, src });
          chars += src.length;
        }
        if (batch.length) run(batch);
      }
      draw();
    }
    async function run(batch) {
      const j = job({ type: "page", target: lang, items: batch.map((b) => b.src) });
      running.add(j);
      try {
        const out = await j.promise;
        if (!running.delete(j)) return;     // người dùng đã tắt
        let resent = 0;
        batch.forEach(({ unit, src }, i) => {
          if (out[i] == null) {              // Claude bỏ sót: gửi lại một lần
            if (!unit.retried) { unit.retried = true; total--; resent++; queue.push(unit); }
            return;
          }
          cache.set(src, out[i]);
          apply(unit, out[i]);
        });
        finished += batch.length - resent;
        pump();
      } catch (e) {
        if (!running.delete(j)) return;
        stop();                             // lỗi (hết hạn mức, mất mạng…): dừng, không gọi tiếp
        draw(e.message);
      }
    }

    function draw(error) {
      if (!pill) {
        mount();
        pill = el("div", "ui pill", null, root);
        draggable(pill);
        status = el("span", "", "", pill);
        status.setAttribute("role", "status");
        picker = langPicker(pill, lang, (v) => { lang = v; stop(); clear(); start(); });
        viewButton(pill);
        toggleBtn = button("", pill, () => api.toggle());
        button("✕", pill, () => { if (on) stop(); pill.remove(); pill = null; }, "Tắt, về bản gốc");
      }
      status.className = error ? "err" : "";
      status.textContent = error || (!on ? "Đang xem bản gốc"
        : queue.length || running.size ? `Claude đang dịch… ${finished}/${total}` : "Đã dịch, cuộn tới đâu dịch tới đó");
      toggleBtn.textContent = on ? "Hiện bản gốc" : error ? "Thử lại" : "Hiện bản dịch";
    }

    function start() {
      on = true;
      total = finished = 0;
      units.forEach(show);
      collect(document.body);
      watch.observe(document.body, { childList: true, subtree: true });
      draw();
    }
    function stop() {
      on = false;
      watch.disconnect();
      seeBlock.disconnect();
      const jobs = [...running];
      running.clear();
      jobs.forEach((j) => j.cancel());
      queue = [];
      blocks = new Map();
      units.forEach(hide);
      seen = new WeakSet([...units].flatMap((u) => u.nodes));   // phần chưa dịch xong sẽ được quét lại lần sau
    }
    function clear() { units = new Set(); cache = new Map(); seen = new WeakSet(); }
    const api = {
      redraw() { if (on) { units.forEach(hide); units.forEach(show); } },
      toggle() { if (on) { stop(); draw(); } else start(); },
      // Đổi mặc định không dịch lại các tab đang mở (tốn hạn mức), chỉ tính từ lần dịch sau.
      setDefault(v) {
        if (on || v === lang) return;
        lang = v;
        clear();
        if (picker) picker.value = v;
      },
    };
    return api;
  })();

  /* ---------- lớp phủ bản dịch lên ảnh ---------- */
  const layers = new Set();
  let frame = 0;
  function follow() {
    frame = 0;
    for (const l of layers) l.position();
    if (layers.size) frame = requestAnimationFrame(follow);
  }

  // Vùng thực sự vẽ ảnh bên trong thẻ <img> (trừ viền, padding, object-fit).
  function imageRect(img) {
    const r = img.getBoundingClientRect(), cs = getComputedStyle(img);
    const n = (k) => parseFloat(cs[k]) || 0;
    const x = r.left + n("borderLeftWidth") + n("paddingLeft"), y = r.top + n("borderTopWidth") + n("paddingTop");
    const w = r.right - n("borderRightWidth") - n("paddingRight") - x, h = r.bottom - n("borderBottomWidth") - n("paddingBottom") - y;
    const nw = img.naturalWidth, nh = img.naturalHeight, fit = cs.objectFit;
    if (!nw || !nh || fit === "fill") return { x, y, w, h };
    let k = fit === "cover" ? Math.max(w / nw, h / nh) : fit === "none" ? 1 : Math.min(w / nw, h / nh);
    if (fit === "scale-down") k = Math.min(k, 1);
    const pos = cs.objectPosition.split(" ");
    const off = (p, free) => (p?.endsWith("%") ? (parseFloat(p) / 100) * free : parseFloat(p) || 0);
    return { x: x + off(pos[0], w - nw * k), y: y + off(pos[1], h - nh * k), w: nw * k, h: nh * k };
  }

  function makeLayer(getRect, alive) {
    mount();
    const box = el("div", "layer busy", null, root);
    const tools = el("div", "ui tools", null, box);
    el("span", "", "Claude đang đọc ảnh…", tools);
    const layer = {
      job: null, boxes: [], width: 0, side: null,
      position() {
        if (!alive()) return layer.close();
        const r = getRect();
        Object.assign(box.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
        tools.style.top = Math.max(6, Math.min(6 - r.y, r.h - 40)) + "px";   // ảnh dài: nút luôn trong tầm nhìn
        if (layer.side) {
          // Bảng đứng cạnh ảnh; hết chỗ thì nằm sát mép phải cửa sổ.
          const p = layer.side, right = r.x + r.w + 10, left = r.x - 310;
          p.style.left = (right + 300 < innerWidth ? right : left > 4 ? left : innerWidth - 308) + "px";
          p.style.top = Math.max(8, Math.min(r.y, innerHeight - p.offsetHeight - 8)) + "px";
          p.style.visibility = r.y + r.h < 0 || r.y > innerHeight ? "hidden" : "";
        }
        if (Math.abs(r.w - layer.width) > 1) { layer.width = r.w; layer.fit(); }
      },
      fit() {
        const W = box.clientWidth, H = box.clientHeight;
        for (const { e, b } of layer.boxes) {
          const pad = 2, [x1, y1, x2, y2] = b.box;
          const w = (x2 - x1) * W + pad * 2, h = (y2 - y1) * H + pad * 2;
          Object.assign(e.style, { left: x1 * W - pad + "px", top: y1 * H - pad + "px", width: w + "px", height: h + "px", minHeight: "" });
          let lo = 9, hi = Math.max(9, Math.min(h, 72));
          while (hi - lo > 0.5) {
            const mid = (lo + hi) / 2;
            e.style.fontSize = mid + "px";
            if (e.scrollHeight <= h + 1 && e.scrollWidth <= w + 1) lo = mid; else hi = mid;
          }
          e.style.fontSize = lo + "px";
          // Chữ đã nhỏ nhất mà vẫn tràn: nới khung thay vì cắt chữ.
          if (e.scrollWidth > w + 1) e.style.width = "max-content";
          if (e.scrollHeight > h + 1) Object.assign(e.style, { height: "auto", minHeight: h + "px" });
        }
      },
      show(boxes, lang, redo) {
        if (!boxes.length) return layer.fail("Không thấy chữ cần dịch trong ảnh.");
        box.classList.remove("busy");
        tools.replaceChildren();
        layer.boxes = boxes.map((b) => {
          const e = el("div", "box", b.text);
          e.title = b.src;
          e.style.background = b.bg;
          e.style.color = b.fg;
          box.insertBefore(e, tools);
          return { e, b };
        });
        draggable(tools);
        langPicker(tools, lang, redo);
        viewButton(tools);
        layer.offBtn = button("Bản gốc", tools, (b) => { b.textContent = box.classList.toggle("off") ? "Bản dịch" : "Bản gốc"; });
        copyButton(tools, () => boxes.map((b) => b.text).join("\n"));
        button("✕", tools, layer.close, "Đóng");
        layer.fit();
        layer.redraw();
      },
      // Song song: giữ nguyên ảnh gốc, bảng bên cạnh liệt kê từng câu gốc và bản dịch.
      redraw() {
        layer.side?.remove();
        layer.side = null;
        if (!layer.boxes.length) return;
        const both = view === "both";
        box.classList.toggle("both", both);
        box.classList.remove("off");
        layer.offBtn.textContent = "Bản gốc";
        layer.offBtn.style.display = both ? "none" : "";
        if (!both) return;
        const side = layer.side = el("div", "ui side", null, root);
        draggable(side, el("div", "bar", "Gốc và bản dịch", side));
        const list = el("ol", "", null, side);
        for (const { e, b } of layer.boxes) {
          const li = el("li", "", null, list);
          el("div", "", b.src, li);
          el("div", "", b.text, li);
          // Rê chuột vào câu nào thì bản dịch câu đó hiện lên đúng chỗ trong ảnh.
          li.addEventListener("pointerenter", () => e.classList.add("hit"));
          li.addEventListener("pointerleave", () => e.classList.remove("hit"));
        }
        layer.position();
      },
      fail(message) {
        box.classList.remove("busy");
        tools.replaceChildren();
        el("span", "err", message, tools);
        button("✕", tools, layer.close, "Đóng");
      },
      close() { layer.job?.cancel(); layer.side?.remove(); box.remove(); layers.delete(layer); },
    };
    button("Huỷ", tools, layer.close);
    layers.add(layer);
    layer.position();
    if (!frame) frame = requestAnimationFrame(follow);
    return layer;
  }

  async function translateImage(img, lang = target) {
    for (const l of layers) if (l.img === img) l.close();
    const layer = makeLayer(() => imageRect(img), () => img.isConnected);
    layer.img = img;
    try {
      let url = img.currentSrc || img.src;
      if (url.startsWith("blob:")) {
        const blob = await (await fetch(url)).blob();
        url = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
      }
      layer.job = job({ type: "image", url, target: lang });
      const res = await layer.job.promise;
      if (!res.needCapture) return layer.show(res.boxes, lang, (v) => translateImage(img, v));
    } catch (e) {
      return layer.fail(e.message);
    }
    // Không tải được ảnh trực tiếp (chặn hotlink, SVG…): chụp phần đang hiện trên màn hình.
    layer.close();
    if (window !== window.top) return toast("Không tải được ảnh này. Hãy dùng “Dịch vùng màn hình”.");
    const r = imageRect(img);
    const x = Math.max(0, r.x), y = Math.max(0, r.y);
    const w = Math.min(innerWidth, r.x + r.w) - x, h = Math.min(innerHeight, r.y + r.h) - y;
    if (w < 5 || h < 5) return toast("Hãy cuộn cho ảnh hiện ra rồi thử lại.");
    translateRegion({ x, y, w, h }, lang);
  }

  async function translateRegion(rect, lang = target) {
    const sx = scrollX, sy = scrollY;
    const layer = makeLayer(() => ({ ...rect, x: rect.x + sx - scrollX, y: rect.y + sy - scrollY }), () => true);
    const reveal = () => { hostEl.style.visibility = ""; };
    hostEl.style.visibility = "hidden";       // không để giao diện của extension lọt vào ảnh chụp
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    try {
      layer.job = job({ type: "capture", target: lang, rect: { ...rect, vw: innerWidth } }, reveal);
      layer.show((await layer.job.promise).boxes, lang, (v) => {
        const x = rect.x + sx - scrollX, y = rect.y + sy - scrollY;
        if (x < 0 || y < 0 || x + rect.w > innerWidth || y + rect.h > innerHeight) return toast("Hãy cuộn cho cả vùng đó hiện ra rồi chọn lại.");
        layer.close();
        translateRegion({ ...rect, x, y }, v);
      });
    } catch (e) { layer.fail(e.message); } finally { reveal(); }
  }

  function toast(message) {
    mount();
    const t = el("div", "ui pill", null, root);
    el("span", "err", message, t);
    button("✕", t, () => t.remove(), "Đóng");
    setTimeout(() => t.remove(), 6000);
  }

  let picker = null;
  function pickRegion() {
    picker?.close();
    mount();
    const veil = el("div", "pick", null, root);
    el("p", "ui", "Kéo chuột quanh vùng cần dịch. Esc để huỷ.", veil);
    const box = el("div", "", null, veil);
    let from = null;
    picker = { close() { veil.remove(); picker = null; } };
    const rectOf = (e) => ({
      x: Math.min(from.x, e.clientX), y: Math.min(from.y, e.clientY),
      w: Math.abs(e.clientX - from.x), h: Math.abs(e.clientY - from.y),
    });
    veil.addEventListener("pointerdown", (e) => { from = { x: e.clientX, y: e.clientY }; veil.setPointerCapture(e.pointerId); e.preventDefault(); });
    veil.addEventListener("pointermove", (e) => {
      if (!from) return;
      const r = rectOf(e);
      Object.assign(box.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
    });
    veil.addEventListener("pointerup", (e) => {
      if (!from) return;
      const r = rectOf(e);
      picker?.close();
      if (r.w > 10 && r.h > 10) translateRegion(r);
    });
  }

  /* ---------- lệnh từ menu, phím tắt, popup ---------- */
  let lastTarget = null;
  document.addEventListener("contextmenu", (e) => { lastTarget = { x: e.clientX, y: e.clientY, el: e.composedPath()[0] }; }, true);

  function findImage(url) {
    const same = (i) => i instanceof HTMLImageElement && (i.currentSrc === url || i.src === url);
    if (lastTarget && same(lastTarget.el)) return lastTarget.el;
    const under = lastTarget ? document.elementsFromPoint(lastTarget.x, lastTarget.y) : [];
    return under.find(same) || [...document.images].find(same);
  }

  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    reply({ ok: true });
    if (m.type === "selection") translateText(getSelection()?.toString().trim() || m.text, selectionRect());
    else if (m.type === "page") page.toggle();
    else if (m.type === "region") pickRegion();
    else if (m.type === "image") {
      const img = findImage(m.url);
      if (img) translateImage(img); else toast("Không tìm thấy ảnh. Hãy dùng “Dịch vùng màn hình”.");
    }
  });
})();
