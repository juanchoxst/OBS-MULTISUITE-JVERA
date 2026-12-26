// ============================================================================
// JVERA Overlays Studio — Controlador de Mensajes, Saludos y Oración en Vivo
// ============================================================================
(function () {
  "use strict";

  let liveMessages = [];

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function pinHeader() {
    try {
      const p = sessionStorage.getItem("jvera_lan_pin") || "";
      return p ? { "X-Jvera-Pin": p } : {};
    } catch (_) { return {}; }
  }

  function toast(msg, kind) {
    const wrap = document.getElementById("jvToastWrap");
    if (!wrap || !msg) return;
    const el = document.createElement("div");
    el.className = "jv-toast" + (kind ? " " + kind : "");
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 2400);
  }

  async function loadMessages() {
    try {
      const r = await fetch("/api/messages", { headers: pinHeader() });
      if (r.ok) {
        const j = await r.json();
        if (Array.isArray(j.messages)) liveMessages = j.messages;
      }
    } catch (_) {}
    renderMessagesList();
  }

  function renderMessagesList() {
    const el = document.getElementById("liveMessagesList");
    if (!el) return;
    if (!liveMessages.length) {
      el.innerHTML = `<div style="padding:14px;text-align:center;color:#94a3b8;font-size:11.5px;">Aún no hay mensajes. Agrega un saludo o petición arriba para proyectarlo en vivo.</div>`;
      return;
    }
    el.innerHTML = liveMessages.map((m, i) => `
      <div class="bib-mgr-row">
        <div style="flex:1;min-width:0;">
          <div style="font-size:11.5px;font-weight:700;color:#f8fafc;">${esc(m.author)} <span style="background:#1e3a8a;color:#bae6fd;border-radius:4px;padding:0 5px;font-size:9.5px;">${esc(m.platform)}</span> <span style="font-size:10px;color:#fbbf24;">${esc(m.category)}</span></div>
          <div style="font-size:11px;color:#cbd5e1;margin-top:2px;">${esc(m.text)}</div>
        </div>
        <div style="display:flex;gap:5px;">
          <button class="btn btn-sm btn-green" onclick="window.__msgProject(${i})">▶ Al Aire</button>
          <button class="btn btn-sm" style="color:#fca5a5;" onclick="window.__msgDelete(${i})">✕</button>
        </div>
      </div>
    `).join("");
  }

  window.__msgLoad = loadMessages;

  window.__msgAdd = async function (projectNow) {
    const author = (document.getElementById("msgAuthor").value || "").trim() || "Audiencia";
    const platform = document.getElementById("msgPlatform").value;
    const category = document.getElementById("msgCategory").value;
    const textEl = document.getElementById("msgText");
    const text = (textEl.value || "").trim();
    if (!text) { toast("Escribe el texto del mensaje", "warn"); return; }
    const entry = { id: "msg-" + Date.now(), author, platform, category, text };
    const nextList = [entry, ...liveMessages];
    try {
      const rSave = await fetch("/api/messages", {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, pinHeader()),
        body: JSON.stringify({ messages: nextList })
      });
      if (!rSave.ok) {
        toast(rSave.status === 401 || rSave.status === 429 ? "PIN requerido o bloqueado temporalmente" : "No se pudo guardar el mensaje en el servidor", "err");
        return;
      }
      liveMessages = nextList;
      textEl.value = "";
      if (projectNow) {
        const rProj = await fetch("/api/messages/project", {
          method: "POST",
          headers: Object.assign({ "Content-Type": "application/json" }, pinHeader()),
          body: JSON.stringify(entry)
        });
        if (!rProj.ok) {
          toast("Mensaje guardado, pero falló al proyectar en OBS", "err");
        } else {
          toast("▶ Mensaje proyectado EN AIRE");
        }
      } else {
        toast("✓ Mensaje guardado en la lista");
      }
    } catch (_) {
      toast("Sin conexión con el servidor de Overlays", "err");
    }
    renderMessagesList();
  };

  window.__msgProject = async function (idx) {
    const m = liveMessages[idx];
    if (!m) return;
    try {
      const r = await fetch("/api/messages/project", {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, pinHeader()),
        body: JSON.stringify(m)
      });
      if (!r.ok) {
        toast(r.status === 401 || r.status === 429 ? "PIN requerido o bloqueado" : "No se pudo proyectar el mensaje", "err");
        return;
      }
      toast("▶ Mensaje de " + m.author + " EN AIRE");
    } catch (_) {
      toast("Sin conexión con el servidor de Overlays", "err");
    }
  };

  window.__msgDelete = async function (idx) {
    const prev = liveMessages.slice();
    liveMessages.splice(idx, 1);
    try {
      const r = await fetch("/api/messages", {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, pinHeader()),
        body: JSON.stringify({ messages: liveMessages })
      });
      if (!r.ok) {
        liveMessages = prev;
        toast("No se pudo eliminar el mensaje", "err");
      }
    } catch (_) {
      liveMessages = prev;
      toast("Sin conexión con el servidor", "err");
    }
    renderMessagesList();
  };
})();
