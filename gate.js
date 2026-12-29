/* Access gate: the link alone opens nothing. One code opens one device.
   Codes are stored as hashes, so reading this file does not reveal them.
   The worker is asked whether the code is already tied to another device; if it
   cannot be reached, a correct code still opens the app on this device. */
(function () {
  var HASHES = ["d53a250c237e38df2720d9234b0c2f73","1251aa399fff68f589bd6546e6b180d4","bc1b4751431a7834c10ae76c2fd31bbf","a7136d8ec303889029c3b495ffaafb0d","c1e549286984c9efe76c29dbee8ffb4b","020c23d3f1f5427452b764a5aba493fb","017445d2685d6bafb0b94f2e5ce4c2d6","fb4c9b71a5a4e7e3d058d98bf0106b9f","bf3586244c82a284ccdbaf222c27371d","c3eff8b1ca497d36ad88911b71768d3f","ff1bf842313a5a255f9173ed3c5dd9d0","52c0f66e05a92675dd2294b2adaa0b4f","1e348d2a5bdf429c022bd6e7d61eee8d","28322f94029385e1bfe8d8d7ffdd9081","3406dc125d74c82cb50fca4f3daa527d","b3a54d5680217e3f6ad46cc5d8a7b158","c24c26571a769842b90de587b1d4dc39","f58178797305d4857d81186fc2b84be8","86cc1a893f5ef401e41a97b9715d0378","1ab04fe8c8d1556ba04b0c662daf694b","2b62a31220a89b2f56b788735ccd545f","ce9d351d42c47bfaec1cfd6643bb6ab7","8c163732a60c4a39882cb69e44eb1356","9ad12d36704d8bb148056c2797e1a2ba","0c1343a9060be9793116fa31b5b462f7","d5df82da5e2fb7520dff89c4aa733a52","8cf0d1af560343aac71f60f7b9e1d7db","2fabd9167a2c1745bf68bafefe83f371","218cddde8e3bd469302d7918c8b7343b","b17e570857386094134aa4bfe7c215bf","ca7c6080659f499f1e959e003838fd49","265c3987f764d029202c037e4a7fe216","fa1f4a5f9d4a3517260180d26fd16209","3aa52be5ee66714b5e18eac681a65662","39c30a55feca20793bb16f09ec50ae3f","3bab7d3b164f5721e782eb1494354e61","16c5d02e25ac60354bab659167072c2e","268b3d2075eec38978ff15f48b2d5738","8439e5c2eb21223af318aa0a80577e85","7f23d5b98b700af71f0bcead985e8a49"];
  var AI = "https://english-level-up-ai.felgeeb-learn.workers.dev";
  var KEY = "elu-unlock", DEV = "elu-device";
  var style = document.createElement("style");
  style.id = "elu-gate-style";
  style.textContent = "body > *:not(#elu-gate){visibility:hidden!important}html{background:#0b1e3a}";
  document.documentElement.appendChild(style);
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); return v; } catch (e) { return null; } }
  function device() { var d = ls(DEV); if (!d) { d = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now(); ls(DEV, d); } return d; }
  function sha(t) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(t + "|elu-gate-2026")).then(function (h) {
      return Array.from(new Uint8Array(h)).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("").slice(0, 32);
    });
  }
  function open() { var s = document.getElementById("elu-gate-style"); if (s) s.remove(); var g = document.getElementById("elu-gate"); if (g) g.remove(); }
  function saved() { try { return JSON.parse(ls(KEY) || "null"); } catch (e) { return null; } }
  var cur = saved();
  if (cur && cur.ok && cur.device === device()) { open(); return; }
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function paint(msg, busy) {
    var old = document.getElementById("elu-gate"); if (old) old.remove();
    var box = el("div"); box.id = "elu-gate";
    box.setAttribute("style", "position:fixed;inset:0;z-index:99999;background:#0b1e3a;color:#fff;display:flex;align-items:center;justify-content:center;padding:20px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif");
    var card = el("div");
    card.setAttribute("style", "width:100%;max-width:420px;background:#12294a;border:1px solid #24406b;border-radius:20px;padding:22px");
    var h = el("h1", null, "English Level Up"); h.setAttribute("style", "margin:0;font-size:22px"); card.appendChild(h);
    var p1 = el("p", null, "Enter your access code to open the app."); p1.setAttribute("style", "margin:6px 0 0;color:#a8bad4;font-size:14px"); card.appendChild(p1);
    var p2 = el("p", null, "اكتب كود الدخول بتاعك. الكود بيفتح جهاز واحد بس.");
    p2.setAttribute("dir", "rtl"); p2.setAttribute("style", "margin:6px 0 16px;color:#a8bad4;font-size:14px;text-align:right"); card.appendChild(p2);
    var input = document.createElement("input");
    input.id = "elu-code"; input.autocomplete = "off"; input.spellcheck = false;
    input.placeholder = "ELU-XXXX-XXXX";
    input.setAttribute("style", "width:100%;box-sizing:border-box;height:52px;border-radius:14px;border:2px solid #24406b;background:#0b1e3a;color:#fff;font-size:19px;letter-spacing:1px;text-align:center;text-transform:uppercase;padding:0 12px");
    card.appendChild(input);
    var btn = el("button", null, busy ? "Checking..." : "Open · افتح");
    btn.setAttribute("style", "width:100%;margin-top:12px;height:52px;border:0;border-radius:14px;background:#22c55e;color:#04230f;font-size:17px;font-weight:800");
    btn.disabled = !!busy;
    card.appendChild(btn);
    if (msg) { var m = el("p", null, msg); m.setAttribute("style", "margin:12px 0 0;color:#fbbf24;font-size:14px;text-align:center"); card.appendChild(m); }
    var note = el("p", null, "No code? Ask Saher for one.");
    note.setAttribute("style", "margin:14px 0 0;color:#5b6b83;font-size:12px;text-align:center");
    card.appendChild(note);
    box.appendChild(card); document.body.appendChild(box);
    input.focus();
    function go() {
      var raw = String(input.value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (raw.length < 8) { paint("Check the code and try again · راجع الكود وجرب تاني"); return; }
      var v = raw.slice(0, 3) + "-" + raw.slice(3, 7) + "-" + raw.slice(7);
      paint("", true);
      sha(v).then(function (h) {
        if (HASHES.indexOf(h) < 0) { paint("That code is not valid · الكود ده مش صح"); return; }
        var dev = device();
        fetch(AI + "/gate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: { code: v, device: dev } }) })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (j && j.data && j.data.ok === false) { paint("This code is already in use on another device · الكود ده مستخدم على جهاز تاني"); return; }
            ls(KEY, JSON.stringify({ ok: true, code: v, device: dev, at: Date.now() }));
            open();
          })
          .catch(function () {
            ls(KEY, JSON.stringify({ ok: true, code: v, device: dev, at: Date.now(), offline: true }));
            open();
          });
      });
    }
    btn.onclick = go;
    input.onkeydown = function (e) { if (e.key === "Enter") go(); };
  }
  if (document.body) paint(""); else document.addEventListener("DOMContentLoaded", function () { paint(""); });
})();
