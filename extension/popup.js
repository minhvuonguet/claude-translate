const $ = (id) => document.getElementById(id);
const MODELS = { haiku: "Haiku (nhanh nhất)", sonnet: "Sonnet (cân bằng)", opus: "Opus (kỹ nhất)" };
const DEFAULTS = { target: "Vietnamese", textModel: "sonnet", pageModel: "haiku", imageModel: "sonnet", view: "replace", showButton: true };

for (const [v, t] of Object.entries(CLAUDE_LANGS)) $("target").add(new Option(t, v));
for (const id of ["textModel", "pageModel", "imageModel"]) for (const [v, t] of Object.entries(MODELS)) $(id).add(new Option(t, v));
chrome.storage.sync.get(DEFAULTS).then((s) => {
  for (const [k, v] of Object.entries(s)) {
    if (k === "showButton") $(k).checked = v; else $(k).value = v;
    $(k).addEventListener("change", () => chrome.storage.sync.set({ [k]: k === "showButton" ? $(k).checked : $(k).value }));
  }
});

function run(message, onDelta) {
  const port = chrome.runtime.connect();
  const promise = new Promise((resolve, reject) => {
    port.onMessage.addListener((m) => {
      if (m.type === "delta") return onDelta?.(m.text);
      port.disconnect();
      if (m.type === "done") resolve(m.result); else reject(new Error(m.message));
    });
    port.onDisconnect.addListener(() => reject(new Error("Mất kết nối, hãy thử lại.")));
  });
  port.postMessage(message);
  return { promise, cancel: () => port.disconnect() };
}

run({ type: "ping" }).promise.then(
  (v) => { $("status").textContent = "Đã nối với Claude trên máy: " + v; chrome.runtime.sendMessage({ type: "warm" }).catch(() => {}); },
  (e) => { $("status").textContent = e.message; $("status").className = "err"; });

let current;
async function translate() {
  const text = $("text").value.trim();
  if (!text) return;
  current?.cancel();
  const out = $("out");
  out.className = "";
  out.textContent = "Claude đang dịch…";
  let got = "";
  const mine = current = run({ type: "text", text, target: $("target").value }, (d) => { if (current === mine) out.textContent = got += d; });
  try { const t = await mine.promise; if (current === mine) out.textContent = t.trim(); }
  catch (e) { if (current === mine) { out.textContent = e.message; out.className = "err"; } }
}
$("go").addEventListener("click", translate);
$("target").addEventListener("change", translate);
$("text").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) translate(); });

for (const type of ["page", "region"]) $(type).addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const res = await chrome.runtime.sendMessage({ type: "command", tabId: tab.id, message: { type } });
  if (res?.error) { $("out").textContent = res.error; $("out").className = "err"; } else window.close();
});
