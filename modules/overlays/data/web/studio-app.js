/* ==========================================================================
   JVERA Overlays Studio v1.0.0 — Controlador Interactivo Pro (100% Offline)
   - Modo Culto (En Vivo) vs Modo Diseno + Lienzo adaptativo pantallas pequenas
   - Navegador Biblico rapido de 3 columnas (Doble clic / Enter / Ant-Sig
     directo al aire, Shift+Clic multiversiculo, Cola de Predica, Cambio de version)
   - Doble clic en Plantillas o Escaleta para salida directa al aire
   - Centrado matematico exacto (⫯ Centrar H + snap al eje central 50%)
   - Gestor e Instalador de Biblias (6 formatos locales + 5 Biblias libres 1-clic)
   - Plantillas Oficiales Protegidas (180) vs Mis Plantillas Propias + Candado
   ========================================================================== */

(function () {
  "use strict";

  const CAT = window.JVERA_CATALOG;
  const RND = window.JVERA_RENDERER;
  const BIB = window.JVERA_BIBLE;

  const FALLBACK_SYS_FONTS = [
    "Segoe UI", "Arial", "Georgia", "Verdana", "Trebuchet MS", "Tahoma",
    "Calibri", "Cambria", "Garamond", "Palatino Linotype"
  ];

  let appState = null;
  let serverOnline = false;
  let serverInfo = null;
  let updateInfo = null;
  let systemFonts = [...FALLBACK_SYS_FONTS];
  let selectedId = null;
  let inspTab = "content";
  let bottomTab = "templates"; // "templates" | "bible"
  let viewMode = "design";     // "design" | "worship"
  let compactStage = false;
  let templateScope = "all";   // "all" | "official" | "custom"
  let galleryTagFilter = "Todos";
  let showGuides = true;
  let showMobileGuides = false;
  let showVerticalGuides = false;
  let previewSelectedOnStage = true;
  let pendingUploadTarget = null;
  let saveDebounce = null;
  let inFlightSaves = 0;
  let galleryResizeObserver = null;
  let rotateTick = 0;
  let isDragging = false;
  let activePin = "";
  let dialogResolver = null;
  let dialogMode = "confirm";

  function showToast(msg, kind) {
    const wrap = document.getElementById("jvToastWrap");
    if (!wrap || !msg) return;
    const el = document.createElement("div");
    el.className = "jv-toast" + (kind ? " " + kind : "");
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => { el.remove(); }, 2600);
  }

  function openConfirmDialog(title, msg, okLabel) {
    return new Promise((resolve) => {
      dialogResolver = resolve;
      dialogMode = "confirm";
      document.getElementById("dlgTitle").textContent = title || "Confirmar";
      document.getElementById("dlgMsg").textContent = msg || "";
      document.getElementById("dlgInputWrap").style.display = "none";
      document.getElementById("dlgCancelBtn").style.display = "";
      document.getElementById("dlgOkBtn").textContent = okLabel || "Aceptar";
      document.getElementById("dialogModal").classList.add("open");
    });
  }

  function openPromptDialog(title, msg, initialValue, okLabel) {
    return new Promise((resolve) => {
      dialogResolver = resolve;
      dialogMode = "prompt";
      document.getElementById("dlgTitle").textContent = title || "Ingresar valor";
      document.getElementById("dlgMsg").textContent = msg || "";
      const wrap = document.getElementById("dlgInputWrap");
      const inp = document.getElementById("dlgInput");
      wrap.style.display = "flex";
      inp.value = initialValue || "";
      document.getElementById("dlgCancelBtn").style.display = "";
      document.getElementById("dlgOkBtn").textContent = okLabel || "Guardar";
      document.getElementById("dialogModal").classList.add("open");
      setTimeout(() => { inp.focus(); inp.select(); }, 40);
    });
  }

  window.resolveDialogModal = function (val) {
    document.getElementById("dialogModal").classList.remove("open");
    const r = dialogResolver;
    dialogResolver = null;
    if (r) r(val);
  };

  window.confirmDialogModal = function () {
    const val = dialogMode === "prompt" ? document.getElementById("dlgInput").value : true;
    window.resolveDialogModal(val);
  };

  function loadUiPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem("jvera_ui_prefs") || "{}");
      if (p.viewMode === "worship" || p.viewMode === "design") viewMode = p.viewMode;
      if (typeof p.compactStage === "boolean") compactStage = p.compactStage;
      if (typeof p.showGuides === "boolean") showGuides = p.showGuides;
      if (typeof p.showMobileGuides === "boolean") showMobileGuides = p.showMobileGuides;
      if (typeof p.showVerticalGuides === "boolean") showVerticalGuides = p.showVerticalGuides;
      if (typeof p.bgMode === "string") {
        const sel = document.getElementById("bgModeSelect");
        const frame = document.getElementById("stageFrame");
        if (sel) sel.value = p.bgMode;
        if (frame) frame.className = "stage-frame " + p.bgMode;
      }
      if (typeof p.keepColors === "boolean") {
        const chk = document.getElementById("chkKeepColors");
        if (chk) chk.checked = p.keepColors;
      }
    } catch (_) {}
  }

  function saveUiPrefs() {
    try {
      const sel = document.getElementById("bgModeSelect");
      const chk = document.getElementById("chkKeepColors");
      localStorage.setItem("jvera_ui_prefs", JSON.stringify({
        viewMode,
        compactStage,
        showGuides,
        showMobileGuides,
        showVerticalGuides,
        bgMode: sel ? sel.value : "bg-church-dark",
        keepColors: chk ? chk.checked : false
      }));
    } catch (_) {}
  }

  window.setMobilePane = function (pane) {
    document.body.classList.remove("mob-view-rundown", "mob-view-stage", "mob-view-bible");
    document.body.classList.add("mob-view-" + pane);
    document.querySelectorAll("#mobileTabBar [data-mob-view]").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-mob-view") === pane);
    });
    if (pane === "bible") window.switchBottomTab("bible");
    if (pane === "stage") setTimeout(rescaleStageNow, 40);
  };

  const draftItems = new Map();
  const undoStack = [];
  const redoStack = [];
  let lastHistoryPushMs = 0;
  const studioSlots = new Map();

  // Estado del Navegador Biblico Rapido Offline
  let biblesInfo = {
    defaultBibleId: "rvr1909",
    installed: [
      {
        id: "rvr1909", builtIn: true, version: "RV1909",
        title: "Reina-Valera 1909 (Integrada 100% Offline)",
        language: "es", license: "CC0 1.0 Dominio Público",
        url: "./bible-rvr1909.json", bookCount: 66, verseCount: 31084
      }
    ],
    catalog: []
  };
  let activeBibleId = "rvr1909";
  let activeBibleData = null;
  let bibleLoading = false;
  let bibleTestament = "all"; // "all" | "ot" | "nt"
  let bibleRightView = "chapter"; // "chapter" | "search" | "queue" | "recent"
  let bibBookIdx = 18; // Salmos por defecto
  let bibChapter = 23;
  let bibSelectedVerses = [1];
  let bibAnchorVerse = 1;
  let bibSearchHits = [];
  let bibQueue = [];
  let bibRecent = [];
  let bibleSearchTimer = null;
  let pendingBibleImport = null;

  // --------------------------------------------------------------------------
  // UTILIDADES DE CONTRASTE WCAG Y PIN WI-FI
  // --------------------------------------------------------------------------
  function hexLuminance(hex) {
    const clean = String(hex || "#0F172A").replace("#", "").trim();
    const full = clean.length === 3 ? clean.split("").map(c => c + c).join("") : clean;
    const r = parseInt(full.slice(0, 2), 16) / 255;
    const g = parseInt(full.slice(2, 4), 16) / 255;
    const b = parseInt(full.slice(4, 6), 16) / 255;
    const lin = c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(r || 0) + 0.7152 * lin(g || 0) + 0.0722 * lin(b || 0);
  }

  function autoMutedForBg(bgHex) {
    return hexLuminance(bgHex) > 0.45 ? "#475569" : "#CBD5E1";
  }

  function loadInitialPin() {
    const qp = new URLSearchParams(window.location.search).get("pin");
    if (qp && qp.trim()) {
      activePin = qp.trim();
      try { sessionStorage.setItem("jvera_lan_pin", activePin); } catch (_) {}
      // Higiene de seguridad: retirar ?pin=... de la barra de direcciones tras guardarlo
      try { window.history.replaceState({}, "", window.location.pathname); } catch (_) {}
      return;
    }
    try { activePin = sessionStorage.getItem("jvera_lan_pin") || ""; } catch (_) {}
  }

  function apiFetch(url, options) {
    const opts = Object.assign({}, options || {});
    opts.headers = Object.assign({}, opts.headers || {});
    if (activePin) opts.headers["X-Jvera-Pin"] = activePin;
    return fetch(url, opts);
  }

  function withPinQuery(url) {
    if (!activePin) return url;
    return url + (url.includes("?") ? "&" : "?") + "pin=" + encodeURIComponent(activePin);
  }

  function showPinLock(msg) {
    const ov = document.getElementById("pinLockOverlay");
    const err = document.getElementById("pinError");
    if (err) err.textContent = msg || "";
    if (ov) ov.classList.add("open");
    const inp = document.getElementById("pinInput");
    if (inp) { inp.value = activePin; setTimeout(() => inp.focus(), 60); }
  }

  window.submitLanPin = async function () {
    const inp = document.getElementById("pinInput");
    const err = document.getElementById("pinError");
    const candidate = (inp && inp.value || "").trim();
    if (candidate.length < 4) {
      if (err) err.textContent = "Ingresa el PIN de 6 digitos.";
      return;
    }
    activePin = candidate;
    try {
      const r = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: candidate })
      });
      if (r.ok) {
        try { sessionStorage.setItem("jvera_lan_pin", activePin); } catch (_) {}
        document.getElementById("pinLockOverlay").classList.remove("open");
        await bootstrapConnected();
      } else if (r.status === 429) {
        if (err) err.textContent = "Demasiados intentos de PIN. Espera 60 segundos.";
      } else {
        if (err) err.textContent = "PIN incorrecto. Verifica el codigo en el Dock de OBS.";
      }
    } catch (_) {
      if (err) err.textContent = "No se pudo contactar con el servidor de OBS.";
    }
  };

  // --------------------------------------------------------------------------
  // INICIALIZACION Y CONEXION OBS (HTTP + SSE)
  // --------------------------------------------------------------------------
  async function init() {
    loadInitialPin();
    renderAddServiceButtons();
    setupStageScaler();
    setupKeyboardShortcuts();
    loadLocalBibleHelpers();

    // Auto-compactar en pantallas pequeñas (<=820px alto) antes de cargar preferencias guardadas
    if (window.innerHeight <= 820) {
      compactStage = true;
    }
    loadUiPrefs();
    document.body.classList.toggle("mode-worship", viewMode === "worship");
    document.body.classList.toggle("mode-design", viewMode === "design");
    document.body.classList.toggle("stage-compact", compactStage);
    document.body.classList.add("mob-view-rundown");
    const bw = document.getElementById("btnModeWorship");
    const bd = document.getElementById("btnModeDesign");
    const bc = document.getElementById("btnCompactStage");
    if (bw) bw.classList.toggle("active", viewMode === "worship");
    if (bd) bd.classList.toggle("active", viewMode === "design");
    if (bc) bc.classList.toggle("active", compactStage);
    const sg = document.getElementById("stageGuides");
    const bg = document.getElementById("btnGuides");
    if (sg) sg.classList.toggle("show", showGuides);
    if (bg) bg.classList.toggle("active", showGuides);
    const mg = document.getElementById("mobileGuides");
    const bmg = document.getElementById("btnMobileGuide");
    if (mg) mg.classList.toggle("show", showMobileGuides);
    if (bmg) bmg.classList.toggle("active", showMobileGuides);
    const vg = document.getElementById("verticalGuides");
    const bvg = document.getElementById("btnVerticalGuide");
    if (vg) vg.classList.toggle("show", showVerticalGuides);
    if (bvg) bvg.classList.toggle("active", showVerticalGuides);

    const keepChk = document.getElementById("chkKeepColors");
    if (keepChk) keepChk.addEventListener("change", saveUiPrefs);
    const dlgInp = document.getElementById("dlgInput");
    if (dlgInp) dlgInp.addEventListener("keydown", e => { if (e.key === "Enter") window.confirmDialogModal(); });

    const pinInp = document.getElementById("pinInput");
    if (pinInp) pinInp.addEventListener("keydown", e => { if (e.key === "Enter") window.submitLanPin(); });

    // Cerrar cualquier modal haciendo clic en el fondo oscuro
    document.querySelectorAll(".modal-bg").forEach(bgEl => {
      bgEl.addEventListener("click", (ev) => {
        if (ev.target === bgEl) {
          if (bgEl.id === "dialogModal") window.resolveDialogModal(null);
          else bgEl.classList.remove("open");
        }
      });
    });

    // Reajustar miniaturas cuando terminen de cargar las fuentes SIL OFL o cambie el ancho
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { if (bottomTab === "templates") fitGalleryThumbs(); });
    }
    const gEl = document.getElementById("galleryGrid");
    if (gEl && typeof ResizeObserver !== "undefined") {
      galleryResizeObserver = new ResizeObserver(() => {
        if (bottomTab === "templates") fitGalleryThumbs();
      });
      galleryResizeObserver.observe(gEl);
    }

    try {
      const authRes = await apiFetch("/api/auth-check");
      if (authRes.status === 401) { showPinLock(""); return; }
      if (authRes.status === 429) { showPinLock("Demasiados intentos de PIN. Espera 60 segundos."); return; }
      if (authRes.ok) { await bootstrapConnected(); return; }
    } catch (_) {
      serverOnline = false;
    }
    bootstrapStandaloneDemo();
  }

  function loadLocalBibleHelpers() {
    try {
      const q = JSON.parse(localStorage.getItem("jvera_bible_queue") || "[]");
      if (Array.isArray(q)) bibQueue = q;
      const r = JSON.parse(localStorage.getItem("jvera_bible_recent") || "[]");
      if (Array.isArray(r)) bibRecent = r;
    } catch (_) {}
  }

  function saveLocalBibleHelpers() {
    try {
      localStorage.setItem("jvera_bible_queue", JSON.stringify(bibQueue.slice(0, 40)));
      localStorage.setItem("jvera_bible_recent", JSON.stringify(bibRecent.slice(0, 30)));
    } catch (_) {}
  }

  async function bootstrapConnected() {
    const [stRes, fontRes, infoRes] = await Promise.all([
      apiFetch("/api/state"),
      apiFetch("/api/fonts").catch(() => null),
      apiFetch("/api/info").catch(() => null)
    ]);
    if (stRes.status === 401 || stRes.status === 429) {
      showPinLock(stRes.status === 429 ? "Demasiados intentos de PIN. Espera 60 segundos." : "PIN invalido o expirado.");
      return;
    }
    if (!stRes.ok) { bootstrapStandaloneDemo(); return; }

    serverOnline = true;
    const raw = await stRes.json();
    if (typeof raw.serverNowMs === "number") {
      RND.setServerClockOffsetMs(raw.serverNowMs - Date.now());
    }
    if (raw.biblesInfo) {
      biblesInfo = raw.biblesInfo;
      activeBibleId = biblesInfo.defaultBibleId || "rvr1909";
    }
    if (raw.updateInfo) {
      updateInfo = raw.updateInfo;
    }
    appState = ensureStateDefaults(raw);
    if (fontRes && fontRes.ok) {
      const fj = await fontRes.json();
      if (Array.isArray(fj.systemFonts) && fj.systemFonts.length) systemFonts = fj.systemFonts;
    }
    if (infoRes && infoRes.ok) {
      serverInfo = await infoRes.json();
      if (serverInfo.updateInfo) updateInfo = serverInfo.updateInfo;
      const vLbl = document.getElementById("appVersionLabel");
      if (vLbl && serverInfo.version) vLbl.textContent = "v" + serverInfo.version;
      updateConnectModal();
      updateObsAttachUi(serverInfo.obsLayer);
    }
    connectSse();
    finishStartup();
    refreshUpdatePill();
  }

  function bootstrapStandaloneDemo() {
    serverOnline = false;
    const saved = localStorage.getItem("jvera_overlays_demo_state");
    if (saved) {
      try { appState = ensureStateDefaults(JSON.parse(saved)); } catch (_) {}
    }
    if (!appState) appState = buildStandaloneInitialState();
    const pill = document.getElementById("connPill");
    if (pill) { pill.textContent = "● LOCAL"; pill.classList.add("offline-demo"); }
    finishStartup();
  }

  function ensureStateDefaults(st) {
    st = st || {};
    st.settings = Object.assign({
      exclusiveByService: true,
      exclusiveCrossService: true,
      safeEditMode: true,
      bibleInstantAir: true
    }, st.settings || {});
    st.userTemplates = Array.isArray(st.userTemplates) ? st.userTemplates : [];
    st.items = (st.items || []).map(it => RND.normalizeItem(it, st.userTemplates));
    st.customThemes = st.customThemes || [];
    st.assets = st.assets || [];
    // Cola de Prédica sincronizada en el servidor (migra localStorage heredado si existe)
    if (!Array.isArray(st.bibleQueue)) {
      st.bibleQueue = bibQueue.length ? bibQueue.slice(0, 40) : [];
    }
    bibQueue = st.bibleQueue;
    st.speakerPresets = Array.isArray(st.speakerPresets) ? st.speakerPresets : [
      { id: "spk-1", kicker: "MENSAJE DE HOY", title: "Pr. Juan Vera", subtitle: "Pastor Principal • Culto Dominical", imageUrl: "" }
    ];
    return st;
  }

  function buildStandaloneInitialState() {
    return ensureStateDefaults({
      schemaVersion: 3,
      revision: 1,
      brand: {
        churchName: "Mi Iglesia", primary: "#2563EB", accent: "#F59E0B",
        bg: "#0F172A", text: "#F8FAFC", textMuted: "#CBD5E1", font: "Inter", logoUrl: ""
      },
      settings: { exclusiveByService: true, safeEditMode: true, bibleInstantAir: true },
      items: [
        CAT.createNewOverlayItem("lower_third", "lt-01"),
        CAT.createNewOverlayItem("scripture", "sc-01"),
        CAT.createNewOverlayItem("countdown", "cd-02"),
        CAT.createNewOverlayItem("ticker", "tk-02"),
        CAT.createNewOverlayItem("bug", "bg-01"),
        CAT.createNewOverlayItem("giving", "gv-01")
      ],
      userTemplates: [],
      customThemes: [],
      assets: []
    });
  }

  function finishStartup() {
    if (appState.assets) RND.injectCustomFonts(appState.assets);
    if (appState.items && appState.items.length) selectedId = appState.items[0].id;
    syncBibleSelectorOptions();
    renderAll();

    setInterval(() => {
      rotateTick = Math.floor(Date.now() / 5000);
      if (!appState || isDragging) return;
      for (const item of (appState.items || [])) {
        const displayItem = getDisplayItem(item);
        const entry = studioSlots.get(item.id);
        if (entry && (displayItem.service === "countdown" || displayItem.service === "bug" || (displayItem.service === "ticker" && displayItem.content && displayItem.content.tickerMode === "rotate"))) {
          RND.patchLiveNodes(entry.animWrap, displayItem, rotateTick);
        }
      }
      updateCountdownBarReadout();
    }, 1000);
  }

  function connectSse() {
    const es = new EventSource(withPinQuery("/events"));
    es.addEventListener("state", (ev) => {
      try {
        const incoming = JSON.parse(ev.data);
        if (typeof incoming.serverNowMs === "number") {
          RND.setServerClockOffsetMs(incoming.serverNowMs - Date.now());
        }
        if (incoming.biblesInfo) {
          biblesInfo = incoming.biblesInfo;
          syncBibleSelectorOptions();
          if (document.getElementById("bibleManagerModal").classList.contains("open")) {
            renderBibleManagerModal();
          }
        }
        if (incoming.updateInfo) {
          updateInfo = incoming.updateInfo;
          refreshUpdatePill();
          if (document.getElementById("aboutModal").classList.contains("open")) {
            renderAboutUpdateModal();
          }
        }
        const norm = ensureStateDefaults(incoming);
        // Evitar que un eco SSE atrasado sobrescriba teclas/sliders mientras hay un guardado local pendiente
        const hasPendingLocalWrite = (saveDebounce !== null || inFlightSaves > 0);
        if (hasPendingLocalWrite) {
          return;
        }
        if (!appState || (norm.revision || 0) >= (appState.revision || 0)) {
          appState = norm;
          if (appState.assets) RND.injectCustomFonts(appState.assets);
          if (!selectedLiveItem() && appState.items && appState.items.length) selectedId = appState.items[0].id;
          for (const id of Array.from(draftItems.keys())) {
            const live = appState.items.find(x => x.id === id);
            if (!live || !live.visible) draftItems.delete(id);
          }
          renderRundown();
          if (!isDragging) renderStage();
          updateTopControls();
          const activeEl = document.activeElement;
          if (!activeEl || !activeEl.closest || !activeEl.closest("#inspectorBody")) {
            renderInspector();
          }
          if (bottomTab === "bible") renderBibleVersesPanel();
        }
      } catch (_) {}
    });
    es.addEventListener("obs", (ev) => {
      try {
        const obs = JSON.parse(ev.data);
        if (obs && obs.obsLayer) {
          if (serverInfo) serverInfo.obsLayer = obs.obsLayer;
          updateObsAttachUi(obs.obsLayer);
        }
      } catch (_) {}
    });
    es.addEventListener("messages", () => {
      if (typeof window.__msgLoad === "function") {
        window.__msgLoad();
      }
    });
    es.onerror = () => { es.close(); setTimeout(connectSse, 2500); };
  }

  function persistState(immediate) {
    // Nunca mutar appState.revision localmente: la revisión del servidor C++ es la única fuente autoritativa
    if (!serverOnline) {
      appState.revision = (appState.revision || 0) + 1;
      try { localStorage.setItem("jvera_overlays_demo_state", JSON.stringify(appState)); } catch (_) {}
      return;
    }
    const pushNow = () => {
      saveDebounce = null;
      const payload = Object.assign({}, appState);
      delete payload.assets;
      delete payload.biblesInfo;
      delete payload.updateInfo;
      delete payload.serverNowMs;
      delete payload.obsStreaming;
      inFlightSaves++;
      apiFetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }).then(r => r.ok ? r.json() : null).then(j => {
        if (j && typeof j.revision === "number" && appState) {
          appState.revision = j.revision;
        }
      }).catch(() => {}).finally(() => {
        inFlightSaves = Math.max(0, inFlightSaves - 1);
      });
    };
    if (saveDebounce) clearTimeout(saveDebounce);
    if (immediate) pushNow();
    else saveDebounce = setTimeout(pushNow, 90);
  }

  // --------------------------------------------------------------------------
  // MODOS DE PANTALLA (CULTO vs DISENO) + PESTANAS DEL DOCK INFERIOR
  // --------------------------------------------------------------------------
  window.setViewMode = function (mode) {
    viewMode = mode === "worship" ? "worship" : "design";
    document.body.classList.toggle("mode-worship", viewMode === "worship");
    document.body.classList.toggle("mode-design", viewMode === "design");
    document.getElementById("btnModeWorship").classList.toggle("active", viewMode === "worship");
    document.getElementById("btnModeDesign").classList.toggle("active", viewMode === "design");
    if (viewMode === "worship") {
      window.switchBottomTab("bible");
    }
    saveUiPrefs();
    setTimeout(rescaleStageNow, 40);
  };

  window.toggleCompactStage = function () {
    compactStage = !compactStage;
    document.body.classList.toggle("stage-compact", compactStage);
    document.getElementById("btnCompactStage").classList.toggle("active", compactStage);
    saveUiPrefs();
    setTimeout(rescaleStageNow, 40);
  };

  window.switchBottomTab = function (tab) {
    bottomTab = tab === "bible" ? "bible" : "templates";
    document.getElementById("dtab-templates").classList.toggle("active", bottomTab === "templates");
    document.getElementById("dtab-bible").classList.toggle("active", bottomTab === "bible");
    document.getElementById("pane-templates").classList.toggle("active", bottomTab === "templates");
    document.getElementById("pane-bible").classList.toggle("active", bottomTab === "bible");
    if (bottomTab === "bible") {
      ensureActiveBibleLoaded().then(() => renderBiblePanels());
    } else {
      renderGallery();
    }
    updateDockInfo();
  };

  function updateDockInfo() {
    const el = document.getElementById("dockRightInfo");
    if (!el) return;
    if (bottomTab === "bible") {
      const meta = getBibleMetaById(activeBibleId);
      el.textContent = meta ? `Biblia activa: ${meta.version} (${meta.bookCount || 66} libros, offline)` : "";
    } else {
      const it = getDisplayItem(selectedLiveItem());
      const customCnt = getCustomTemplatesForService(it ? it.service : "lower_third").length;
      el.textContent = `180 Oficiales protegidas • ${customCnt} propia(s) en este servicio`;
    }
  }

  // --------------------------------------------------------------------------
  // BORRADOR SEGURO + UNDO / REDO
  // --------------------------------------------------------------------------
  function selectedLiveItem() {
    if (!appState || !appState.items) return null;
    return appState.items.find(x => x.id === selectedId) || null;
  }

  function getDisplayItem(liveItem) {
    if (!liveItem) return null;
    return draftItems.get(liveItem.id) || liveItem;
  }

  function getEditableSelectedItem() {
    const live = selectedLiveItem();
    if (!live) return null;
    const safeMode = Boolean(appState && appState.settings && appState.settings.safeEditMode);
    if (safeMode && live.visible) {
      if (!draftItems.has(live.id)) {
        draftItems.set(live.id, JSON.parse(JSON.stringify(live)));
      }
      return draftItems.get(live.id);
    }
    return live;
  }

  function isSelectedUsingDraft() {
    const live = selectedLiveItem();
    return Boolean(live && draftItems.has(live.id));
  }

  function pushUndoSnapshot(force) {
    if (!appState) return;
    const now = Date.now();
    if (!force && now - lastHistoryPushMs < 750) return;
    lastHistoryPushMs = now;
    const snap = JSON.stringify({
      items: appState.items,
      brand: appState.brand,
      settings: appState.settings,
      userTemplates: appState.userTemplates
    });
    if (undoStack.length && undoStack[undoStack.length - 1] === snap) return;
    undoStack.push(snap);
    if (undoStack.length > 40) undoStack.shift();
    redoStack.length = 0;
    updateUndoButtons();
  }

  function updateUndoButtons() {
    const bu = document.getElementById("btnUndo");
    const br = document.getElementById("btnRedo");
    if (bu) bu.disabled = undoStack.length === 0;
    if (br) br.disabled = redoStack.length === 0;
  }

  window.undoAction = function () {
    if (!undoStack.length || !appState) return;
    redoStack.push(JSON.stringify({ items: appState.items, brand: appState.brand, settings: appState.settings, userTemplates: appState.userTemplates }));
    const prev = JSON.parse(undoStack.pop());
    appState.items = prev.items;
    appState.brand = prev.brand;
    appState.settings = prev.settings || appState.settings;
    appState.userTemplates = prev.userTemplates || appState.userTemplates;
    draftItems.clear();
    persistState(true);
    renderAll();
    updateUndoButtons();
  };

  window.redoAction = function () {
    if (!redoStack.length || !appState) return;
    undoStack.push(JSON.stringify({ items: appState.items, brand: appState.brand, settings: appState.settings, userTemplates: appState.userTemplates }));
    const next = JSON.parse(redoStack.pop());
    appState.items = next.items;
    appState.brand = next.brand;
    appState.settings = next.settings || appState.settings;
    appState.userTemplates = next.userTemplates || appState.userTemplates;
    draftItems.clear();
    persistState(true);
    renderAll();
    updateUndoButtons();
  };

  window.toggleSafeEditMode = function () {
    if (!appState) return;
    appState.settings.safeEditMode = !appState.settings.safeEditMode;
    if (!appState.settings.safeEditMode) {
      for (const [id, d] of draftItems.entries()) {
        const idx = appState.items.findIndex(x => x.id === id);
        if (idx >= 0) appState.items[idx] = d;
      }
      draftItems.clear();
    }
    persistState(true);
    updateTopControls();
    renderRundown();
    renderStage();
  };

  window.toggleExclusiveChannel = function () {
    if (!appState) return;
    const next = !appState.settings.exclusiveByService;
    appState.settings.exclusiveByService = next;
    appState.settings.exclusiveCrossService = next;
    persistState(true);
    updateTopControls();
    showToast(next ? "⇄ Exclusividad por capa activa (evita choques LT / Biblia)" : "⇄ Modo libre: múltiples capas simultáneas", "info");
  };

  window.toggleBibleInstantAir = function () {
    if (!appState) return;
    appState.settings.bibleInstantAir = !appState.settings.bibleInstantAir;
    persistState(true);
    updateTopControls();
  };

  window.commitSelectedDraft = function () {
    const live = selectedLiveItem();
    if (!live || !draftItems.has(live.id)) return;
    pushUndoSnapshot(true);
    const draft = draftItems.get(live.id);
    draft.visible = live.visible;
    const idx = appState.items.findIndex(x => x.id === live.id);
    if (idx >= 0) appState.items[idx] = draft;
    draftItems.delete(live.id);
    persistState(true);
    renderRundown();
    renderStage();
    updateTopControls();
    showToast("✓ Cambios publicados EN AIRE");
  };

  window.discardSelectedDraft = function () {
    const live = selectedLiveItem();
    if (!live) return;
    draftItems.delete(live.id);
    renderAll();
    showToast("Borrador descartado", "info");
  };

  function afterMutateSelected(immediate, rerenderInsp) {
    if (isSelectedUsingDraft()) {
      renderRundown();
      renderStage();
      updateTopControls();
      if (rerenderInsp) renderInspector();
      return;
    }
    persistState(immediate);
    renderRundown();
    renderStage();
    if (rerenderInsp) renderInspector();
  }

  function renderAll() {
    renderRundown();
    renderStage();
    if (bottomTab === "bible") {
      ensureActiveBibleLoaded().then(() => renderBiblePanels());
    } else {
      renderGallery();
    }
    renderInspector();
    updateTopControls();
    updateUndoButtons();
    updateDockInfo();
  }

  // --------------------------------------------------------------------------
  // ESCALETA Y CANDADO DE PROTECCION DE DISENO
  // --------------------------------------------------------------------------
  function renderAddServiceButtons() {
    const grid = document.getElementById("addServicesGrid");
    grid.innerHTML = CAT.SERVICES.map(s => `
      <button class="add-svc-btn" style="border-left:3px solid ${s.color};" onclick="window.__jveraAddService('${s.id}')" title="${s.desc}">
        <span>${s.icon}</span><span>${s.name}</span>
      </button>
    `).join("");
  }

  window.__jveraAddService = function (serviceId) {
    pushUndoSnapshot(true);
    const item = CAT.createNewOverlayItem(serviceId);
    appState.items.push(item);
    selectedId = item.id;
    galleryTagFilter = "Todos";
    persistState(true);
    if (serviceId === "scripture") bottomTab = "bible";
    else bottomTab = "templates";
    switchBottomTab(bottomTab);
    renderAll();
  };

  function renderRundown() {
    const list = document.getElementById("rundownList");
    const items = (appState && appState.items) || [];
    const liveCount = items.filter(x => x.visible).length;
    document.getElementById("liveCountBadge").textContent = `${liveCount} EN AIRE`;

    if (!items.length) {
      list.innerHTML = `<div style="text-align:center;color:#94a3b8;padding:24px 10px;">Pulsa arriba cualquier servicio para crear tu primer overlay.</div>`;
      return;
    }

    list.innerHTML = items.map((it, idx) => {
      const disp = getDisplayItem(it);
      const svc = CAT.SERVICES.find(s => s.id === it.service) || CAT.SERVICES[0];
      const tpl = CAT.getTemplateById(disp.templateId, it.service, appState.userTemplates);
      const sel = it.id === selectedId;
      const hasDraft = draftItems.has(it.id);
      const isCustomTpl = tpl && !tpl.builtIn;
      return `<div class="rd-item ${sel ? "selected" : ""} ${it.visible ? "is-live" : ""} ${hasDraft ? "has-draft" : ""}" data-rd-id="${esc(it.id)}" style="border-left-color:${svc.color};" onclick="window.__jveraSelect('${escJsAttr(it.id)}')" ondblclick="window.__jveraToggle('${escJsAttr(it.id)}')" title="1 clic: seleccionar • Doble clic: EN AIRE / Quitar">
        <div class="rd-top">
          ${idx < 9 ? `<span class="rd-key">${idx + 1}</span>` : ""}
          <span>${svc.icon}</span>
          <span class="rd-name">${esc(disp.name)}</span>
          ${disp.locked ? `<span title="Diseño bloqueado contra ediciones accidentales" style="font-size:11px;">🔒</span>` : ""}
        </div>
        <div class="rd-sub">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${isCustomTpl ? "⭐ " : ""}${tpl ? esc(tpl.name) : esc(disp.templateId)}</span>
          <span>${hasDraft ? "✏️ Borrador" : (it.visible ? "● EN AIRE" : "Oculto")}</span>
        </div>
        <div class="rd-actions" onclick="event.stopPropagation()">
          <button class="btn live-btn ${it.visible ? "btn-red" : "btn-green"}" onclick="window.__jveraToggle('${escJsAttr(it.id)}')">
            ${it.visible ? "■ Quitar" : "▶ EN AIRE"}
          </button>
          <button class="btn btn-sm ${disp.locked ? "btn-amber" : ""}" title="${disp.locked ? "Desbloquear diseño" : "Bloquear diseño contra cambios accidentales"}" onclick="window.__jveraToggleLock('${escJsAttr(it.id)}')">${disp.locked ? "🔒" : "🔓"}</button>
          <button class="btn btn-sm" title="Subir" onclick="window.__jveraMove('${escJsAttr(it.id)}',-1)">↑</button>
          <button class="btn btn-sm" title="Bajar" onclick="window.__jveraMove('${escJsAttr(it.id)}',1)">↓</button>
          <button class="btn btn-sm" title="Duplicar" onclick="window.__jveraDup('${escJsAttr(it.id)}')">⧉</button>
          <button class="btn btn-sm" style="color:#fca5a5;" title="Eliminar" onclick="window.__jveraDel('${escJsAttr(it.id)}')">✕</button>
        </div>
      </div>`;
    }).join("");
  }

  window.__jveraSelect = function (id) {
    const prev = selectedLiveItem();
    const wasSameId = (selectedId === id);
    selectedId = id;
    const next = selectedLiveItem();
    const serviceChanged = !prev || !next || prev.service !== next.service;
    if (serviceChanged) {
      galleryTagFilter = "Todos";
    }
    if (next && next.service === "scripture" && viewMode === "worship") {
      switchBottomTab("bible");
    }
    // Actualizar .selected sin destruir el DOM de la escaleta para que ondblclick siempre dispare
    document.querySelectorAll("#rundownList .rd-item").forEach(el => {
      el.classList.toggle("selected", el.getAttribute("data-rd-id") === id);
    });
    if (!wasSameId) {
      renderStage();
      if (bottomTab === "bible") {
        ensureActiveBibleLoaded().then(() => renderBiblePanels());
      } else if (serviceChanged) {
        renderGallery();
      } else {
        syncActiveTemplateCard();
      }
      renderInspector();
      updateTopControls();
      updateDockInfo();
    }
  };

  window.__jveraToggleLock = function (id) {
    const it = appState.items.find(x => x.id === id);
    if (!it) return;
    pushUndoSnapshot(true);
    it.locked = !it.locked;
    if (draftItems.has(id)) draftItems.get(id).locked = it.locked;
    persistState(true);
    renderRundown();
    renderStage();
    renderInspector();
  };

  function applyLocalExclusiveChannel(justActivatedId) {
    const s = (appState && appState.settings) || {};
    const exclSame = s.exclusiveByService !== false;
    const exclCross = s.exclusiveCrossService !== false;
    if (!exclSame && !exclCross) return;
    const target = appState.items.find(x => x.id === justActivatedId);
    if (!target) return;
    const excl = ["lower_third", "scripture", "ticker", "countdown"];
    const isFocusLayer = (svc) => (svc === "lower_third" || svc === "scripture");
    for (const it of appState.items) {
      if (it.id === justActivatedId || !it.visible) continue;
      const sameConflict = exclSame && excl.includes(target.service) && it.service === target.service;
      const crossConflict = exclCross && isFocusLayer(target.service) && isFocusLayer(it.service);
      if (sameConflict || crossConflict) {
        it.visible = false;
        draftItems.delete(it.id);
      }
    }
  }

  window.__jveraToggle = function (id) {
    const it = appState.items.find(x => x.id === id);
    if (!it) return;
    pushUndoSnapshot(true);
    if (!it.visible && draftItems.has(id)) {
      const idx = appState.items.findIndex(x => x.id === id);
      appState.items[idx] = draftItems.get(id);
      draftItems.delete(id);
    }
    const cur = appState.items.find(x => x.id === id);
    cur.visible = !cur.visible;
    if (cur.visible) applyLocalExclusiveChannel(id);
    else draftItems.delete(id);
    persistState(true);
    renderRundown();
    renderStage();
    updateTopControls();
    if (bottomTab === "bible") renderBibleVersesPanel();
  };

  window.__jveraMove = function (id, delta) {
    const idx = appState.items.findIndex(x => x.id === id);
    const next = idx + delta;
    if (idx < 0 || next < 0 || next >= appState.items.length) return;
    pushUndoSnapshot(true);
    const [el] = appState.items.splice(idx, 1);
    appState.items.splice(next, 0, el);
    persistState(true);
    renderRundown();
  };

  window.__jveraDup = function (id) {
    const orig = appState.items.find(x => x.id === id);
    if (!orig) return;
    pushUndoSnapshot(true);
    const copy = JSON.parse(JSON.stringify(orig));
    copy.id = "ov-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5);
    copy.name = orig.name + " (copia)";
    copy.visible = false;
    copy.locked = false;
    appState.items.push(copy);
    selectedId = copy.id;
    persistState(true);
    renderAll();
  };

  window.__jveraDel = async function (id) {
    const it = appState.items.find(x => x.id === id);
    if (it && it.locked) {
      const ok = await openConfirmDialog("Eliminar overlay bloqueado", `"${it.name}" tiene el diseño bloqueado (🔒).\n¿Seguro que deseas eliminarlo?`, "Eliminar");
      if (!ok) return;
    }
    pushUndoSnapshot(true);
    draftItems.delete(id);
    appState.items = appState.items.filter(x => x.id !== id);
    if (selectedId === id) selectedId = appState.items.length ? appState.items[0].id : null;
    persistState(true);
    renderAll();
  };

  window.clearAllLive = function () {
    pushUndoSnapshot(true);
    draftItems.clear();
    (appState.items || []).forEach(it => { it.visible = false; });
    persistState(true);
    renderRundown();
    renderStage();
    updateTopControls();
    if (bottomTab === "bible") renderBibleVersesPanel();
  };

  window.toggleSelectedLive = function () {
    const it = selectedLiveItem();
    if (it) window.__jveraToggle(it.id);
  };

  function updateTopControls() {
    const live = selectedLiveItem();
    const disp = getDisplayItem(live);
    const btn = document.getElementById("btnStageLiveToggle");
    const cdBar = document.getElementById("cdLiveBar");
    const draftBar = document.getElementById("draftBar");

    const safeBtn = document.getElementById("btnSafeEdit");
    const exclBtn = document.getElementById("btnExclusive");
    const instBtn = document.getElementById("btnBibleInstant");
    if (safeBtn && appState && appState.settings) safeBtn.classList.toggle("active", Boolean(appState.settings.safeEditMode));
    if (exclBtn && appState && appState.settings) exclBtn.classList.toggle("active", Boolean(appState.settings.exclusiveByService));
    if (instBtn && appState && appState.settings) {
      const on = appState.settings.bibleInstantAir !== false;
      instBtn.classList.toggle("active", on);
      instBtn.textContent = on ? "⚡ Directo al Aire" : "📝 Solo Borrador";
    }
    if (draftBar) draftBar.classList.toggle("show", isSelectedUsingDraft());

    if (!live) {
      btn.disabled = true;
      cdBar.classList.remove("show");
      return;
    }
    btn.disabled = false;
    btn.className = live.visible ? "btn btn-sm btn-red" : "btn btn-sm btn-green";
    btn.textContent = live.visible ? "■ QUITAR DEL AIRE" : "▶ PONER EN AIRE";
    cdBar.classList.toggle("show", disp.service === "countdown");
    updateCountdownBarReadout();
    updateBibleAirBarState();
    updateConnectModal();
    refreshUpdatePill();
  }

  function updateCountdownBarReadout() {
    const disp = getDisplayItem(selectedLiveItem());
    const readout = document.getElementById("cdLiveReadout");
    const btnStart = document.getElementById("btnCdStart");
    const btnPause = document.getElementById("btnCdPause");
    if (!disp || disp.service !== "countdown" || !readout) return;
    const rem = RND.computeRemainingSec(disp.content);
    const isTarget = disp.content && disp.content.countdownMode === "targetTime";
    const running = isTarget ? (rem > 0) : Boolean(disp.content && disp.content.running && rem > 0);
    const fmt = RND.formatMMSS(rem);
    readout.textContent = isTarget ? `⏰ ${fmt}` : (rem <= 0 ? "00:00" : fmt);
    readout.classList.toggle("is-running", running);
    if (btnStart) btnStart.classList.toggle("active", running && !isTarget);
    if (btnPause) btnPause.classList.toggle("active", !running && !isTarget && rem < Number(disp.content.durationSec || 300));
  }

  function updateBibleAirBarState() {
    const clearBtn = document.getElementById("btnBibleClearAir");
    const pageBox = document.getElementById("biblePageControls");
    const pageLbl = document.getElementById("biblePageLbl");
    const scItem = (appState && appState.items || []).find(it => it.service === "scripture" && it.visible)
                || (appState && appState.items || []).find(it => it.service === "scripture");
    const anyScLive = Boolean((appState && appState.items || []).some(it => it.service === "scripture" && it.visible));
    if (clearBtn) clearBtn.style.display = anyScLive ? "" : "none";
    if (pageBox && pageLbl && scItem) {
      const disp = RND.resolveVerseDisplay(getDisplayItem(scItem).content);
      pageBox.style.display = disp.totalPages > 1 ? "inline-flex" : "none";
      pageLbl.textContent = `${disp.pageIndex + 1}/${disp.totalPages}`;
    } else if (pageBox) {
      pageBox.style.display = "none";
    }
  }

  // --------------------------------------------------------------------------
  // ACTUALIZACIONES SEGURAS EN STUDIO (NUNCA MOLESTA CON OVERLAYS EN AIRE)
  // --------------------------------------------------------------------------
  function refreshUpdatePill() {
    const pill = document.getElementById("updatePillBtn");
    if (!pill) return;
    const anyLive = Boolean(appState && (appState.items || []).some(it => it.visible));
    const hasUpd = Boolean(updateInfo && updateInfo.hasUpdate);
    const isSkipped = Boolean(updateInfo && updateInfo.latestVersion && updateInfo.latestVersion === updateInfo.skippedVersion);
    const show = hasUpd && !isSkipped && !anyLive;
    pill.classList.toggle("show", show);
    if (show) {
      pill.textContent = `✨ v${updateInfo.latestVersion}`;
    }
  }

  function renderAboutUpdateModal() {
    const badge = document.getElementById("updBadgeModal");
    const msg = document.getElementById("updMsgModal");
    const card = document.getElementById("updReleaseCard");
    const btn = document.getElementById("btnCheckUpdModal");
    const u = updateInfo || { currentVersion: "1.0.0", hasUpdate: false };

    if (btn) {
      btn.disabled = Boolean(u.checking);
      btn.textContent = u.checking ? "⏳ Comprobando..." : "🔄 Buscar actualizaciones ahora";
    }
    if (!badge || !msg || !card) return;

    if (u.error) {
      badge.textContent = "Aviso";
      msg.textContent = u.error;
      card.style.display = "none";
      return;
    }
    if (u.hasUpdate) {
      badge.textContent = `✨ Nueva: v${u.latestVersion}`;
      badge.style.background = "#143b28";
      badge.style.color = "#86efac";
      msg.textContent = `Tienes v${u.currentVersion} y ya esta disponible v${u.latestVersion}${u.publishedDate ? " (" + u.publishedDate + ")" : ""}.`;
      document.getElementById("updRelTitle").textContent = u.releaseTitle || `JVERA OBS MultiSuite v${u.latestVersion}`;
      document.getElementById("updRelNotes").textContent = u.releaseNotes || "Mejoras de estabilidad y nuevas funciones.";
      const dl = document.getElementById("updDownloadLink");
      dl.href = u.installerDownloadUrl || u.releasePageUrl || "https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/releases";
      dl.textContent = u.installerFileName ? `⬇ Descargar ${u.installerFileName}` : "⬇ Descargar instalador (.exe)";
      document.getElementById("updGithubLink").href = u.releasePageUrl || "https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/releases";
      card.style.display = "flex";
    } else {
      badge.textContent = `✓ Al dia (v${u.currentVersion || "1.0.0"})`;
      badge.style.background = "#143b28";
      badge.style.color = "#4ade80";
      msg.textContent = serverOnline
        ? "Estas usando la version mas reciente de JVERA OBS MultiSuite."
        : "Abre el Estudio desde OBS Studio para comprobar actualizaciones automaticamente.";
      card.style.display = "none";
    }
  }

  window.triggerManualUpdateCheck = async function () {
    if (!serverOnline) {
      renderAboutUpdateModal();
      return;
    }
    const btn = document.getElementById("btnCheckUpdModal");
    if (btn) { btn.disabled = true; btn.textContent = "⏳ Comprobando..."; }
    try {
      await apiFetch("/api/update-check", { method: "POST" });
      setTimeout(async () => {
        const r = await apiFetch("/api/update-info").catch(() => null);
        if (r && r.ok) {
          updateInfo = await r.json();
          refreshUpdatePill();
          renderAboutUpdateModal();
        }
      }, 1500);
    } catch (_) {
      renderAboutUpdateModal();
    }
  };

  window.skipLatestUpdate = async function () {
    if (!serverOnline || !updateInfo || !updateInfo.latestVersion) return;
    const r = await apiFetch("/api/update-skip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: updateInfo.latestVersion })
    });
    if (r.ok) {
      const j = await r.json();
      if (j.updateInfo) updateInfo = j.updateInfo;
      refreshUpdatePill();
      renderAboutUpdateModal();
    }
  };

  // --------------------------------------------------------------------------
  // LIENZO 16:9 ADAPTATIVO + DIFFING + DRAG RESPETANDO CANDADO
  // --------------------------------------------------------------------------
  function rescaleStageNow() {
    const frame = document.getElementById("stageFrame");
    const scaler = document.getElementById("stageScaler");
    if (!frame || !scaler) return;
    const w = frame.clientWidth || 560;
    scaler.style.transform = `scale(${w / 1920})`;
  }

  function setupStageScaler() {
    const frame = document.getElementById("stageFrame");
    new ResizeObserver(rescaleStageNow).observe(frame);
    window.addEventListener("resize", rescaleStageNow);
    rescaleStageNow();
  }

  window.setPreviewBg = function (cls) { document.getElementById("stageFrame").className = "stage-frame " + cls; saveUiPrefs(); };
  window.toggleGuides = function () {
    showGuides = !showGuides;
    document.getElementById("stageGuides").classList.toggle("show", showGuides);
    document.getElementById("btnGuides").classList.toggle("active", showGuides);
    saveUiPrefs();
  };
  window.toggleMobileGuide = function () {
    showMobileGuides = !showMobileGuides;
    document.getElementById("mobileGuides").classList.toggle("show", showMobileGuides);
    document.getElementById("btnMobileGuide").classList.toggle("active", showMobileGuides);
    saveUiPrefs();
  };
  window.toggleVerticalGuide = function () {
    showVerticalGuides = !showVerticalGuides;
    document.getElementById("verticalGuides").classList.toggle("show", showVerticalGuides);
    document.getElementById("btnVerticalGuide").classList.toggle("active", showVerticalGuides);
    saveUiPrefs();
  };
  window.togglePreviewSelected = function () {
    previewSelectedOnStage = !previewSelectedOnStage;
    document.getElementById("btnPreviewSelected").classList.toggle("active", previewSelectedOnStage);
    renderStage();
  };
  window.testSelectedAnim = function () {
    const live = selectedLiveItem();
    if (!live) return;
    const disp = getDisplayItem(live);
    const entry = studioSlots.get(live.id);
    if (!entry) return;
    const inAnim = (disp.animation && disp.animation.in) || "fade";
    entry.animWrap.className = "jv-anim-wrap off-" + inAnim;
    void entry.animWrap.offsetWidth;
    entry.animWrap.className = "jv-anim-wrap is-on";
  };

  function renderStage() {
    const root = document.getElementById("studioStageRoot");
    if (!appState || !root) return;
    const items = appState.items || [];
    const displayList = items.map(it => getDisplayItem(it));
    RND.syncScopedCustomCss(displayList, "jvera-studio-custom-css");

    const visibleIds = new Set();
    for (const live of items) {
      const shouldShow = live.visible || (previewSelectedOnStage && live.id === selectedId);
      if (!shouldShow) continue;
      visibleIds.add(live.id);

      const disp = getDisplayItem(live);
      let entry = studioSlots.get(live.id);

      if (!entry) {
        const slot = document.createElement("div");
        slot.setAttribute("data-jv-id", live.id);
        const badge = document.createElement("div");
        badge.className = "jv-slot-badge";
        const animWrap = document.createElement("div");
        animWrap.className = "jv-anim-wrap is-on";
        slot.appendChild(badge);
        slot.appendChild(animWrap);
        attachDragHandler(slot, live.id);
        root.appendChild(slot);
        entry = { slot, badge, animWrap, lastRenderKey: "" };
        studioSlots.set(live.id, entry);
      }

      const isSel = live.id === selectedId;
      const isDrf = draftItems.has(live.id);
      entry.slot.className = "jv-slot studio-interactive" +
        (isSel ? " studio-selected" : "") +
        (isDrf ? " studio-draft" : "") +
        (disp.locked ? " studio-locked" : "");
      if (entry.badge) {
        const lockTxt = disp.locked ? " 🔒" : "";
        if (isDrf) {
          entry.badge.className = "jv-slot-badge is-draft";
          entry.badge.textContent = "✏️ BORRADOR" + lockTxt;
        } else if (live.visible) {
          entry.badge.className = "jv-slot-badge is-live";
          entry.badge.textContent = "● EN AIRE" + lockTxt;
        } else {
          entry.badge.className = "jv-slot-badge is-preview";
          entry.badge.textContent = "👁 SOLO PREVIO" + lockTxt;
        }
        entry.badge.style.display = (isSel || live.visible) ? "" : "none";
      }
      RND.applySlotTransform(entry.slot, disp);
      entry.animWrap.style.setProperty("--jv-dur", ((disp.animation && disp.animation.durationMs) || 520) + "ms");

      const nextKey = RND.computeItemRenderKey(disp, appState.brand, appState.userTemplates);
      if (nextKey !== entry.lastRenderKey) {
        entry.animWrap.innerHTML = RND.renderInnerCardHtml(disp, appState.brand, rotateTick, appState.userTemplates);
        entry.lastRenderKey = nextKey;
      }
    }

    for (const [id, entry] of studioSlots.entries()) {
      if (!visibleIds.has(id)) {
        entry.slot.remove();
        studioSlots.delete(id);
      }
    }
  }

  function attachDragHandler(slot, itemId) {
    slot.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      if (selectedId !== itemId) {
        selectedId = itemId;
        renderRundown();
        if (bottomTab === "templates") renderGallery();
        renderInspector();
        updateTopControls();
      }
      const target = getEditableSelectedItem();
      if (!target || target.locked) return; // Protegido contra arrastre accidental

      pushUndoSnapshot(true);
      isDragging = true;
      const frame = document.getElementById("stageFrame");
      const rect = frame.getBoundingClientRect();
      const startX = ev.clientX, startY = ev.clientY;
      const origX = Number(target.transform.x || 0), origY = Number(target.transform.y || 0);

      const onMove = (me) => {
        const dxPct = ((me.clientX - startX) / rect.width) * 100;
        const dyPct = ((me.clientY - startY) / rect.height) * 100;
        let nx = Math.max(-5, Math.min(95, origX + dxPct));
        let ny = Math.max(-2, Math.min(94, origY + dyPct));
        // Snap suave a bordes Title Safe 5%/88% y al EJE CENTRAL EXACTO (50%)
        if (showGuides) {
          const wPx = (slot.offsetWidth || Number(target.transform.maxWidth || 820)) * (Number(target.transform.scale || 100) / 100);
          const wPct = (wPx / 1920) * 100;
          const centerX = (100 - wPct) / 2;
          if (Math.abs(nx - centerX) < 1.6) nx = centerX;
          else if (Math.abs(nx - 5) < 1.1) nx = 5;
          if (Math.abs(ny - 5) < 1.1) ny = 5;
          if (Math.abs(ny - 88) < 1.1) ny = 88;
        }
        target.transform.x = Number(nx.toFixed(1));
        target.transform.y = Number(ny.toFixed(1));
        RND.applySlotTransform(slot, target);
        if (inspTab === "pos") {
          const ix = document.getElementById("inpPosX");
          const iy = document.getElementById("inpPosY");
          if (ix) ix.value = target.transform.x;
          if (iy) iy.value = target.transform.y;
        }
        if (!isSelectedUsingDraft()) persistState(false);
        else updateTopControls();
      };

      const onUp = () => {
        isDragging = false;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        afterMutateSelected(true, false);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });
  }

  window.cdControl = function (action) {
    const live = selectedLiveItem();
    if (!live || live.service !== "countdown") return;
    const c = live.content;
    const rem = RND.computeRemainingSec(c);
    const nowSynced = RND.syncedNowMs();
    if (action === "start") {
      const startFrom = rem > 0 ? rem : (c.durationSec || 300);
      c.countdownMode = "duration";
      c.running = true; c.targetEpochMs = nowSynced + startFrom * 1000; c.pausedRemainingSec = startFrom;
    } else if (action === "pause") {
      c.running = false; c.targetEpochMs = 0; c.pausedRemainingSec = rem;
    } else if (action === "reset") {
      c.running = false; c.targetEpochMs = 0; c.pausedRemainingSec = Number(c.durationSec || 300);
    } else if (action === "plus60" || action === "minus60") {
      const next = Math.max(0, rem + (action === "plus60" ? 60 : -60));
      c.pausedRemainingSec = next;
      if (c.running) c.targetEpochMs = nowSynced + next * 1000;
    }
    if (draftItems.has(live.id)) {
      Object.assign(draftItems.get(live.id).content, {
        countdownMode: c.countdownMode, running: c.running,
        targetEpochMs: c.targetEpochMs, pausedRemainingSec: c.pausedRemainingSec
      });
    }
    if (serverOnline) {
      // Reloj autoritativo en C++ (cero desfase entre tablet Wi-Fi y PC de OBS)
      apiFetch(`/api/countdown/${encodeURIComponent(live.id)}/${encodeURIComponent(action)}`, { method: "POST" }).catch(() => persistState(true));
    } else {
      persistState(true);
    }
    renderStage();
    updateCountdownBarReadout();
  };

  // --------------------------------------------------------------------------
  // NAVEGADOR BIBLICO RAPIDO OFFLINE + GESTOR/INSTALADOR DE BIBLIAS
  // --------------------------------------------------------------------------
  function getBibleMetaById(id) {
    return (biblesInfo.installed || []).find(b => b.id === id) || (biblesInfo.installed || [])[0] || null;
  }

  function syncBibleSelectorOptions() {
    const sel = document.getElementById("bibleVersionSelect");
    if (!sel) return;
    const list = biblesInfo.installed || [];
    if (!list.some(b => b.id === activeBibleId)) {
      activeBibleId = biblesInfo.defaultBibleId || (list[0] && list[0].id) || "rvr1909";
    }
    sel.innerHTML = list.map(b =>
      `<option value="${esc(b.id)}" ${b.id === activeBibleId ? "selected" : ""}>${esc(b.version)} — ${esc(b.title.slice(0, 26))}</option>`
    ).join("");
  }

  async function ensureActiveBibleLoaded() {
    if (activeBibleData && activeBibleData.__loadedId === activeBibleId) return activeBibleData;
    const meta = getBibleMetaById(activeBibleId);
    if (!meta || bibleLoading) return activeBibleData;
    bibleLoading = true;
    try {
      const parsed = await BIB.loadBibleUrl(meta.url, activePin ? { headers: { "X-Jvera-Pin": activePin } } : {});
      parsed.__loadedId = meta.id;
      parsed.version = meta.version || parsed.version;
      activeBibleData = parsed;
      updateDockInfo();
    } catch (_) {
      activeBibleData = null;
    } finally {
      bibleLoading = false;
    }
    return activeBibleData;
  }

  // Asegura que tenemos un overlay de tipo "scripture" (si estabas editando otro, reutiliza el de versiculo existente o crea uno)
  function ensureScriptureOverlayItem() {
    const cur = selectedLiveItem();
    if (cur && cur.service === "scripture") return cur;
    const existing = (appState.items || []).find(it => it.service === "scripture");
    if (existing) {
      selectedId = existing.id;
      return existing;
    }
    const created = CAT.createNewOverlayItem("scripture", "sc-01");
    appState.items.push(created);
    selectedId = created.id;
    return created;
  }

  function pushBibleRecent(hit) {
    if (!hit || !hit.reference) return;
    bibRecent = bibRecent.filter(r => r.reference !== hit.reference);
    bibRecent.unshift({
      bookIdx: hit.bookIdx, chapter: hit.chapter,
      verseStart: hit.verseStart, verseEnd: hit.verseEnd,
      reference: hit.reference, version: hit.version, text: hit.text
    });
    if (bibRecent.length > 30) bibRecent.length = 30;
    saveLocalBibleHelpers();
  }

  function applyBiblePassage(hit, forceLive) {
    if (!hit) return;
    const liveItem = ensureScriptureOverlayItem();
    const goLive = Boolean(forceLive);

    pushUndoSnapshot(true);
    if (goLive) {
      draftItems.delete(liveItem.id);
      liveItem.content.reference = hit.reference;
      liveItem.content.version = hit.version || "RV1909";
      liveItem.content.verse = hit.text;
      liveItem.content.pageIndex = 0;
      liveItem.name = `Versículo — ${hit.reference}`;
      liveItem.visible = true;
      applyLocalExclusiveChannel(liveItem.id);
      pushBibleRecent(hit);
      persistState(true);
      renderRundown();
      renderStage();
      renderInspector();
      updateTopControls();
      renderBibleVersesPanel();
    } else {
      const target = getEditableSelectedItem();
      target.content.reference = hit.reference;
      target.content.version = hit.version || "RV1909";
      target.content.verse = hit.text;
      target.content.pageIndex = 0;
      target.name = `Versículo — ${hit.reference}`;
      afterMutateSelected(true, true);
      updateBibleAirBarState();
      renderBibleVersesPanel();
    }
  }

  window.hideScriptureAir = function () {
    if (!appState || !appState.items) return;
    let changed = false;
    for (const it of appState.items) {
      if (it.service === "scripture" && it.visible) {
        it.visible = false;
        draftItems.delete(it.id);
        changed = true;
      }
    }
    if (changed) {
      pushUndoSnapshot(true);
      persistState(true);
      renderRundown();
      renderStage();
      updateTopControls();
      renderBibleVersesPanel();
      showToast("■ Versículo retirado del aire", "info");
    }
  };

  window.stepBiblePage = function (delta) {
    const liveItem = ensureScriptureOverlayItem();
    const target = (appState.settings.bibleInstantAir !== false && liveItem.visible) ? liveItem : getEditableSelectedItem();
    if (!target) return;
    const disp = RND.resolveVerseDisplay(target.content);
    if (disp.totalPages <= 1) return;
    const nextIdx = Math.max(0, Math.min(disp.totalPages - 1, disp.pageIndex + delta));
    if (nextIdx === disp.pageIndex) return;
    target.content.pageIndex = nextIdx;
    if (target === liveItem) {
      draftItems.delete(liveItem.id);
      persistState(true);
      renderStage();
      renderInspector();
      updateTopControls();
    } else {
      afterMutateSelected(true, true);
      updateBibleAirBarState();
    }
  };

  window.onBibleSourceChanged = async function (newId) {
    activeBibleId = newId;
    activeBibleData = null;
    await ensureActiveBibleLoaded();
    renderBiblePanels();

    // Cambio de traduccion al vuelo: si ya hay un versiculo EN AIRE, traducirlo al instante!
    const live = (appState.items || []).find(it => it.service === "scripture" && it.visible);
    if (live && activeBibleData && appState.settings.bibleInstantAir !== false) {
      const hit = BIB.lookupSamePassage(activeBibleData, bibBookIdx, bibChapter, bibSelectedVerses[0] || 1, bibSelectedVerses[bibSelectedVerses.length - 1] || 1);
      if (hit) applyBiblePassage(hit, true);
    }
  };

  window.setTestamentFilter = function (f) {
    bibleTestament = f;
    ["all", "ot", "nt"].forEach(k => document.getElementById("btab-" + k).classList.toggle("active", k === f));
    renderBibleBooksCol();
  };

  window.setBibleRightView = function (v) {
    bibleRightView = v;
    ["chapter", "search", "queue", "recent"].forEach(k => document.getElementById("bvtab-" + k).classList.toggle("active", k === v));
    renderBibleVersesPanel();
  };

  function renderBiblePanels() {
    renderBibleBooksCol();
    renderBibleChaptersCol();
    renderBibleVersesPanel();
  }

  function renderBibleBooksCol() {
    const el = document.getElementById("bibleBooksList");
    if (!el) return;
    if (!activeBibleData) {
      el.innerHTML = `<div style="padding:10px;color:#94a3b8;font-size:11px;">Abre desde OBS o instala una Biblia en 📥 Instalar.</div>`;
      return;
    }
    const books = activeBibleData.books || [];
    el.innerHTML = books.map((b, idx) => {
      const isNt = idx >= 39;
      if (bibleTestament === "ot" && isNt) return "";
      if (bibleTestament === "nt" && !isNt) return "";
      return `<button class="bib-book-btn ${isNt ? "nt" : "ot"} ${idx === bibBookIdx ? "active" : ""}" onclick="window.__bibPickBook(${idx})">
        <span>${esc(b.n)}</span>
        <span style="font-size:9.5px;color:#64748b;">${(b.c || []).length}</span>
      </button>`;
    }).join("");
  }

  function renderBibleChaptersCol() {
    const grid = document.getElementById("bibleChaptersGrid");
    const hdr = document.getElementById("bibleCurBookLbl");
    if (!grid || !activeBibleData) return;
    const book = activeBibleData.books[bibBookIdx];
    if (!book) return;
    if (hdr) hdr.textContent = book.n;
    const chCount = (book.c || []).length;
    if (bibChapter > chCount) bibChapter = 1;
    let html = "";
    for (let c = 1; c <= chCount; c++) {
      html += `<button class="bib-chap-btn ${c === bibChapter ? "active" : ""}" onclick="window.__bibPickChapter(${c})">${c}</button>`;
    }
    grid.innerHTML = html;
  }

  function renderBibleVersesPanel() {
    const el = document.getElementById("bibleVersesList");
    const qCnt = document.getElementById("bibQueueCnt");
    const sCnt = document.getElementById("bibSearchCnt");
    if (qCnt) qCnt.textContent = String(bibQueue.length);
    if (sCnt) sCnt.textContent = String(bibSearchHits.length);
    if (!el) return;

    const activeAirItem = (appState && appState.items || []).find(it => it.service === "scripture" && it.visible);
    const liveRef = activeAirItem ? activeAirItem.content.reference : "";

    if (bibleRightView === "queue") {
      if (!bibQueue.length) {
        el.innerHTML = `<div style="padding:18px;text-align:center;color:#94a3b8;">Tu Cola de Prédica está vacía.<br>Selecciona cualquier versículo y pulsa <strong>📌 +Cola</strong> para preparar los pasajes del culto (se sincroniza automáticamente con tablets Wi-Fi).</div>`;
        return;
      }
      el.innerHTML = `<div style="display:flex;justify-content:flex-end;margin-bottom:4px;">
        <button class="btn btn-sm" style="color:#fca5a5;" onclick="window.__bibClearQueue()">🗑 Limpiar cola</button>
      </div>` + bibQueue.map((h, i) => {
        const isAir = liveRef === h.reference;
        return `<div class="bib-vrow ${isAir ? "is-air" : ""}" onclick="window.__bibSelectFromList('queue',${i},false)" ondblclick="window.__bibSelectFromList('queue',${i},true)">
          <span class="bib-vnum">${i + 1}</span>
          <div style="flex:1;min-width:0;">
            <div class="bib-vref"><span>${esc(h.reference)} (${esc(h.version)})</span>${isAir ? `<span class="bib-air-pill">● EN AIRE</span>` : ""}</div>
            <div class="bib-vtxt">${esc(h.text)}</div>
          </div>
          <div style="display:flex;gap:3px;flex-shrink:0;" onclick="event.stopPropagation()">
            <button class="btn btn-sm" onclick="window.__bibMoveQueue(${i},-1)" title="Subir">↑</button>
            <button class="btn btn-sm" onclick="window.__bibMoveQueue(${i},1)" title="Bajar">↓</button>
            <button class="btn btn-sm" style="color:#fca5a5;" onclick="window.__bibRemoveQueue(${i})" title="Quitar de cola">✕</button>
          </div>
        </div>`;
      }).join("");
      return;
    }

    if (bibleRightView === "recent") {
      if (!bibRecent.length) {
        el.innerHTML = `<div style="padding:18px;text-align:center;color:#94a3b8;">Aqui apareceran los versiculos que proyectes durante el culto.</div>`;
        return;
      }
      el.innerHTML = bibRecent.map((h, i) => {
        const isAir = liveRef === h.reference;
        return `<div class="bib-vrow ${isAir ? "is-air" : ""}" onclick="window.__bibSelectFromList('recent',${i},false)" ondblclick="window.__bibSelectFromList('recent',${i},true)">
          <div style="flex:1;min-width:0;">
            <div class="bib-vref"><span>${esc(h.reference)} (${esc(h.version)})</span>${isAir ? `<span class="bib-air-pill">● EN AIRE</span>` : ""}</div>
            <div class="bib-vtxt">${esc(h.text)}</div>
          </div>
        </div>`;
      }).join("");
      return;
    }

    if (bibleRightView === "search") {
      if (!bibSearchHits.length) {
        el.innerHTML = `<div style="padding:18px;text-align:center;color:#94a3b8;">Escribe una palabra clave (ej. <code>pastor</code>, <code>gracia</code>) en el buscador arriba.</div>`;
        return;
      }
      el.innerHTML = bibSearchHits.map((h, i) => {
        const isAir = liveRef === h.reference;
        return `<div class="bib-vrow ${isAir ? "is-air" : ""}" onclick="window.__bibSelectFromList('search',${i},false)" ondblclick="window.__bibSelectFromList('search',${i},true)">
          <div style="flex:1;min-width:0;">
            <div class="bib-vref"><span>${esc(h.reference)} (${esc(h.version)})</span>${isAir ? `<span class="bib-air-pill">● EN AIRE</span>` : ""}</div>
            <div class="bib-vtxt">${esc(h.text)}</div>
          </div>
        </div>`;
      }).join("");
      return;
    }

    // Vista principal: lista completa de versiculos del capitulo actual
    if (!activeBibleData || !activeBibleData.books[bibBookIdx]) {
      el.innerHTML = `<div style="padding:18px;text-align:center;color:#94a3b8;">Cargando versiculos offline...</div>`;
      return;
    }
    const book = activeBibleData.books[bibBookIdx];
    const verses = (book.c && book.c[bibChapter - 1]) || [];
    const selSet = new Set(bibSelectedVerses);

    el.innerHTML = verses.map((txt, idx) => {
      const vNum = idx + 1;
      const refStr = `${book.n} ${bibChapter}:${vNum}`;
      const isAir = liveRef === refStr;
      const isSel = selSet.has(vNum);
      return `<div class="bib-vrow ${isSel ? "selected" : ""} ${isAir ? "is-air" : ""}" data-vnum="${vNum}"
        onclick="window.__bibClickVerse(event,${vNum})" ondblclick="window.__bibDblClickVerse(${vNum})">
        <span class="bib-vnum">${vNum}</span>
        <div class="bib-vtxt">${esc(txt)}</div>
        ${isAir ? `<span class="bib-air-pill">● EN AIRE</span>` : ""}
      </div>`;
    }).join("");
  }

  window.__bibPickBook = function (idx) {
    bibBookIdx = idx;
    bibChapter = 1;
    bibSelectedVerses = [1];
    bibAnchorVerse = 1;
    bibleRightView = "chapter";
    setBibleRightView("chapter");
    renderBibleBooksCol();
    renderBibleChaptersCol();
  };

  window.__bibPickChapter = function (ch) {
    bibChapter = ch;
    bibSelectedVerses = [1];
    bibAnchorVerse = 1;
    bibleRightView = "chapter";
    setBibleRightView("chapter");
    renderBibleChaptersCol();
  };

  window.__bibClickVerse = function (ev, vNum) {
    if (ev.shiftKey && bibAnchorVerse) {
      const a = Math.min(bibAnchorVerse, vNum);
      const b = Math.min(a + 7, Math.max(bibAnchorVerse, vNum));
      bibSelectedVerses = [];
      for (let k = a; k <= b; k++) bibSelectedVerses.push(k);
    } else if (ev.ctrlKey || ev.metaKey) {
      if (bibSelectedVerses.includes(vNum)) {
        if (bibSelectedVerses.length > 1) bibSelectedVerses = bibSelectedVerses.filter(x => x !== vNum);
      } else {
        bibSelectedVerses.push(vNum);
        bibSelectedVerses.sort((a, b) => a - b);
      }
      bibAnchorVerse = vNum;
    } else {
      bibSelectedVerses = [vNum];
      bibAnchorVerse = vNum;
    }

    const hit = BIB.buildMultiVerseHit(activeBibleData, bibBookIdx, bibChapter, bibSelectedVerses);
    if (hit) {
      // Actualizar clases .selected sin destruir los nodos para que ondblclick siempre funcione
      const selSet = new Set(bibSelectedVerses);
      document.querySelectorAll("#bibleVersesList [data-vnum]").forEach(row => {
        row.classList.toggle("selected", selSet.has(Number(row.getAttribute("data-vnum"))));
      });
      // 1 clic: previsualizar sin interrumpir OBS (si el overlay esta oculto, actualiza el borrador/vista previa)
      const liveItem = ensureScriptureOverlayItem();
      if (!liveItem.visible) {
        const target = getEditableSelectedItem();
        if (target) {
          target.content.reference = hit.reference;
          target.content.version = hit.version || "RV1909";
          target.content.verse = hit.text;
          target.name = `Versículo — ${hit.reference}`;
          afterMutateSelected(false, true);
        }
      }
    }
  };

  window.__bibDblClickVerse = function (vNum) {
    if (!bibSelectedVerses.includes(vNum)) {
      bibSelectedVerses = [vNum];
      bibAnchorVerse = vNum;
    }
    const hit = BIB.buildMultiVerseHit(activeBibleData, bibBookIdx, bibChapter, bibSelectedVerses);
    if (hit) {
      const instant = appState.settings.bibleInstantAir !== false;
      applyBiblePassage(hit, instant);
    }
  };

  window.__bibSelectFromList = function (source, idx, goLive) {
    const arr = source === "queue" ? bibQueue : (source === "recent" ? bibRecent : bibSearchHits);
    const h = arr[idx];
    if (!h) return;
    if (typeof h.bookIdx === "number" && activeBibleData && activeBibleData.books[h.bookIdx]) {
      bibBookIdx = h.bookIdx;
      bibChapter = h.chapter || 1;
      bibSelectedVerses = [h.verseStart || 1];
      bibAnchorVerse = h.verseStart || 1;
      renderBibleBooksCol();
      renderBibleChaptersCol();
    }
    const instant = goLive && (appState.settings.bibleInstantAir !== false);
    applyBiblePassage(h, instant);
  };

  window.__bibMoveQueue = function (idx, delta) {
    const next = idx + delta;
    if (idx < 0 || next < 0 || next >= bibQueue.length) return;
    const [el] = bibQueue.splice(idx, 1);
    bibQueue.splice(next, 0, el);
    if (appState) { appState.bibleQueue = bibQueue; persistState(true); }
    saveLocalBibleHelpers();
    renderBibleVersesPanel();
  };

  window.__bibClearQueue = async function () {
    const ok = await openConfirmDialog("Limpiar Cola de Prédica", "¿Deseas vaciar todos los pasajes de la Cola de Prédica?", "Vaciar cola");
    if (!ok) return;
    bibQueue = [];
    if (appState) { appState.bibleQueue = bibQueue; persistState(true); }
    saveLocalBibleHelpers();
    renderBibleVersesPanel();
    showToast("Cola de Prédica vaciada", "info");
  };

  window.__bibRemoveQueue = function (idx) {
    bibQueue.splice(idx, 1);
    if (appState) { appState.bibleQueue = bibQueue; persistState(true); }
    saveLocalBibleHelpers();
    renderBibleVersesPanel();
  };

  window.addCurrentVerseToQueue = function () {
    if (!activeBibleData) return;
    const hit = BIB.buildMultiVerseHit(activeBibleData, bibBookIdx, bibChapter, bibSelectedVerses);
    if (!hit) return;
    if (!bibQueue.some(x => x.reference === hit.reference)) {
      bibQueue.push(hit);
      if (appState) { appState.bibleQueue = bibQueue; persistState(true); }
      saveLocalBibleHelpers();
      showToast(`📌 ${hit.reference} agregado a Cola de Prédica`);
    } else {
      showToast(`${hit.reference} ya está en tu Cola`, "info");
    }
    renderBibleVersesPanel();
  };

  window.onBibleQueryInput = function (q) {
    if (bibleSearchTimer) clearTimeout(bibleSearchTimer);
    bibleSearchTimer = setTimeout(async () => {
      await ensureActiveBibleLoaded();
      if (!activeBibleData) return;
      const trimmed = String(q || "").trim();
      if (!trimmed) {
        setBibleRightView("chapter");
        return;
      }

      // 1. Si coincide con una cita ("jn3:16", "sal 23", "1co13:4-7"), navegar en vivo al libro/capitulo/versiculo!
      const parsed = BIB.parseReference(activeBibleData, trimmed);
      if (parsed) {
        bibBookIdx = parsed.bookIdx;
        bibChapter = parsed.chapter;
        bibSelectedVerses = [];
        for (let v = parsed.verseStart; v <= parsed.verseEnd; v++) bibSelectedVerses.push(v);
        bibAnchorVerse = parsed.verseStart;
        bibleRightView = "chapter";
        ["chapter", "search", "queue", "recent"].forEach(k => document.getElementById("bvtab-" + k).classList.toggle("active", k === "chapter"));
        renderBiblePanels();
        scrollSelectedVerseIntoView();
        return;
      }

      // 2. Si coincide con nombre de libro (sin numero aun, ej. "rom"), seleccionar libro para 2 clics rapidos
      const bookOnly = BIB.findBookIndex(activeBibleData, trimmed);
      if (bookOnly >= 0 && trimmed.length >= 2 && !/\s/.test(trimmed)) {
        bibBookIdx = bookOnly;
        bibChapter = 1;
        bibSelectedVerses = [1];
        renderBibleBooksCol();
        renderBibleChaptersCol();
      }

      // 3. Si tiene >= 3 chars y no es cita numerica, buscar texto completo
      if (trimmed.length >= 3) {
        bibSearchHits = BIB.searchText(activeBibleData, trimmed, 40);
        if (bibSearchHits.length > 0 && bookOnly < 0) {
          setBibleRightView("search");
        } else {
          document.getElementById("bibSearchCnt").textContent = String(bibSearchHits.length);
        }
      }
    }, 90);
  };

  function scrollSelectedVerseIntoView() {
    const first = bibSelectedVerses[0];
    const row = document.querySelector(`#bibleVersesList [data-vnum="${first}"]`);
    if (row) row.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  window.onBibleKeyDown = async function (ev) {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      await window.stepBibleVerse(ev.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    await ensureActiveBibleLoaded();
    if (!activeBibleData) return;

    const q = (ev.target.value || "").trim();
    const instant = appState.settings.bibleInstantAir !== false;
    const parsed = BIB.parseReference(activeBibleData, q);
    if (parsed) {
      bibBookIdx = parsed.bookIdx;
      bibChapter = parsed.chapter;
      bibSelectedVerses = [];
      for (let v = parsed.verseStart; v <= parsed.verseEnd; v++) bibSelectedVerses.push(v);
      bibAnchorVerse = parsed.verseStart;
      applyBiblePassage(parsed, instant);
      renderBiblePanels();
      scrollSelectedVerseIntoView();
      ev.target.select(); // Listo para teclear la siguiente cita inmediatamente!
      return;
    }
    if (bibleRightView === "search" && bibSearchHits.length) {
      applyBiblePassage(bibSearchHits[0], instant);
      return;
    }
    const curHit = BIB.buildMultiVerseHit(activeBibleData, bibBookIdx, bibChapter, bibSelectedVerses);
    if (curHit) applyBiblePassage(curHit, instant);
  };

  window.stepBibleVerse = async function (delta) {
    await ensureActiveBibleLoaded();
    if (!activeBibleData) return;
    const curRef = BIB.buildMultiVerseHit(activeBibleData, bibBookIdx, bibChapter, bibSelectedVerses);
    if (!curRef) return;
    const nextHit = BIB.stepVerse(activeBibleData, curRef.reference, delta);
    if (!nextHit) return;

    bibBookIdx = nextHit.bookIdx;
    bibChapter = nextHit.chapter;
    bibSelectedVerses = [nextHit.verseStart];
    bibAnchorVerse = nextHit.verseStart;

    const instant = appState.settings.bibleInstantAir !== false;
    const scItem = ensureScriptureOverlayItem();
    // Si Directo al Aire esta activo y la Biblia ya esta EN AIRE (o estamos en Modo Culto), actualiza en vivo al toque!
    applyBiblePassage(nextHit, instant && (scItem.visible || viewMode === "worship"));
    renderBiblePanels();
    scrollSelectedVerseIntoView();
  };

  // --- GESTOR E INSTALADOR DE BIBLIAS (LOCAL 6 FORMATOS + CATALOGO 1-CLIC) ---
  function renderBibleManagerModal() {
    const instEl = document.getElementById("installedBiblesList");
    const catEl = document.getElementById("catalogBiblesList");
    if (!instEl || !catEl) return;

    const installed = biblesInfo.installed || [];
    const installedIds = new Set(installed.map(b => b.id));

    instEl.innerHTML = installed.map(b => {
      const isDef = b.id === biblesInfo.defaultBibleId;
      return `<div class="bib-mgr-row">
        <div style="flex:1;min-width:200px;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong style="color:#fbbf24;">${esc(b.version)}</strong>
            <span style="font-weight:700;">${esc(b.title)}</span>
            ${isDef ? `<span class="bib-air-pill" style="background:#2563eb;">POR DEFECTO</span>` : ""}
            ${b.builtIn ? `<span class="tpl-tag">BASE</span>` : ""}
          </div>
          <div style="font-size:10.5px;color:#94a3b8;margin-top:2px;">
            ${b.bookCount || 66} libros • ${(b.verseCount || 0).toLocaleString()} versiculos • ${esc(b.license || "")}
          </div>
        </div>
        <div style="display:flex;gap:5px;">
          ${!isDef ? `<button class="btn btn-sm btn-blue" onclick="window.__setDefaultBible('${escJsAttr(b.id)}')">★ Por defecto</button>` : ""}
          ${!b.builtIn ? `<button class="btn btn-sm" onclick="window.__renameBible('${escJsAttr(b.id)}')">✎</button>` : ""}
          ${!b.builtIn ? `<button class="btn btn-sm" style="color:#fca5a5;" onclick="window.__deleteBible('${escJsAttr(b.id)}')">🗑</button>` : ""}
        </div>
      </div>`;
    }).join("");

    const catalog = biblesInfo.catalog || [];
    if (!catalog.length) {
      catEl.innerHTML = `<div style="font-size:11px;color:#94a3b8;">Abre el Estudio conectado a OBS Studio para descargar Biblias libres en 1 clic.</div>`;
    } else {
      catEl.innerHTML = catalog.map(c => {
        const already = installedIds.has(c.id);
        return `<div class="bib-mgr-row">
          <div style="flex:1;min-width:220px;">
            <div><strong style="color:#60a5fa;">${esc(c.version)}</strong> — <strong>${esc(c.title)}</strong></div>
            <div style="font-size:10.5px;color:#94a3b8;">Licencia abierta: ${esc(c.license)}</div>
          </div>
          <button id="catbtn-${esc(c.id)}" class="btn btn-sm ${already ? "" : "btn-green"}" ${already ? "disabled" : ""} onclick="window.__installCatalogBible('${escJsAttr(c.id)}')">
            ${already ? "✔ Instalada" : "⬇ Instalar offline"}
          </button>
        </div>`;
      }).join("");
    }
  }

  window.handleBibleFilePicked = function (input) {
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    const msg = document.getElementById("bibleImportStageMsg");
    if (msg) msg.textContent = "Analizando archivo...";

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = BIB.parseImportedBible(String(reader.result || ""), file.name);
        const totalV = parsed.books.reduce((acc, b) => acc + b.c.reduce((a2, ch) => a2 + ch.length, 0), 0);
        pendingBibleImport = { parsed, fileName: file.name, verseCount: totalV };
        document.getElementById("bibleImportSummary").textContent =
          `✔ Archivo valido: ${parsed.books.length} libros y ${totalV.toLocaleString()} versiculos detectados.`;
        document.getElementById("impBibVersion").value = parsed.version || "LOCAL";
        document.getElementById("impBibTitle").value = parsed.title || file.name.replace(/\.[^.]+$/, "");
        document.getElementById("bibleImportConfirmBox").style.display = "flex";
        if (msg) msg.textContent = "";
      } catch (err) {
        pendingBibleImport = null;
        document.getElementById("bibleImportConfirmBox").style.display = "none";
        if (msg) msg.textContent = "";
        showToast("Error leyendo Biblia: " + (err && err.message ? err.message : "Formato no compatible"), "warn");
      }
    };
    reader.readAsText(file, "UTF-8");
  };

  window.cancelPendingBibleImport = function () {
    pendingBibleImport = null;
    document.getElementById("bibleImportConfirmBox").style.display = "none";
  };

  window.confirmInstallPendingBible = async function () {
    if (!pendingBibleImport) return;
    const version = (document.getElementById("impBibVersion").value || "LOCAL").trim().slice(0, 24);
    const title = (document.getElementById("impBibTitle").value || version).trim().slice(0, 80);
    const setDefault = Boolean(document.getElementById("impBibDefault").checked);
    const parsed = pendingBibleImport.parsed;

    if (serverOnline) {
      const resp = await apiFetch("/api/bibles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: version.toLowerCase().replace(/[^a-z0-9_-]/g, "_"),
          version, title, language: "es",
          license: parsed.license || "Instalada localmente",
          setDefault,
          books: parsed.books
        })
      });
      if (!resp.ok) {
        const e = await resp.json().catch(() => ({}));
        showToast("Error al guardar Biblia: " + (e.error || resp.status), "warn");
        return;
      }
      const j = await resp.json();
      if (j.biblesInfo) biblesInfo = j.biblesInfo;
      activeBibleId = j.id;
      BIB.clearCacheForUrl(j.url);
    } else {
      const id = "local_" + Date.now().toString(36);
      parsed.version = version; parsed.title = title; parsed.__loadedId = id;
      biblesInfo.installed.push({ id, builtIn: false, version, title, language: "es", license: "Local", url: "", bookCount: parsed.books.length, verseCount: pendingBibleImport.verseCount });
      activeBibleId = id;
      activeBibleData = parsed;
    }

    pendingBibleImport = null;
    document.getElementById("bibleImportConfirmBox").style.display = "none";
    syncBibleSelectorOptions();
    renderBibleManagerModal();
    if (serverOnline) {
      activeBibleData = null;
      await ensureActiveBibleLoaded();
    }
    renderBiblePanels();
  };

  window.__installCatalogBible = async function (slug) {
    const btn = document.getElementById("catbtn-" + slug);
    const catItem = (biblesInfo.catalog || []).find(c => c.id === slug);
    if (!catItem || !serverOnline) return;
    if (btn) { btn.disabled = true; btn.textContent = "⏳ Descargando..."; }
    try {
      const dl = await apiFetch("/api/bibles/catalog-download/" + encodeURIComponent(slug));
      if (!dl.ok) {
        const e = await dl.json().catch(() => ({}));
        throw new Error(e.error || "Fallo de descarga (" + dl.status + ")");
      }
      const rawXml = await dl.text();
      if (btn) btn.textContent = "⚙ Procesando...";
      const parsed = BIB.parseImportedBible(rawXml, slug + ".xml");
      const saveResp = await apiFetch("/api/bibles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: catItem.id,
          version: catItem.version,
          title: catItem.title,
          language: catItem.language || "es",
          license: catItem.license,
          setDefault: false,
          books: parsed.books
        })
      });
      if (!saveResp.ok) throw new Error("No se pudo guardar en disco.");
      const j = await saveResp.json();
      if (j.biblesInfo) biblesInfo = j.biblesInfo;
      syncBibleSelectorOptions();
      renderBibleManagerModal();
    } catch (err) {
      if (btn) { btn.disabled = false; btn.textContent = "⬇ Reintentar"; }
      showToast("No se pudo instalar " + catItem.version + ": " + (err && err.message ? err.message : "Error de red"), "warn");
    }
  };

  window.__setDefaultBible = async function (id) {
    if (!serverOnline) return;
    const r = await apiFetch("/api/bibles/meta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, setDefault: true })
    });
    if (r.ok) {
      const j = await r.json();
      if (j.biblesInfo) biblesInfo = j.biblesInfo;
      activeBibleId = id;
      syncBibleSelectorOptions();
      renderBibleManagerModal();
      activeBibleData = null;
      await ensureActiveBibleLoaded();
      renderBiblePanels();
    }
  };

  window.__renameBible = async function (id) {
    const meta = getBibleMetaById(id);
    if (!meta || meta.builtIn) return;
    const newVer = await openPromptDialog("Renombrar sigla de Biblia", "Sigla corta que aparece en la cita (ej. RVR1960, NVI):", meta.version, "Siguiente");
    if (!newVer || !newVer.trim()) return;
    const newTitle = (await openPromptDialog("Nombre completo de la Biblia", "Nombre descriptivo:", meta.title, "Guardar")) || meta.title;
    const r = await apiFetch("/api/bibles/meta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, version: newVer.trim(), title: newTitle.trim() })
    });
    if (r.ok) {
      const j = await r.json();
      if (j.biblesInfo) biblesInfo = j.biblesInfo;
      BIB.clearCacheForUrl(meta.url);
      syncBibleSelectorOptions();
      renderBibleManagerModal();
      showToast("✓ Biblia renombrada");
    }
  };

  window.__deleteBible = async function (id) {
    const meta = getBibleMetaById(id);
    if (!meta || meta.builtIn) return;
    const ok = await openConfirmDialog("Desinstalar Biblia", `¿Desinstalar la Biblia "${meta.version} — ${meta.title}" de tu PC?`, "Desinstalar");
    if (!ok) return;
    const r = await apiFetch("/api/bibles/" + encodeURIComponent(id), { method: "DELETE" });
    if (r.ok) {
      const j = await r.json();
      if (j.biblesInfo) biblesInfo = j.biblesInfo;
      BIB.clearCacheForUrl(meta.url);
      if (activeBibleId === id) { activeBibleId = "rvr1909"; activeBibleData = null; }
      syncBibleSelectorOptions();
      renderBibleManagerModal();
      showToast(`Biblia ${meta.version} desinstalada`, "info");
    }
  };

  // --------------------------------------------------------------------------
  // GALERIA SEPARADA: 180 OFICIALES PROTEGIDAS vs MIS PLANTILLAS PROPIAS
  // --------------------------------------------------------------------------
  function getCustomTemplatesForService(serviceId) {
    return ((appState && appState.userTemplates) || []).filter(t => t.service === serviceId);
  }

  window.setTemplateScope = function (scope) {
    templateScope = scope;
    ["all", "official", "custom"].forEach(k => document.getElementById("src-" + k).classList.toggle("active", k === scope));
    renderGallery();
  };

  window.renderGallery = function () {
    const it = getDisplayItem(selectedLiveItem());
    const service = it ? it.service : "lower_third";
    const officialList = CAT.TEMPLATES_BY_SERVICE[service] || [];
    const customList = getCustomTemplatesForService(service);

    const cntOff = document.getElementById("cntOfficial");
    const cntCus = document.getElementById("cntCustom");
    if (cntOff) cntOff.textContent = String(officialList.length);
    if (cntCus) cntCus.textContent = String(customList.length);

    const tags = ["Todos", ...Array.from(new Set([...customList.map(t => t.tag), ...officialList.map(t => t.tag)].filter(Boolean)))];
    document.getElementById("galleryFilterPills").innerHTML = tags.map(t =>
      `<button class="g-pill ${t === galleryTagFilter ? "active" : ""}" onclick="window.__jveraSetTag('${escJsAttr(t)}')">${esc(t)}</button>`
    ).join("");

    const q = (document.getElementById("tplSearch").value || "").trim().toLowerCase();
    const matchFilter = (t) => {
      if (galleryTagFilter !== "Todos" && t.tag !== galleryTagFilter) return false;
      if (q && !t.name.toLowerCase().includes(q) && !(t.tag || "").toLowerCase().includes(q)) return false;
      return true;
    };

    const filteredCustom = customList.filter(matchFilter);
    const filteredOfficial = officialList.filter(matchFilter);

    const sampleWidthForTemplate = (svc, variant) => {
      if (svc === "ticker") return 1240;
      if (svc === "scripture") return (variant === "sc-side-ref" || variant === "sc-split-vertical") ? 1140 : 1040;
      if (svc === "countdown") {
        if (variant === "cd-broadcast-bar") return 1160;
        if (variant === "cd-corner-pill") return 560;
        if (variant === "cd-progress-ring") return 540;
        if (variant === "cd-split-logo") return 860;
        return 740;
      }
      if (svc === "bug") return 440;
      if (svc === "giving") {
        if (variant === "gv-banner-bottom") return 1060;
        if (variant === "gv-handle-bar") return 960;
        if (variant === "gv-compact-qr" || variant === "gv-vertical-side") return 440;
        return 680;
      }
      return 720;
    };

    const fallbackScaleForService = (svc) => (
      svc === "ticker" ? 0.14 : (svc === "scripture" ? 0.155 : (svc === "countdown" ? 0.18 : (svc === "bug" ? 0.38 : 0.22)))
    );

    const sampleContent = (service === "scripture")
      ? Object.assign({}, (it ? it.content : CAT.defaultContentForService(service)), {
          verse: (it && it.content && it.content.verse && it.content.verse.length <= 135)
            ? it.content.verse
            : ((it && it.content && it.content.verse) ? it.content.verse.slice(0, 125).trim() + "…" : CAT.defaultContentForService("scripture").verse)
        })
      : (it ? it.content : CAT.defaultContentForService(service));

    const renderCard = (t, isCustom, displayIdx) => {
      const isCur = it && it.templateId === t.id;
      const sampleMaxW = sampleWidthForTemplate(service, t.variant);
      const initScale = fallbackScaleForService(service);
      const sampleItem = {
        service,
        templateId: t.id,
        content: sampleContent,
        transform: { maxWidth: sampleMaxW },
        style: Object.assign({
          primary: "#2563EB", accent: "#F59E0B", bg: "#0F172A", bgOpacity: 93,
          text: "#F8FAFC", textMuted: "#CBD5E1", borderColor: "#3B82F6", borderWidth: 1,
          radius: 14, surface: "satin-grad", shadow: 65, padding: 18, align: "left",
          fontFamily: "Inter", titleSize: 34, subtitleSize: 20, fontWeight: 700,
          letterSpacing: 0.2, lineHeight: 1.32, uppercase: false, textShadow: true, customCss: ""
        }, t.style)
      };
      const miniHtml = RND.renderInnerCardHtml(sampleItem, appState.brand, 0, appState.userTemplates);
      const num = String(displayIdx).padStart(2, "0");
      return `<div class="tpl-card ${isCustom ? "is-custom" : ""} ${isCur ? "active" : ""}" data-tpl-id="${esc(t.id)}" onclick="window.__jveraApplyTemplate('${escJsAttr(t.id)}',false)" ondblclick="window.__jveraApplyTemplate('${escJsAttr(t.id)}',true)" title="1 clic: aplicar en lienzo • Doble clic: aplicar y EN AIRE al instante">
        <span class="tpl-badge-corner">${isCustom ? "⭐ PROPIA" : "🛡 OFICIAL"}</span>
        ${isCustom ? `<div class="tpl-custom-tools" onclick="event.stopPropagation()">
          <button class="tpl-mini-btn" title="Actualizar esta plantilla con el diseño actual" onclick="window.__updateCustomTpl('${escJsAttr(t.id)}')">⟳</button>
          <button class="tpl-mini-btn" title="Renombrar" onclick="window.__renameCustomTpl('${escJsAttr(t.id)}')">✎</button>
          <button class="tpl-mini-btn del" title="Eliminar plantilla propia" onclick="window.__deleteCustomTpl('${escJsAttr(t.id)}')">✕</button>
        </div>` : ""}
        <div class="tpl-thumb">
          <div class="tpl-thumb-scale" style="transform:scale(${initScale});">${miniHtml}</div>
        </div>
        <div class="tpl-meta">
          <span class="tpl-name">${num}. ${esc(t.name)}</span>
          <span class="tpl-tag">${esc(t.tag || "Propia")}</span>
        </div>
      </div>`;
    };

    const grid = document.getElementById("galleryGrid");
    let sectionsHtml = "";

    if (templateScope === "all" || templateScope === "custom") {
      sectionsHtml += `<div>
        <div class="tpl-group-hdr custom">
          <span>⭐ Mis Plantillas Personalizadas (${filteredCustom.length})</span>
          <span style="font-size:10px;text-transform:none;font-weight:600;color:#fde68a;">Separadas de las oficiales • editables y exportables</span>
        </div>
        ${filteredCustom.length
          ? `<div class="tpl-cards-grid" style="margin-top:8px;">${filteredCustom.map((t, i) => renderCard(t, true, i + 1)).join("")}</div>`
          : `<div style="padding:14px;color:#94a3b8;font-size:11.5px;background:#141824;border:1px dashed #475569;border-radius:9px;margin-top:8px;">
              Aún no has creado plantillas propias para este servicio. Personaliza colores, fuente o posición y pulsa <strong>⭐ Guardar como Mi Plantilla</strong> para crear la primera sin tocar las 30 oficiales.
            </div>`}
      </div>`;
    }

    if (templateScope === "all" || templateScope === "official") {
      sectionsHtml += `<div>
        <div class="tpl-group-hdr">
          <span>🛡 Plantillas Oficiales Protegidas (${filteredOfficial.length} de 30)</span>
          <span style="font-size:10px;text-transform:none;font-weight:600;color:#94a3b8;">1 clic: aplicar • Doble clic: EN AIRE al instante • Solo lectura</span>
        </div>
        <div class="tpl-cards-grid" style="margin-top:8px;">${filteredOfficial.map((t) => renderCard(t, false, officialList.indexOf(t) + 1)).join("")}</div>
      </div>`;
    }

    grid.innerHTML = sectionsHtml;
    requestAnimationFrame(fitGalleryThumbs);
    updateDockInfo();
  };

  // Escalado matematico exacto por tarjeta: garantiza 0% recortes horizontales o verticales en las 180 miniaturas
  function fitGalleryThumbs() {
    const thumbs = document.querySelectorAll("#galleryGrid .tpl-thumb");
    thumbs.forEach(thumb => {
      const scaler = thumb.querySelector(".tpl-thumb-scale");
      const card = scaler && scaler.firstElementChild;
      if (!scaler || !card) return;
      const availW = Math.max(80, thumb.clientWidth - 18);
      const availH = Math.max(36, thumb.clientHeight - 28);
      const natW = card.offsetWidth || 720;
      const natH = card.offsetHeight || 160;
      if (natW > 0 && natH > 0) {
        const sc = Math.min(availW / natW, availH / natH, 0.52);
        scaler.style.transform = `scale(${Math.max(0.08, sc).toFixed(4)})`;
      }
    });
  }

  function syncActiveTemplateCard() {
    const it = getDisplayItem(selectedLiveItem());
    const curId = it ? it.templateId : "";
    document.querySelectorAll("#galleryGrid .tpl-card").forEach(el => {
      el.classList.toggle("active", el.getAttribute("data-tpl-id") === curId);
    });
  }

  window.__jveraSetTag = function (tag) { galleryTagFilter = tag; window.renderGallery(); };

  window.__jveraApplyTemplate = function (tplId, goLiveNow) {
    const liveItem = selectedLiveItem();
    if (!liveItem) return;
    if (liveItem.locked) {
      showToast("🔒 Overlay bloqueado — desbloquéalo para cambiar su plantilla", "warn");
      return;
    }
    const it = goLiveNow ? liveItem : getEditableSelectedItem();
    if (!it) return;
    const t = CAT.getTemplateById(tplId, it.service, appState.userTemplates);
    if (!t) return;
    pushUndoSnapshot(true);
    const keepColors = document.getElementById("chkKeepColors").checked;
    const prevStyle = Object.assign({}, it.style);

    it.templateId = t.id;
    it.style = Object.assign({}, it.style, JSON.parse(JSON.stringify(t.style)));
    if (keepColors) {
      it.style.primary = prevStyle.primary; it.style.accent = prevStyle.accent;
      it.style.bg = prevStyle.bg; it.style.text = prevStyle.text;
      it.style.textMuted = prevStyle.textMuted; it.style.borderColor = prevStyle.borderColor;
      it.style.fontFamily = prevStyle.fontFamily;
    }
    it.animation.in = t.animIn || it.animation.in;
    it.animation.out = t.animOut || it.animation.out;

    // Restablecer posición base limpia de la plantilla o centrado matemático exacto (evita quedar "chueco")
    const svcDef = CAT.defaultTransformForService(it.service);
    const targetPos = Object.assign({}, svcDef, t.pos || {});
    it.transform.maxWidth = targetPos.maxWidth;
    it.transform.y = targetPos.y;
    if (targetPos.scale !== undefined) it.transform.scale = targetPos.scale;
    const shouldAutoCenter = (!t.pos && (it.service === "scripture" || it.service === "countdown" || it.service === "ticker")) ||
                             (t.style && t.style.align === "center" && it.service !== "bug" && it.service !== "giving");
    it.transform.x = shouldAutoCenter ? RND.computeCenteredX(it) : targetPos.x;

    if (goLiveNow) {
      draftItems.delete(it.id);
      it.visible = true;
      applyLocalExclusiveChannel(it.id);
      persistState(true);
      renderRundown();
      renderStage();
      renderInspector();
      updateTopControls();
      syncActiveTemplateCard();
      window.testSelectedAnim();
      showToast(`● "${t.name}" EN AIRE`);
    } else {
      // NO reconstruir #galleryGrid en el 1er clic para que ondblclick funcione siempre al 100%
      afterMutateSelected(true, true);
      syncActiveTemplateCard();
      window.testSelectedAnim();
    }
  };

  window.centerSelectedHorizontally = function () {
    const it = getEditableSelectedItem();
    if (!it) return;
    if (it.locked) { showToast("🔒 Desbloquea el diseño para mover este overlay", "warn"); return; }
    pushUndoSnapshot(true);
    it.transform.x = RND.computeCenteredX(it);
    afterMutateSelected(true, true);
    showToast("⫯ Centrado horizontalmente en 1920px", "info");
  };

  window.resetSelectedToFactory = function () {
    const it = getEditableSelectedItem();
    if (!it) return;
    if (it.locked) { showToast("🔒 Desbloquea el diseño antes de restaurar valores de fábrica", "warn"); return; }
    const curTpl = CAT.getTemplateById(it.templateId, it.service, appState.userTemplates);
    const baseId = (curTpl && curTpl.baseOfficialId) || (curTpl && curTpl.builtIn ? curTpl.id : null);
    const factory = CAT.getTemplateById(baseId, it.service);
    if (!factory) return;
    pushUndoSnapshot(true);
    const fresh = CAT.createNewOverlayItem(it.service, factory.id);
    it.templateId = factory.id;
    it.style = fresh.style;
    it.transform = fresh.transform;
    it.animation = fresh.animation;
    afterMutateSelected(true, true);
    syncActiveTemplateCard();
    showToast(`↺ Restaurado a valores de fábrica (${factory.name})`, "info");
  };

  window.openSaveCustomTemplateModal = function () {
    const it = getDisplayItem(selectedLiveItem());
    if (!it) return;
    document.getElementById("ctName").value = `${it.name.replace(/^[^—]+—\s*/, "")} (Propia)`;
    document.getElementById("ctTag").value = "Iglesia";
    openModal("saveTplModal");
    setTimeout(() => document.getElementById("ctName").focus(), 50);
  };

  window.confirmSaveCustomTemplate = function () {
    const it = getDisplayItem(selectedLiveItem());
    const name = (document.getElementById("ctName").value || "").trim();
    const tag = (document.getElementById("ctTag").value || "Iglesia").trim();
    if (!it || !name) return;

    const baseTpl = CAT.getTemplateById(it.templateId, it.service, appState.userTemplates);
    const newId = "usr-" + it.service.slice(0, 2) + "-" + Date.now().toString(36);
    const tplObj = {
      id: newId,
      service: it.service,
      name,
      tag,
      builtIn: false,
      baseOfficialId: (baseTpl && baseTpl.baseOfficialId) || (baseTpl && baseTpl.builtIn ? baseTpl.id : null),
      variant: baseTpl ? baseTpl.variant : "",
      motif: baseTpl ? baseTpl.motif : "accent-bar",
      animIn: it.animation.in,
      animOut: it.animation.out,
      style: JSON.parse(JSON.stringify(it.style)),
      pos: { x: it.transform.x, y: it.transform.y, maxWidth: it.transform.maxWidth, scale: it.transform.scale },
      createdAtMs: Date.now()
    };

    pushUndoSnapshot(true);
    appState.userTemplates = appState.userTemplates || [];
    appState.userTemplates.unshift(tplObj);
    // Asociar el item actual a su nueva plantilla propia
    const target = getEditableSelectedItem();
    if (target) target.templateId = newId;
    persistState(true);
    closeModal("saveTplModal");
    setTemplateScope("custom");
    switchBottomTab("templates");
    renderRundown();
    showToast(`⭐ Plantilla "${name}" guardada en Mis Plantillas`);
  };

  window.__updateCustomTpl = function (tplId) {
    const it = getDisplayItem(selectedLiveItem());
    const tpl = (appState.userTemplates || []).find(t => t.id === tplId);
    if (!it || !tpl) return;
    if (it.service !== tpl.service) { showToast("El overlay seleccionado es de otro servicio", "warn"); return; }
    pushUndoSnapshot(true);
    const curBase = CAT.getTemplateById(it.templateId, it.service, appState.userTemplates);
    tpl.variant = curBase ? curBase.variant : tpl.variant;
    tpl.motif = curBase ? curBase.motif : tpl.motif;
    tpl.style = JSON.parse(JSON.stringify(it.style));
    tpl.pos = { x: it.transform.x, y: it.transform.y, maxWidth: it.transform.maxWidth, scale: it.transform.scale };
    tpl.animIn = it.animation.in;
    tpl.animOut = it.animation.out;
    persistState(true);
    renderGallery();
    showToast(`✓ Plantilla "${tpl.name}" actualizada`);
  };

  window.__renameCustomTpl = async function (tplId) {
    const tpl = (appState.userTemplates || []).find(t => t.id === tplId);
    if (!tpl) return;
    const next = await openPromptDialog("Renombrar Mi Plantilla", "Nuevo nombre para tu plantilla propia:", tpl.name, "Renombrar");
    if (!next || !next.trim()) return;
    pushUndoSnapshot(true);
    tpl.name = next.trim();
    persistState(true);
    renderGallery();
    renderRundown();
    showToast(`✓ Renombrada a "${tpl.name}"`);
  };

  window.__deleteCustomTpl = async function (tplId) {
    const tpl = (appState.userTemplates || []).find(t => t.id === tplId);
    if (!tpl) return;
    const ok = await openConfirmDialog("Eliminar plantilla propia", `¿Eliminar tu plantilla "${tpl.name}"?\n(Las 180 plantillas oficiales nunca se tocan).`, "Eliminar");
    if (!ok) return;
    pushUndoSnapshot(true);
    appState.userTemplates = (appState.userTemplates || []).filter(t => t.id !== tplId);
    persistState(true);
    renderGallery();
    renderRundown();
    showToast(`Plantilla "${tpl.name}" eliminada`, "info");
  };

  // --------------------------------------------------------------------------
  // INSPECTOR DERECHO COMPLETO (CON RESPETO AL CANDADO DE DISENO)
  // --------------------------------------------------------------------------
  window.switchInspTab = function (tab) {
    inspTab = tab;
    ["content", "style", "typo", "pos"].forEach(k => document.getElementById("itab-" + k).classList.toggle("active", k === tab));
    renderInspector();
  };

  function getAllAvailableFonts() {
    const bundled = CAT.BUNDLED_FONTS.map(b => ({ label: b.label, value: b.family }));
    const bundledNames = new Set(CAT.BUNDLED_FONTS.map(b => b.family.toLowerCase()));
    const custom = ((appState && appState.assets) || []).filter(a => a.kind === "font").map(a => ({ label: `⬆ ${a.family} (Importada)`, value: a.family }));
    const sys = systemFonts.filter(f => !bundledNames.has(f.toLowerCase())).map(f => ({ label: f, value: f }));
    return [...bundled, ...custom, ...sys];
  }

  function lockBannerHtml(it) {
    if (!it.locked) return "";
    return `<div class="lock-banner">
      <span>🔒 <strong>Diseño protegido</strong> (solo contenido y EN AIRE habilitados)</span>
      <button class="btn btn-sm" onclick="window.__jveraToggleLock('${escJsAttr(it.id)}')">Desbloquear</button>
    </div>`;
  }

  function renderInspector() {
    const body = document.getElementById("inspectorBody");
    const it = getDisplayItem(selectedLiveItem());
    if (!it) {
      body.innerHTML = `<div style="color:#94a3b8;text-align:center;padding:30px 10px;">Selecciona un overlay de la escaleta para personalizarlo.</div>`;
      return;
    }

    const c = it.content, st = it.style, tr = it.transform, an = it.animation;
    const disAttr = it.locked ? "disabled" : "";

    if (inspTab === "content") {
      let svcFields = "";
      if (it.service === "lower_third") {
        const speakers = (appState && appState.speakerPresets) || [];
        const spkHtml = speakers.map((sp, idx) => `
          <span class="spk-chip" onclick="window.__applySpeakerPreset(${idx})" title="${esc(sp.subtitle || "")}">
            <span>🎤 ${esc(sp.title)}</span>
            <button class="spk-chip-del" onclick="event.stopPropagation();window.__delSpeakerPreset(${idx})" title="Quitar">✕</button>
          </span>
        `).join("");
        const curHide = Number(an.autoHideSec || 0);
        svcFields = `
          <div class="box-card">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="font-size:11px;color:#cbd5e1;">🎤 Directorio de Predicadores</strong>
              <button class="btn btn-sm btn-blue" onclick="window.__saveCurrentSpeakerPreset()">+ Guardar actual</button>
            </div>
            <div class="speaker-chips">${spkHtml || `<span style="font-size:10.5px;color:#94a3b8;">Guarda predicadores frecuentes para cambiarlos en 1 clic.</span>`}</div>
          </div>
          <div class="field"><label>Auto-ocultar rápido (TV Broadcast)</label>
            <div class="quick-pills">
              ${[0, 8, 12, 20].map(sec => `<button class="btn btn-sm ${curHide === sec ? "active" : ""}" onclick="window.__uAnim('autoHideSec',${sec});renderInspector();">${sec === 0 ? "Fijo" : sec + "s"}</button>`).join("")}
            </div>
          </div>
          <div class="field"><label>Etiqueta superior (Kicker)</label><input type="text" value="${esc(c.kicker)}" oninput="window.__uContent('kicker',this.value)" /></div>
          <div class="field"><label>Título principal (Predicador)</label><input type="text" value="${esc(c.title)}" oninput="window.__uContent('title',this.value)" /></div>
          <div class="field"><label>Subtítulo (Cargo / Serie)</label><input type="text" value="${esc(c.subtitle)}" oninput="window.__uContent('subtitle',this.value)" /></div>
          ${assetPickerBlock("Imagen / Foto / Logo", "imageUrl", c.imageUrl)}
        `;
      } else if (it.service === "scripture") {
        const vDisp = RND.resolveVerseDisplay(c);
        svcFields = `
          <button class="btn btn-sm btn-amber" onclick="switchBottomTab('bible')">📖 Abrir Buscador Bíblico Rápido (F7)</button>
          <div class="row2">
            <div class="field"><label>Cita bíblica</label><input type="text" value="${esc(c.reference)}" oninput="window.__uContent('reference',this.value)" /></div>
            <div class="field"><label>Versión</label><input type="text" value="${esc(c.version)}" oninput="window.__uContent('version',this.value)" /></div>
          </div>
          <label class="chk-line"><input type="checkbox" ${c.paginateLong ? "checked" : ""} onchange="window.__uContent('paginateLong',this.checked,true);window.__uContent('pageIndex',0,true);" /> Paginar versículos largos (legible en móvil ≥28px)</label>
          ${vDisp.totalPages > 1 ? `<div class="box-card" style="flex-direction:row;align-items:center;justify-content:space-between;">
            <span style="font-size:11px;font-weight:700;color:#7dd3fc;">Página ${vDisp.pageIndex + 1} de ${vDisp.totalPages}</span>
            <div style="display:flex;gap:5px;">
              <button class="btn btn-sm" onclick="stepBiblePage(-1)">◀ Ant</button>
              <button class="btn btn-sm btn-blue" onclick="stepBiblePage(1)">Sig ▶</button>
            </div>
          </div>` : ""}
          <div class="field"><label>Texto del versículo (Auto-Fit activo en textos largos)</label><textarea style="min-height:115px;" oninput="window.__uContent('verse',this.value)">${esc(c.verse)}</textarea></div>
        `;
      } else if (it.service === "countdown") {
        const mins = Math.floor((c.durationSec || 300) / 60), secs = (c.durationSec || 300) % 60;
        const isTarget = c.countdownMode === "targetTime";
        const hideAfter = Number(c.autoHideAfterFinishSec || 0);
        svcFields = `
          <div class="field"><label>Modo de Cuenta Regresiva</label>
            <select onchange="window.__uContent('countdownMode',this.value,true)">
              <option value="duration" ${!isTarget ? "selected" : ""}>⏱️ Duración fija (minutos / segundos)</option>
              <option value="targetTime" ${isTarget ? "selected" : ""}>⏰ Hasta hora exacta del culto (ej. 11:00)</option>
            </select>
          </div>
          ${isTarget ? `
            <div class="field"><label>Hora de inicio del culto (24h)</label>
              <input type="time" value="${esc(c.targetTimeHHMM || "11:00")}" onchange="window.__uContent('targetTimeHHMM',this.value,true)" />
            </div>
          ` : `
            <div class="row2">
              <div class="field"><label>Minutos</label><input type="number" min="0" max="180" value="${mins}" onchange="window.__uCdDuration(this.value, ${secs})" /></div>
              <div class="field"><label>Segundos</label><input type="number" min="0" max="59" value="${secs}" onchange="window.__uCdDuration(${mins}, this.value)" /></div>
            </div>
          `}
          <div class="field"><label>Auto-ocultar tras llegar a 00:00</label>
            <div class="quick-pills">
              ${[0, 5, 10, 15].map(s => `<button class="btn btn-sm ${hideAfter === s ? "active" : ""}" onclick="window.__uContent('autoHideAfterFinishSec',${s},true)">${s === 0 ? "No ocultar" : "+" + s + "s"}</button>`).join("")}
            </div>
          </div>
          <div class="field"><label>Encabezado</label><input type="text" value="${esc(c.heading)}" oninput="window.__uContent('heading',this.value)" /></div>
          <div class="field"><label>Subtítulo / Invitación</label><input type="text" value="${esc(c.subheading)}" oninput="window.__uContent('subheading',this.value)" /></div>
          <div class="field"><label>Mensaje al llegar a 00:00</label><input type="text" value="${esc(c.finishText)}" oninput="window.__uContent('finishText',this.value)" /></div>
        `;
      } else if (it.service === "ticker") {
        const isRot = c.tickerMode === "rotate";
        const pxSpeed = Number(c.speedPxPerSec || 85);
        const rotSec = Number(c.rotateSec || 5);
        svcFields = `
          <div class="row2">
            <div class="field"><label>Etiqueta izquierda</label><input type="text" value="${esc(c.badge)}" oninput="window.__uContent('badge',this.value)" /></div>
            <div class="field"><label>Separador</label><input type="text" value="${esc(c.separator)}" oninput="window.__uContent('separator',this.value)" /></div>
          </div>
          <div class="field"><label>Anuncios (uno por línea)</label><textarea style="min-height:110px;" oninput="window.__uContent('messages',this.value)">${esc(c.messages)}</textarea></div>
          <div class="row2">
            <div class="field"><label>Modo</label>
              <select onchange="window.__uContent('tickerMode',this.value,true)">
                <option value="scroll" ${!isRot ? "selected" : ""}>Desplazamiento continuo</option>
                <option value="rotate" ${isRot ? "selected" : ""}>Rotar uno por uno</option>
              </select>
            </div>
            ${isRot ? `
              <div class="field"><label>Cambio cada <span class="val">${rotSec}s</span></label><input type="range" min="3" max="20" value="${rotSec}" oninput="window.__uContent('rotateSec',Number(this.value));this.previousElementSibling.querySelector('.val').textContent=this.value+'s'" /></div>
            ` : `
              <div class="field"><label>Velocidad <span class="val">${pxSpeed} px/s</span></label><input type="range" min="40" max="160" step="5" value="${pxSpeed}" oninput="window.__uContent('speedPxPerSec',Number(this.value));this.previousElementSibling.querySelector('.val').textContent=this.value+' px/s'" /></div>
            `}
          </div>
        `;
      } else if (it.service === "bug") {
        svcFields = `
          <div class="field"><label>Etiqueta principal</label><input type="text" value="${esc(c.label)}" oninput="window.__uContent('label',this.value)" /></div>
          <div class="field"><label>Subtexto opcional</label><input type="text" value="${esc(c.sublabel)}" oninput="window.__uContent('sublabel',this.value)" /></div>
          <div class="row2">
            <label class="chk-line"><input type="checkbox" ${c.showClock ? "checked" : ""} onchange="window.__uContent('showClock',this.checked,true)" /> Mostrar reloj</label>
            <div class="field">
              <select onchange="window.__uContent('clockFormat',this.value)">
                <option value="24h" ${c.clockFormat !== "12h" ? "selected" : ""}>Formato 24h (14:30)</option>
                <option value="12h" ${c.clockFormat === "12h" ? "selected" : ""}>Formato 12h (2:30 PM)</option>
              </select>
            </div>
          </div>
          <label class="chk-line"><input type="checkbox" ${c.showSeconds ? "checked" : ""} onchange="window.__uContent('showSeconds',this.checked)" /> Mostrar segundos en reloj</label>
          <label class="chk-line"><input type="checkbox" ${c.showPulse !== false ? "checked" : ""} onchange="window.__uContent('showPulse',this.checked)" /> Punto rojo parpadeante</label>
          <label class="chk-line"><input type="checkbox" ${c.autoShowWithObsStream ? "checked" : ""} onchange="window.__uContent('autoShowWithObsStream',this.checked)" /> Encender automáticamente al transmitir en OBS</label>
          ${assetPickerBlock("Logo de iglesia (offline)", "logoUrl", c.logoUrl)}
        `;
      } else {
        svcFields = `
          <div class="field"><label>Etiqueta superior</label><input type="text" value="${esc(c.kicker)}" oninput="window.__uContent('kicker',this.value)" /></div>
          <div class="field"><label>Título</label><input type="text" value="${esc(c.title)}" oninput="window.__uContent('title',this.value)" /></div>
          <div class="field"><label>Datos (Bizum, IBAN, instrucciones)</label><textarea oninput="window.__uContent('details',this.value)">${esc(c.details)}</textarea></div>
          <div class="field"><label>Redes / Web</label><input type="text" value="${esc(c.handle)}" oninput="window.__uContent('handle',this.value)" /></div>
          <div class="box-card">
            <label style="font-size:11px;font-weight:700;color:#86efac;">✨ Generador QR 100% Offline (SVG nítido)</label>
            <input type="text" value="${esc(c.qrText || "")}" placeholder="Pega URL (ej. https://tuiglesia.org/ofrendas)..." oninput="window.__uContent('qrText',this.value)" />
            <span style="font-size:10px;color:#94a3b8;">Genera tu QR localmente sin webs externas ni caducidad. Si subes imagen abajo, la imagen tiene prioridad.</span>
          </div>
          ${assetPickerBlock("O subir imagen de Código QR propia (offline)", "qrImageUrl", c.qrImageUrl)}
        `;
      }

      body.innerHTML = `
        <div class="field"><label>Nombre en escaleta</label><input type="text" value="${esc(it.name)}" oninput="window.__uName(this.value)" /></div>
        ${svcFields}
      `;
      return;
    }

    if (inspTab === "style") {
      const surfOpts = RND.SURFACES.map(s => `<option value="${s.id}" ${(st.surface || "satin-grad") === s.id ? "selected" : ""}>${s.name}</option>`).join("");
      body.innerHTML = `
        ${lockBannerHtml(it)}
        <div style="display:flex;gap:6px;">
          <button class="btn btn-sm btn-blue" style="flex:1;" ${disAttr} onclick="window.__applyBrandToSelected()">🎨 Marca Iglesia</button>
          <button class="btn btn-sm btn-amber" onclick="openSaveCustomTemplateModal()">⭐ Guardar Propia</button>
        </div>
        <div class="field">
          <label>Material de Superficie (0% lag GPU)</label>
          <select ${disAttr} onchange="window.__uStyle('surface',this.value)">${surfOpts}</select>
        </div>
        <div class="color-grid">
          <div class="color-chip"><span>Primario</span><input type="color" ${disAttr} value="${safeHexColor(st.primary, "#2563EB")}" oninput="window.__uStyle('primary',this.value)" /></div>
          <div class="color-chip"><span>Acento</span><input type="color" ${disAttr} value="${safeHexColor(st.accent, "#F59E0B")}" oninput="window.__uStyle('accent',this.value)" /></div>
          <div class="color-chip"><span>Fondo</span><input type="color" ${disAttr} value="${safeHexColor(st.bg, "#0F172A")}" oninput="window.__uStyle('bg',this.value)" /></div>
          <div class="color-chip"><span>Borde</span><input type="color" ${disAttr} value="${safeHexColor(st.borderColor, "#334155")}" oninput="window.__uStyle('borderColor',this.value)" /></div>
          <div class="color-chip"><span>Texto 1</span><input type="color" ${disAttr} value="${safeHexColor(st.text, "#FFFFFF")}" oninput="window.__uStyle('text',this.value)" /></div>
          <div class="color-chip"><span>Texto 2</span><input type="color" ${disAttr} value="${safeHexColor(st.textMuted, "#CBD5E1")}" oninput="window.__uStyle('textMuted',this.value)" /></div>
        </div>
        ${sliderField("Opacidad fondo", st.bgOpacity ?? 93, 20, 100, "%", "bgOpacity", 1, disAttr)}
        ${sliderField("Redondeo esquinas", st.radius ?? 14, 0, 100, "px", "radius", 1, disAttr)}
        ${sliderField("Grosor borde", st.borderWidth ?? 1, 0, 8, "px", "borderWidth", 1, disAttr)}
        ${sliderField("Sombra", st.shadow ?? 68, 0, 100, "%", "shadow", 1, disAttr)}
        ${sliderField("Espaciado interno", st.padding ?? 20, 6, 48, "px", "padding", 1, disAttr)}
        <div class="field"><label>Alineación</label>
          <div class="row3">
            <button class="btn btn-sm ${st.align === "left" ? "active" : ""}" ${disAttr} onclick="window.__uStyle('align','left',true)">Izq</button>
            <button class="btn btn-sm ${st.align === "center" ? "active" : ""}" ${disAttr} onclick="window.__uStyle('align','center',true)">Centro</button>
            <button class="btn btn-sm ${st.align === "right" ? "active" : ""}" ${disAttr} onclick="window.__uStyle('align','right',true)">Der</button>
          </div>
        </div>
      `;
      return;
    }

    if (inspTab === "typo") {
      const opts = getAllAvailableFonts().map(f => `<option value="${esc(f.value)}" ${st.fontFamily === f.value ? "selected" : ""}>${esc(f.label)}</option>`).join("");
      body.innerHTML = `
        ${lockBannerHtml(it)}
        <div class="field"><label>Tipografía (6 SIL OFL + Windows + importadas)</label><select ${disAttr} onchange="window.__uStyle('fontFamily',this.value)">${opts}</select></div>
        <button class="btn btn-sm btn-blue" ${disAttr} onclick="window.triggerUpload('font')">+ Importar fuente (.ttf / .otf / .woff2)</button>
        ${sliderField("Tamaño principal", st.titleSize ?? 36, 16, 150, "px", "titleSize", 1, disAttr)}
        ${sliderField("Tamaño subtítulo", st.subtitleSize ?? 22, 14, 56, "px", "subtitleSize", 1, disAttr)}
        <div class="field"><label>Peso</label>
          <select ${disAttr} onchange="window.__uStyle('fontWeight',Number(this.value))">
            ${[400, 500, 600, 700, 800, 900].map(w => `<option value="${w}" ${(st.fontWeight || 700) === w ? "selected" : ""}>${w}</option>`).join("")}
          </select>
        </div>
        ${sliderField("Espaciado letras", st.letterSpacing ?? 0, -1, 10, "px", "letterSpacing", 0.5, disAttr)}
        ${sliderField("Altura de línea", st.lineHeight ?? 1.25, 0.9, 2.0, "", "lineHeight", 0.05, disAttr)}
        <label class="chk-line"><input type="checkbox" ${disAttr} ${st.uppercase ? "checked" : ""} onchange="window.__uStyle('uppercase',this.checked)" /> MAYÚSCULAS</label>
        <label class="chk-line"><input type="checkbox" ${disAttr} ${st.textShadow ? "checked" : ""} onchange="window.__uStyle('textShadow',this.checked)" /> Sombra de legibilidad</label>
      `;
      return;
    }

    const animOpts = (cur) => CAT.ANIMATIONS.map(a => `<option value="${a.id}" ${cur === a.id ? "selected" : ""}>${a.name}</option>`).join("");
    body.innerHTML = `
      ${lockBannerHtml(it)}
      <div class="field"><label>Anclaje rápido SMPTE (centrado exacto)</label>
        <div class="anchor-grid">
          <button class="btn btn-sm" ${disAttr} onclick="window.__anchor(5,5)">↖ Arr Izq</button>
          <button class="btn btn-sm" ${disAttr} onclick="window.__anchorCenter(5)">↑ Arr Cen</button>
          <button class="btn btn-sm" ${disAttr} onclick="window.__anchorRight(5)">↗ Arr Der</button>
          <button class="btn btn-sm" ${disAttr} onclick="window.__anchor(5,38)">← Cen Izq</button>
          <button class="btn btn-sm" ${disAttr} onclick="window.__anchorCenter(31)">• Centro</button>
          <button class="btn btn-sm" ${disAttr} onclick="window.__anchorRight(38)">→ Cen Der</button>
          <button class="btn btn-sm" ${disAttr} onclick="window.__anchor(5.5,76)">↙ Aba Izq</button>
          <button class="btn btn-sm" ${disAttr} onclick="window.__anchorCenter(69)">↓ Aba Cen</button>
          <button class="btn btn-sm" ${disAttr} onclick="window.__anchorRight(66)">↘ Aba Der</button>
        </div>
      </div>
      <div class="row2">
        <div class="field"><label>Pos X (%)</label><input id="inpPosX" type="number" step="0.5" ${disAttr} value="${safeNum(tr.x, 5)}" oninput="window.__uTrans('x',Number(this.value))" /></div>
        <div class="field"><label>Pos Y (%)</label><input id="inpPosY" type="number" step="0.5" ${disAttr} value="${safeNum(tr.y, 75)}" oninput="window.__uTrans('y',Number(this.value))" /></div>
      </div>
      ${transSlider("Escala", tr.scale ?? 100, 40, 180, "%", "scale", 1, disAttr)}
      ${transSlider("Ancho tarjeta", tr.maxWidth ?? 820, 240, 1920, "px", "maxWidth", 20, disAttr)}
      ${transSlider("Opacidad", tr.opacity ?? 100, 15, 100, "%", "opacity", 1, disAttr)}
      ${transSlider("Rotación", tr.rotation ?? 0, -25, 25, "°", "rotation", 1, disAttr)}
      <div class="field"><label>Animación ENTRADA</label><select ${disAttr} onchange="window.__uAnim('in',this.value)">${animOpts(an.in)}</select></div>
      <div class="field"><label>Animación SALIDA</label><select ${disAttr} onchange="window.__uAnim('out',this.value)">${animOpts(an.out)}</select></div>
      <div class="row2">
        <div class="field"><label>Duración (ms)</label><input type="number" min="150" max="2000" step="50" ${disAttr} value="${safeNum(an.durationMs, 520)}" oninput="window.__uAnim('durationMs',Number(this.value))" /></div>
        <div class="field"><label>Auto-ocultar C++ (s)</label><input type="number" min="0" max="600" ${disAttr} value="${safeNum(an.autoHideSec, 0)}" oninput="window.__uAnim('autoHideSec',Number(this.value))" /></div>
      </div>
      <div class="field"><label>CSS Personalizado (sanitizado)</label><textarea ${disAttr} placeholder="Ej: border-style: double;" oninput="window.__uStyle('customCss',this.value)">${esc(st.customCss || "")}</textarea></div>
    `;
  }

  function safeHexColor(val, fallback) {
    const s = String(val || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s : (fallback || "#2563EB");
  }
  function safeNum(val, fallback) {
    const n = Number(val);
    return Number.isFinite(n) ? n : (fallback || 0);
  }
  function sliderField(label, val, min, max, unit, key, step = 1, disAttr = "") {
    const v = safeNum(val, min);
    return `<div class="field"><label>${esc(label)} <span class="val">${v}${esc(unit)}</span></label>
      <input type="range" min="${min}" max="${max}" step="${step}" value="${v}" ${disAttr}
        oninput="window.__uStyle('${escJsAttr(key)}',Number(this.value));this.previousElementSibling.querySelector('.val').textContent=this.value+'${escJsAttr(unit)}'" /></div>`;
  }
  function transSlider(label, val, min, max, unit, key, step = 1, disAttr = "") {
    const v = safeNum(val, min);
    return `<div class="field"><label>${esc(label)} <span class="val">${v}${esc(unit)}</span></label>
      <input type="range" min="${min}" max="${max}" step="${step}" value="${v}" ${disAttr}
        oninput="window.__uTrans('${escJsAttr(key)}',Number(this.value));this.previousElementSibling.querySelector('.val').textContent=this.value+'${escJsAttr(unit)}'" /></div>`;
  }
  function assetPickerBlock(label, contentKey, currentUrl) {
    const imgs = ((appState && appState.assets) || []).filter(a => a.kind === "image");
    const quick = imgs.length ? `<div style="display:flex;gap:4px;flex-wrap:wrap;">${imgs.map(a =>
      `<button class="btn btn-sm" onclick="window.__uContent('${escJsAttr(contentKey)}','${escJsAttr(a.url)}',true)">🖼 ${esc(a.name.slice(0, 14))}</button>`
    ).join("")}</div>` : "";
    return `<div class="box-card">
      <label style="font-size:11px;font-weight:700;color:#cbd5e1;">${label}</label>
      <div style="display:flex;gap:5px;">
        <input type="text" value="${esc(currentUrl || "")}" placeholder="Sube imagen local..." oninput="window.__uContent('${contentKey}',this.value)" />
        <button class="btn btn-sm btn-blue" onclick="window.triggerUpload('content:${contentKey}')">Subir</button>
        ${currentUrl ? `<button class="btn btn-sm" onclick="window.__uContent('${contentKey}','',true)">✕</button>` : ""}
      </div>${quick}</div>`;
  }

  // MUTATORS + DIRECTORIO DE PREDICADORES
  window.__saveCurrentSpeakerPreset = function () {
    const it = getDisplayItem(selectedLiveItem());
    if (!it || it.service !== "lower_third") return;
    const title = (it.content.title || "").trim();
    if (!title) return;
    pushUndoSnapshot(true);
    appState.speakerPresets = appState.speakerPresets || [];
    const existingIdx = appState.speakerPresets.findIndex(s => s.title.toLowerCase() === title.toLowerCase());
    const entry = {
      id: "spk-" + Date.now().toString(36),
      kicker: it.content.kicker || "",
      title,
      subtitle: it.content.subtitle || "",
      imageUrl: it.content.imageUrl || ""
    };
    if (existingIdx >= 0) appState.speakerPresets[existingIdx] = entry;
    else appState.speakerPresets.push(entry);
    persistState(true);
    renderInspector();
    showToast(`🎤 Predicador "${title}" guardado en Directorio`);
  };

  window.__applySpeakerPreset = function (idx) {
    const sp = (appState && appState.speakerPresets || [])[idx];
    const it = getEditableSelectedItem();
    if (!sp || !it || it.service !== "lower_third") return;
    pushUndoSnapshot(true);
    it.content.kicker = sp.kicker || "";
    it.content.title = sp.title || "";
    it.content.subtitle = sp.subtitle || "";
    if (sp.imageUrl !== undefined) it.content.imageUrl = sp.imageUrl;
    it.name = `Predicador — ${sp.title}`;
    afterMutateSelected(true, true);
    showToast(`🎤 Cargado: ${sp.title}`, "info");
  };

  window.__delSpeakerPreset = function (idx) {
    if (!appState || !Array.isArray(appState.speakerPresets)) return;
    pushUndoSnapshot(true);
    appState.speakerPresets.splice(idx, 1);
    persistState(true);
    renderInspector();
  };

  window.__uName = function (v) { pushUndoSnapshot(false); const it = getEditableSelectedItem(); if (!it) return; it.name = v; afterMutateSelected(false, false); };
  window.__uContent = function (k, v, re) { pushUndoSnapshot(false); const it = getEditableSelectedItem(); if (!it) return; it.content[k] = v; afterMutateSelected(false, re); };
  window.__uCdDuration = function (m, s) {
    pushUndoSnapshot(true); const it = getEditableSelectedItem(); if (!it) return;
    const total = Math.max(5, Number(m || 0) * 60 + Number(s || 0));
    it.content.durationSec = total; if (!it.content.running) it.content.pausedRemainingSec = total;
    afterMutateSelected(true, true);
  };
  window.__uStyle = function (k, v, re) { const it = getEditableSelectedItem(); if (!it || it.locked) return; pushUndoSnapshot(false); it.style[k] = v; afterMutateSelected(false, re); };
  window.__uTrans = function (k, v) {
    const it = getEditableSelectedItem(); if (!it || it.locked) return;
    pushUndoSnapshot(false);
    // Si estaba centrado en X y cambian el ancho o escala, mantenerlo centrado automaticamente!
    const wasCentered = (k === "maxWidth" || k === "scale") && Math.abs(Number(it.transform.x) - RND.computeCenteredX(it)) < 1.8;
    it.transform[k] = v;
    if (wasCentered) {
      it.transform.x = RND.computeCenteredX(it);
      const ix = document.getElementById("inpPosX");
      if (ix) ix.value = it.transform.x;
    }
    afterMutateSelected(false, false);
  };
  window.__anchor = function (x, y) { const it = getEditableSelectedItem(); if (!it || it.locked) return; pushUndoSnapshot(true); it.transform.x = x; it.transform.y = y; afterMutateSelected(true, true); };
  window.__anchorCenter = function (y) { const it = getEditableSelectedItem(); if (!it || it.locked) return; pushUndoSnapshot(true); it.transform.x = RND.computeCenteredX(it); it.transform.y = y; afterMutateSelected(true, true); };
  window.__anchorRight = function (y) {
    const it = getEditableSelectedItem(); if (!it || it.locked) return; pushUndoSnapshot(true);
    const mw = Number(it.transform.maxWidth || 660) * (Number(it.transform.scale || 100) / 100);
    const wPct = (mw / 1920) * 100;
    it.transform.x = Number(Math.max(5, 95 - wPct).toFixed(2));
    it.transform.y = y;
    afterMutateSelected(true, true);
  };
  window.__uAnim = function (k, v) { const it = getEditableSelectedItem(); if (!it || it.locked) return; pushUndoSnapshot(false); it.animation[k] = v; afterMutateSelected(false, false); if (k === "in") window.testSelectedAnim(); };
  window.__applyBrandToSelected = function () {
    const it = getEditableSelectedItem(); if (!it || it.locked || !appState.brand) return;
    pushUndoSnapshot(true);
    const b = appState.brand;
    it.style.primary = b.primary; it.style.accent = b.accent; it.style.bg = b.bg;
    it.style.text = b.text; it.style.textMuted = b.textMuted || autoMutedForBg(b.bg);
    it.style.borderColor = b.primary; it.style.fontFamily = b.font;
    afterMutateSelected(true, true);
  };

  // SUBIDA IMAGENES / FUENTES
  window.triggerUpload = function (target) {
    pendingUploadTarget = target;
    if (target === "font") document.getElementById("fileFontInput").click();
    else document.getElementById("fileImageInput").click();
  };
  window.handleAssetFilePicked = function (input, kind) {
    const file = input.files && input.files[0]; input.value = ""; if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || "");
      const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
      let finalUrl = dataUrl;
      const familyName = file.name.replace(/\.[^.]+$/, "");
      if (serverOnline) {
        try {
          const resp = await apiFetch("/api/assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, kind, dataBase64: base64 }) });
          if (!resp.ok) {
            const errJ = await resp.json().catch(() => ({}));
            showToast(errJ.error || "No se pudo subir el archivo al servidor local.", "warn");
            return; // Nunca incrustar Base64 multi-MB en appState si falló la subida al servidor
          }
          const j = await resp.json();
          finalUrl = j.url;
          appState.assets = j.assets || appState.assets;
        } catch (_) {
          showToast("Error de red al subir el archivo local.", "warn");
          return;
        }
      } else {
        appState.assets = appState.assets || [];
        appState.assets.push({ name: file.name, family: familyName, kind, url: dataUrl });
      }
      RND.injectCustomFonts(appState.assets);
      if (pendingUploadTarget === "font") {
        const it = getEditableSelectedItem(); if (it && !it.locked) { pushUndoSnapshot(true); it.style.fontFamily = familyName; afterMutateSelected(true, true); }
      } else if (pendingUploadTarget === "brandLogo") {
        document.getElementById("bkLogoUrl").value = finalUrl;
      } else if (pendingUploadTarget && pendingUploadTarget.startsWith("content:")) {
        const k = pendingUploadTarget.split(":")[1];
        const it = getEditableSelectedItem(); if (it) { pushUndoSnapshot(true); it.content[k] = finalUrl; afterMutateSelected(true, true); }
      }
    };
    reader.readAsDataURL(file);
  };

  // MODALES, MARCA (CON CONTRASTE AUTOMATICO WCAG) Y EXPORTACION
  window.openModal = function (id) {
    if (id === "brandModal") {
      const b = appState.brand || {};
      document.getElementById("bkName").value = b.churchName || "";
      document.getElementById("bkPrimary").value = b.primary || "#2563EB";
      document.getElementById("bkAccent").value = b.accent || "#F59E0B";
      document.getElementById("bkBg").value = b.bg || "#0F172A";
      document.getElementById("bkText").value = b.text || "#F8FAFC";
      document.getElementById("bkLogoUrl").value = b.logoUrl || "";
      document.getElementById("bkFont").innerHTML = getAllAvailableFonts().map(f => `<option value="${esc(f.value)}" ${b.font === f.value ? "selected" : ""}>${esc(f.label)}</option>`).join("");
    }
    if (id === "bibleManagerModal") renderBibleManagerModal();
    if (id === "messagesModal" && window.__msgLoad) window.__msgLoad();
    if (id === "connectModal") updateConnectModal();
    if (id === "aboutModal") renderAboutUpdateModal();
    document.getElementById(id).classList.add("open");
  };
  window.closeModal = function (id) { document.getElementById(id).classList.remove("open"); };

  window.saveBrand = function (applyAll) {
    pushUndoSnapshot(true);
    const bgHex = document.getElementById("bkBg").value;
    const textHex = document.getElementById("bkText").value;
    const mutedHex = autoMutedForBg(bgHex);
    appState.brand = {
      churchName: document.getElementById("bkName").value.trim() || "Mi Iglesia",
      primary: document.getElementById("bkPrimary").value,
      accent: document.getElementById("bkAccent").value,
      bg: bgHex,
      text: textHex,
      textMuted: mutedHex,
      font: document.getElementById("bkFont").value,
      logoUrl: document.getElementById("bkLogoUrl").value.trim()
    };
    if (applyAll) {
      for (const it of (appState.items || [])) {
        if (it.locked) continue; // Respeta overlays protegidos
        it.style.primary = appState.brand.primary;
        it.style.accent = appState.brand.accent;
        it.style.bg = appState.brand.bg;
        it.style.text = appState.brand.text;
        it.style.textMuted = mutedHex;
        it.style.borderColor = appState.brand.primary;
        it.style.fontFamily = appState.brand.font;
      }
      draftItems.clear();
    }
    persistState(true);
    closeModal("brandModal");
    renderAll();
  };

  window.exportCustomTemplatesOnly = function () {
    const payload = {
      type: "jvera-user-templates",
      version: 1,
      exportedAt: new Date().toISOString(),
      userTemplates: appState.userTemplates || []
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "jvera-mis-plantillas.json";
    a.click();
  };

  window.handleImportCustomTemplates = function (input) {
    const file = input.files && input.files[0]; input.value = ""; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        const list = Array.isArray(parsed.userTemplates) ? parsed.userTemplates : [];
        if (!list.length) { showToast("El archivo no contiene plantillas propias válidas", "warn"); return; }
        pushUndoSnapshot(true);
        appState.userTemplates = appState.userTemplates || [];
        let added = 0;
        for (const t of list) {
          if (!t || !t.service || !t.name) continue;
          const copy = JSON.parse(JSON.stringify(t));
          copy.builtIn = false;
          if (appState.userTemplates.some(x => x.id === copy.id)) {
            copy.id = "usr-" + copy.service.slice(0, 2) + "-" + Date.now().toString(36) + "-" + added;
          }
          appState.userTemplates.push(copy);
          added++;
        }
        persistState(true);
        closeModal("themesModal");
        setTemplateScope("custom");
        switchBottomTab("templates");
        showToast(`✓ Se importaron ${added} plantilla(s) propia(s)`);
      } catch (_) { showToast("No se pudo leer el archivo JSON", "warn"); }
    };
    reader.readAsText(file);
  };

  window.exportFullShow = function () {
    const clean = JSON.parse(JSON.stringify(appState));
    delete clean.assets; delete clean.biblesInfo; delete clean.updateInfo; delete clean.serverNowMs; delete clean.obsStreaming;
    const blob = new Blob([JSON.stringify(clean, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "jvera-overlays-proyecto.json";
    a.click();
    showToast("⬇ Proyecto exportado (jvera-overlays-proyecto.json)");
  };

  window.handleImportJson = function (input) {
    const file = input.files && input.files[0]; input.value = ""; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        if (Array.isArray(parsed.items)) {
          pushUndoSnapshot(true);
          if (Array.isArray(parsed.userTemplates)) appState.userTemplates = parsed.userTemplates;
          if (Array.isArray(parsed.bibleQueue)) { appState.bibleQueue = parsed.bibleQueue; bibQueue = parsed.bibleQueue; }
          if (Array.isArray(parsed.speakerPresets)) appState.speakerPresets = parsed.speakerPresets;
          appState.items = parsed.items.map(x => RND.normalizeItem(x, appState.userTemplates));
          if (parsed.brand) appState.brand = parsed.brand;
          if (parsed.settings) appState.settings = Object.assign(appState.settings, parsed.settings);
          draftItems.clear();
          selectedId = appState.items.length ? appState.items[0].id : null;
          persistState(true);
          renderAll();
          closeModal("themesModal");
          showToast("✓ Proyecto importado correctamente");
        } else {
          showToast("El archivo JSON no contiene un proyecto válido de JVERA Overlays", "warn");
        }
      } catch (_) { showToast("No se pudo leer el archivo JSON", "warn"); }
    };
    reader.readAsText(file);
  };

  function updateConnectModal() {
    const stageEl = document.getElementById("infoStageUrl");
    const lanEl = document.getElementById("infoLanUrl");
    const pinEl = document.getElementById("infoPinBadge");
    const compEl = document.getElementById("infoCompanionBox");
    const port = (serverInfo && serverInfo.port) || 4480;
    const baseLocal = `http://127.0.0.1:${port}`;
    const sel = selectedLiveItem();
    const selId = sel ? sel.id : "ov-lt-1";

    if (stageEl) stageEl.textContent = (serverInfo && serverInfo.stageUrl) || `${baseLocal}/stage`;
    if (lanEl) {
      lanEl.textContent = (serverInfo && serverInfo.allowLan)
        ? (serverInfo.studioLanAuthUrl || serverInfo.studioLanUrl || `${baseLocal}/studio`)
        : "Solo local (127.0.0.1). Marca 'Permitir control por Wi-Fi' en el Dock de OBS para habilitar tablets.";
    }
    if (pinEl) pinEl.textContent = (serverInfo && serverInfo.pin) ? `PIN Wi-Fi: ${serverInfo.pin}` : "PIN: (ver Dock OBS)";
    if (compEl) {
      compEl.textContent = [
        `Alternar Overlay #1..#9:   ${baseLocal}/api/slot/1/toggle`,
        `Alternar seleccionado:     ${baseLocal}/api/trigger/${selId}/toggle`,
        `Encender seleccionado:     ${baseLocal}/api/trigger/${selId}/on`,
        `Apagar seleccionado:       ${baseLocal}/api/trigger/${selId}/off`,
        `Ocultar TODOS (Pánico):    ${baseLocal}/api/clear`
      ].join("\n");
    }
    if (serverInfo && serverInfo.obsLayer) {
      updateObsAttachUi(serverInfo.obsLayer);
    }
  }

  function updateObsAttachUi(layer) {
    if (!layer || !serverOnline) return;
    const banner = document.getElementById("obsAttachBanner");
    const bTxt = document.getElementById("obsAttachBannerText");
    const curBtn = document.getElementById("obsAttachCurBtn");
    const modalSt = document.getElementById("infoObsLayerStatus");
    const p = layer.presence || "missing";
    const sc = layer.currentScene || "actual";
    const tot = Math.max(1, Number(layer.totalScenes || 1));
    const cnt = Number(layer.scenesWithLayer || 0);

    if (p === "active") {
      if (banner) banner.style.display = "none";
      if (modalSt) {
        modalSt.style.color = "#86efac";
        modalSt.textContent = `✓ Conectado y visible en "${sc}" (${cnt}/${tot} escenas).`;
      }
    } else if (p === "hidden") {
      if (banner) banner.style.display = "flex";
      if (bTxt) bTxt.textContent = `👁 La capa está oculta (ojito apagado) en "${sc}".`;
      if (curBtn) curBtn.textContent = "👁 Activar y Subir Arriba";
      if (modalSt) {
        modalSt.style.color = "#fde68a";
        modalSt.textContent = `👁 Capa oculta (ojito apagado) en "${sc}". Pulsa Conectar para activarla.`;
      }
    } else if (p === "other_scene") {
      if (banner) banner.style.display = "flex";
      if (bTxt) bTxt.textContent = `⚠️ Falta la capa en la escena "${sc}" (solo está en ${cnt}/${tot} escenas).`;
      if (curBtn) curBtn.textContent = "➕ Agregar a esta Escena";
      if (modalSt) {
        modalSt.style.color = "#fde68a";
        modalSt.textContent = `⚠️ Falta en "${sc}" (${cnt}/${tot} escenas conectadas).`;
      }
    } else {
      if (banner) banner.style.display = "flex";
      if (bTxt) bTxt.textContent = `⚠️ Paso 1 pendiente: conecta la capa transparente en OBS ("${sc}") para ver tus gráficos al aire.`;
      if (curBtn) curBtn.textContent = "➕ Conectar Escena Actual";
      if (modalSt) {
        modalSt.style.color = "#fde68a";
        modalSt.textContent = `⚠️ Aún no está agregada en OBS. Pulsa '➕ Conectar Escena Actual' (1 clic).`;
      }
    }
  }

  window.attachOverlayInObs = async function (scope) {
    if (!serverOnline) {
      showToast("Conecta primero OBS Studio para vincular la capa", "warn");
      return;
    }
    try {
      const r = await apiFetch("/api/obs/attach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: scope === "all" ? "all" : "current" })
      });
      const d = await r.json();
      if (!r.ok || !d.ok) {
        showToast((d && d.error) || "No se pudo conectar la capa en OBS", "warn");
        return;
      }
      if (d.obsLayer) {
        if (serverInfo) serverInfo.obsLayer = d.obsLayer;
        updateObsAttachUi(d.obsLayer);
      }
      showToast(
        scope === "all"
          ? `🌐 Capa conectada en ${d.updatedScenes} escena(s) de OBS — revisa el aviso verde en tu vista previa`
          : `✓ Capa conectada arriba de todo en OBS (${d.resolutionLabel || "Auto"}) — revisa el aviso verde`
      );
    } catch (_) {
      showToast("Error de conexión con OBS", "warn");
    }
  };

  window.sendObsTestPulse = async function () {
    if (!serverOnline) return;
    try {
      const r = await apiFetch("/api/obs/test-pulse", { method: "POST" });
      const d = await r.json();
      if (d && d.obsLayer) updateObsAttachUi(d.obsLayer);
      showToast("👁 Señal de prueba enviada a OBS (3 segundos)");
    } catch (_) {
      showToast("No se pudo enviar la señal de prueba", "warn");
    }
  };

  window.copyTextById = function (id) {
    const txt = document.getElementById(id).textContent.trim();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => showToast("📋 Copiado al portapapeles")).catch(() => {});
    }
  };

  // --------------------------------------------------------------------------
  // ATAJOS SEGUROS DE TECLADO (BUSQUEDA RAPIDA + ESC SEGURO CON MODALES)
  // --------------------------------------------------------------------------
  function setupKeyboardShortcuts() {
    window.addEventListener("keydown", (ev) => {
      // 1. F7 o Ctrl+B -> Abre Biblia y enfoca buscador al instante
      if (ev.key === "F7" || ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "b")) {
        ev.preventDefault();
        switchBottomTab("bible");
        const inp = document.getElementById("bibleSearchInput");
        if (inp) { inp.focus(); inp.select(); }
        return;
      }

      // 2. Undo / Redo
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey) {
        const k = ev.key.toLowerCase();
        if (k === "z" && !ev.shiftKey) { ev.preventDefault(); window.undoAction(); return; }
        if (k === "y" || (k === "z" && ev.shiftKey)) { ev.preventDefault(); window.redoAction(); return; }
      }

      // 3. ESC seguro: cierra primero cualquier modal abierto (JAMÁS apaga el aire al cerrar un modal!)
      if (ev.key === "Escape") {
        const openModalEl = document.querySelector(".modal-bg.open");
        if (openModalEl) {
          ev.preventDefault();
          if (openModalEl.id === "dialogModal") window.resolveDialogModal(null);
          else openModalEl.classList.remove("open");
          return;
        }
        if (ev.shiftKey) {
          ev.preventDefault();
          window.clearAllLive();
        }
        return;
      }

      // 4. Alt+1..9 funciona siempre para disparar escaleta incluso dentro de la Biblia
      if (ev.altKey && ev.key >= "1" && ev.key <= "9") {
        ev.preventDefault();
        const idx = Number(ev.key) - 1;
        if (appState && appState.items && appState.items[idx]) window.__jveraToggle(appState.items[idx].id);
        return;
      }

      const tag = (ev.target && ev.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      // 5. En pestaña Biblia: flechas ↑/↓ navegan versículos, ←/→ navegan páginas de versículos largos, Enter/Espacio saca EN AIRE
      if (bottomTab === "bible") {
        if (ev.key === "ArrowDown") { ev.preventDefault(); window.stepBibleVerse(1); return; }
        if (ev.key === "ArrowUp") { ev.preventDefault(); window.stepBibleVerse(-1); return; }
        if (ev.key === "ArrowRight") { ev.preventDefault(); window.stepBiblePage(1); return; }
        if (ev.key === "ArrowLeft") { ev.preventDefault(); window.stepBiblePage(-1); return; }
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          const hit = BIB.buildMultiVerseHit(activeBibleData, bibBookIdx, bibChapter, bibSelectedVerses);
          if (hit) applyBiblePassage(hit, appState.settings.bibleInstantAir !== false);
          return;
        }
        if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key.length === 1 && /[a-zA-Z0-9\u00C0-\u017F]/.test(ev.key)) {
          const inp = document.getElementById("bibleSearchInput");
          if (inp) {
            inp.focus();
            // Dejar que el caracter entre en el input normalmente
          }
          return;
        }
      }

      // 6. Fuera de Biblia, teclas 1-9 disparan escaleta
      if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key >= "1" && ev.key <= "9") {
        const idx = Number(ev.key) - 1;
        if (appState && appState.items && appState.items[idx]) window.__jveraToggle(appState.items[idx].id);
      }
    });
  }

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escJsAttr(s) {
    return esc(String(s ?? "")
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "\\'")
      .replace(/"/g, '\\"')
      .replace(/\n/g, "\\n")
      .replace(/\r/g, ""));
  }

  init();
})();
