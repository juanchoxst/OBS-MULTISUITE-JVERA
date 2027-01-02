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
  let compactStage = false;
  let templateScope = "all";   // "all" | "official" | "custom"
  let galleryTagFilter = "Todos";
  let showGuides = true;
  let showMobileGuides = false;
  let showVerticalGuides = false;
  let previewSelectedOnStage = true;
  let pendingUploadTarget = null;
  let confirmedState = null;
  let deferredState = null;
  let writeQueue = Promise.resolve();
  let conflict = false;
  let remoteGeneration = 0;
  let inFlightSaves = 0;
  let galleryResizeObserver = null;
  let rotateTick = 0;
  let isDragging = false;
  let activePin = "";
  let activeEventSource = null;
  let sseReconnectTimer = null;
  let dialogResolver = null;
  let dialogMode = "confirm";
  let userClearedSelection = false;
  let lastGalleryService = "lower_third";
  let lastSelectedIdBeforeClear = null;
  let explicitTemplatePickId = null;
  let stagePreviewItemId = null;
  let fontFilterQuery = "";
  let rundownDeselectTimer = null;
  let bibDeselectTimer = null;
  let tplDeselectTimer = null;
  let saveUiState = "idle"; // "idle" | "dirty" | "saving" | "saved"
  let hasUnsavedChanges = false;
  let saveUiSavedTimer = null;
  let saveUiDirtyGen = 0;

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
    const valid = ["rundown", "bible", "templates", "edit"].includes(pane) ? pane : "bible";
    document.body.classList.remove("mob-view-rundown", "mob-view-stage", "mob-view-bible", "mob-view-templates", "mob-view-edit");
    document.body.classList.add("mob-view-" + valid);
    document.querySelectorAll("#mobileTabBar [data-mob-view]").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-mob-view") === valid);
    });
    if (valid === "bible") window.switchBottomTab("bible");
    if (valid === "templates") {
      if (!selectedLiveItem() && appState && appState.items && appState.items.length) {
        userClearedSelection = false;
        selectedId = appState.items[0].id;
      }
      window.switchBottomTab("templates");
      renderMobileOverlayBar();
      setTimeout(() => { rescaleStageNow(); fitGalleryThumbs(); }, 40);
    }
    if (valid === "edit") {
      if (!selectedLiveItem() && appState && appState.items && appState.items.length) {
        userClearedSelection = false;
        selectedId = appState.items[0].id;
      }
      renderMobileOverlayBar();
      renderInspector();
      setTimeout(rescaleStageNow, 40);
    }
  };

  window.openTemplatesForSelected = function () {
    if (window.innerWidth <= 1024) {
      window.setMobilePane("templates");
      return;
    }
    window.switchBottomTab("templates");
    const grid = document.getElementById("galleryGrid");
    if (grid) grid.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  window.__jveraMobQuickJump = function (ev, id, targetPane) {
    if (ev) ev.stopPropagation();
    userClearedSelection = false;
    explicitTemplatePickId = null;
    selectedId = id;
    if (targetPane === "templates" || targetPane === "edit") {
      previewSelectedOnStage = true;
      stagePreviewItemId = id;
    }
    renderRundown();
    renderStage();
    renderInspector();
    updateTopControls();
    window.setMobilePane(targetPane);
  };

  function renderMobileOverlayBar() {
    const bar = document.getElementById("mobileOverlayBar");
    if (!bar || !appState) return;
    const items = appState.items || [];
    bar.innerHTML = items.map(it => {
      const disp = getDisplayItem(it);
      const svc = getRundownService(it);
      const isSel = it.id === selectedId;
      const sub = getRundownSubtitle(disp).trim();
      const shortLbl = sub ? `${svc.name}: ${sub.slice(0, 12)}` : svc.name;
      return `<button type="button" class="mob-ov-chip ${isSel ? "active" : ""} ${it.visible ? "is-live" : ""}" onclick="window.__jveraMobPickOverlay('${escJsAttr(it.id)}')">
        ${it.visible ? `<span class="mob-live-dot"></span>` : ""}
        <span>${svc.icon}</span>
        <span>${esc(shortLbl)}</span>
      </button>`;
    }).join("");
  }

  window.__jveraMobPickOverlay = function (id) {
    if (selectedId === id) return;
    userClearedSelection = false;
    explicitTemplatePickId = null;
    stagePreviewItemId = id;
    previewSelectedOnStage = true;
    selectedId = id;
    galleryTagFilter = "Todos";
    renderRundown();
    renderStage();
    renderGallery();
    renderInspector();
    updateTopControls();
    updateDockInfo();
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
  let bibleSession = null;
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

  function isLoopbackHost() {
    const h = (window.location && window.location.hostname || "").toLowerCase();
    return h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
  }

  function forceRemoteLogout(reason) {
    if (activeEventSource) {
      try { activeEventSource.close(); } catch (_) {}
      activeEventSource = null;
    }
    if (sseReconnectTimer) {
      clearTimeout(sseReconnectTimer);
      sseReconnectTimer = null;
    }
    activePin = "";
    try { sessionStorage.removeItem("jvera_lan_pin"); } catch (_) {}
    document.querySelectorAll(".modal-bg.open").forEach(m => m.classList.remove("open"));
    showPinLock(reason || "Sesión cerrada: el PIN cambió o el servidor Wi-Fi se reinició.");
  }

  function apiFetch(url, options) {
    const opts = Object.assign({}, options || {});
    opts.headers = Object.assign({}, opts.headers || {});
    if (activePin) opts.headers["X-Jvera-Pin"] = activePin;
    return fetch(url, opts).then(resp => {
      if (resp.status === 401 && url !== "/api/auth/login" && url !== "/api/auth-check") {
        const isRemote = (serverInfo && serverInfo.isLocalHost === false) || !isLoopbackHost();
        if (isRemote) {
          forceRemoteLogout("Sesión cerrada: el PIN cambió o el acceso Wi-Fi fue revocado.");
        }
      }
      return resp;
    });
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
    const btn = document.getElementById("btnSubmitPin");
    const candidate = (inp && inp.value || "").trim();
    if (candidate.length < 4) {
      if (err) err.textContent = "Ingresa el PIN de acceso (4 a 8 dígitos).";
      if (inp) inp.focus();
      return;
    }
    if (btn) { btn.disabled = true; btn.textContent = "Verificando..."; }
    if (err) err.textContent = "";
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
        if (err) err.textContent = "PIN incorrecto. Verifica el código en el panel de OBS.";
      }
    } catch (_) {
      if (err) err.textContent = "No se pudo contactar con el servidor de OBS.";
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "Entrar al Estudio"; }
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
    document.body.classList.toggle("stage-compact", compactStage);
    document.body.classList.add("mob-view-rundown");
    const bc = document.getElementById("btnCompactStage");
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
    if (keepChk) keepChk.addEventListener("change", () => { saveUiPrefs(); if (bottomTab === "templates") window.renderGallery(); });
    const dlgInp = document.getElementById("dlgInput");
    if (dlgInp) dlgInp.addEventListener("keydown", e => { if (e.key === "Enter") window.confirmDialogModal(); });

    const pinInp = document.getElementById("pinInput");
    if (pinInp) pinInp.addEventListener("keydown", e => { if (e.key === "Enter") window.submitLanPin(); });

    // Cerrar popovers al hacer clic fuera
    document.addEventListener("click", () => {
      ["guidesPopover", "stageOptsPopover", "addServicesGrid", "rdCardMenu"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.remove("open");
      });
    });

    // Avisar antes de cerrar pestaña si hay cambios en borrador sin guardar (Opción A)
    window.addEventListener("beforeunload", (ev) => {
      if (hasUnsavedChanges || inFlightSaves) {
        ev.preventDefault();
        ev.returnValue = "";
      }
    });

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
      if (bibleSession) bibleSession.setActive(activeBibleId, null);
    }
    if (raw.updateInfo) {
      updateInfo = raw.updateInfo;
    }
    appState = ensureStateDefaults(raw);
    confirmedState = copyState(appState);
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
    confirmedState = copyState(appState);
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
    st.templateOverrides = (st.templateOverrides && typeof st.templateOverrides === "object" && !Array.isArray(st.templateOverrides))
      ? st.templateOverrides
      : {};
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

  function preloadBundledFonts() {
    if (!document.fonts || !document.fonts.load) return;
    const families = (CAT.BUNDLED_FONTS || []).map(f => f.family);
    const weights = ["400", "500", "600", "700"];
    const jobs = [];
    for (const fam of families) {
      for (const w of weights) {
        jobs.push(document.fonts.load(`${w} 16px "${fam}"`).catch(() => {}));
      }
    }
    Promise.all(jobs).then(() => {
      if (inspTab === "style" || inspTab === "typo") renderInspector();
      fitGalleryThumbs();
    }).catch(() => {});
  }

  function finishStartup() {
    if (appState.assets) RND.injectCustomFonts(appState.assets);
    preloadBundledFonts();
    if (appState.items && appState.items.length) selectedId = appState.items[0].id;
    syncBibleSelectorOptions();
    if (window.innerWidth <= 1024) {
      window.setMobilePane("rundown");
    }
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
    if (sseReconnectTimer) { clearTimeout(sseReconnectTimer); sseReconnectTimer = null; }
    if (activeEventSource) {
      try { activeEventSource.close(); } catch (_) {}
      activeEventSource = null;
    }
    const es = new EventSource(withPinQuery("/events"));
    activeEventSource = es;
    es.addEventListener("auth_revoked", (ev) => {
      let reason = "Sesión cerrada: el PIN cambió o el servidor Wi-Fi se reinició.";
      try {
        const d = JSON.parse(ev.data || "{}");
        if (d && d.reason) reason = d.reason;
      } catch (_) {}
      forceRemoteLogout(reason);
    });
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
        if (inFlightSaves) {
          if (!deferredState || norm.revision >= deferredState.revision) deferredState = norm;
        } else {
          receiveState(norm);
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
    es.onerror = () => {
      if (activeEventSource === es) activeEventSource = null;
      try { es.close(); } catch (_) {}
      if (sseReconnectTimer) clearTimeout(sseReconnectTimer);
      sseReconnectTimer = setTimeout(async () => {
        sseReconnectTimer = null;
        try {
          const chk = await apiFetch("/api/auth-check");
          if (chk.status === 401 || chk.status === 429) {
            forceRemoteLogout(chk.status === 429
              ? "Demasiados intentos de PIN. Espera 60 segundos."
              : "Sesión cerrada: el PIN cambió o el servidor Wi-Fi fue desactivado.");
            return;
          }
          if (chk.ok) {
            const inf = await apiFetch("/api/info").catch(() => null);
            if (inf && inf.ok) {
              serverInfo = await inf.json();
              updateConnectModal();
            }
          }
        } catch (_) {}
        connectSse();
      }, 1400);
    };
  }

  function describePendingChanges() {
    const out = { count: 0, entries: [], shortLabel: "", detailText: "", selectedLiveDraft: isSelectedUsingDraft() };
    if (!appState || !confirmedState) return out;
    const baseMap = new Map((confirmedState.items || []).map(it => [it.id, it]));
    const partsFor = (a, b) => {
      if (!b) return ["nuevo"];
      const p = [];
      if (!sameValue(a.content, b.content) || a.name !== b.name) p.push("texto");
      if (!sameValue(a.style, b.style) || a.templateId !== b.templateId) p.push("diseño");
      if (!sameValue(a.transform, b.transform) || !sameValue(a.animation, b.animation)) p.push("posición");
      return p;
    };
    for (const it of (appState.items || [])) {
      const eff = draftItems.get(it.id) || it;
      const base = baseMap.get(it.id);
      const parts = partsFor(eff, base);
      if (parts.length) {
        const svc = getRundownService(eff);
        out.entries.push({ id: it.id, name: svc.name, parts, isDraft: draftItems.has(it.id) });
      }
    }
    if (!sameValue(appState.brand, confirmedState.brand)) {
      out.entries.push({ id: "__brand__", name: "Marca", parts: ["colores"] });
    }
    out.count = out.entries.length;
    if (out.count === 1) {
      const e = out.entries[0];
      out.shortLabel = e.name;
      out.detailText = `${e.name} (${e.parts.join(", ")})`;
    } else if (out.count > 1) {
      out.shortLabel = `${out.count} overlays`;
      out.detailText = out.entries.map(e => `${e.name} (${e.parts.join("/")})`).join(" · ");
    } else {
      const cur = getDisplayItem(selectedLiveItem());
      out.shortLabel = cur ? getRundownService(cur).name : "cambios";
      out.detailText = cur ? getRundownService(cur).name : "cambios";
    }
    return out;
  }

  function setSaveBtnUi(mode) {
    saveUiState = mode;
    const topBtn = document.getElementById("btnSaveState");
    const inspBtn = document.getElementById("btnSaveInspector");
    const inspFoot = document.getElementById("inspSaveFooter");
    const inspHint = document.getElementById("inspSaveHint");
    const discardBtn = document.getElementById("btnDiscardInspDraft");
    const cur = getDisplayItem(selectedLiveItem());
    const curSvcName = cur ? getRundownService(cur).name : "overlay";
    const info = mode === "dirty" ? describePendingChanges() : null;
    const hasDraft = isSelectedUsingDraft();
    const btns = [topBtn, inspBtn].filter(Boolean);

    if (discardBtn) discardBtn.style.display = (mode === "dirty" && hasDraft) ? "" : "none";

    for (const btn of btns) {
      btn.classList.remove("is-idle", "is-dirty", "is-saving", "is-saved");
      btn.classList.add("is-" + mode);
      const isInsp = (btn === inspBtn);
      if (mode === "dirty") {
        btn.disabled = false;
        if (hasDraft) {
          btn.textContent = "🔄 Aplicar en OBS";
          btn.title = `Publicar cambios de ${curSvcName} en OBS y guardar en disco (Ctrl+S)`;
        } else {
          const target = info && info.shortLabel ? info.shortLabel : curSvcName;
          btn.textContent = isInsp ? `💾 Guardar ${target}` : `● Guardar ${target}`;
          btn.title = `Sin guardar: ${info && info.detailText ? info.detailText : target} — clic o Ctrl+S para guardar en OBS y tablets`;
        }
      } else if (mode === "saving") {
        btn.disabled = true;
        btn.textContent = "⏳ Guardando...";
        btn.title = "Guardando cambios...";
      } else if (mode === "saved") {
        btn.disabled = false;
        btn.textContent = "✓ Guardado";
        btn.title = "Todos los cambios están guardados y sincronizados";
      } else {
        btn.disabled = false;
        btn.textContent = "✓ Guardado";
        btn.title = "Todo está guardado (Ctrl+S para volver a guardar)";
      }
    }

    if (inspFoot) {
      inspFoot.classList.remove("is-idle", "is-dirty", "is-saving", "is-saved");
      inspFoot.classList.add("is-" + mode);
    }
    if (inspHint) {
      if (mode === "dirty") {
        const what = info && info.detailText ? info.detailText : curSvcName;
        inspHint.textContent = hasDraft
          ? `EN AIRE · Pendiente: ${what}`
          : `Sin guardar: ${what}`;
        inspHint.title = inspHint.textContent;
      } else if (mode === "saving") inspHint.textContent = "⏳ Guardando en OBS...";
      else if (mode === "saved") inspHint.textContent = `✓ ${curSvcName} guardado`;
      else inspHint.textContent = cur ? `✓ ${curSvcName} al día` : "✓ Todo guardado";
    }
  }

  function markUnsavedChange() {
    hasUnsavedChanges = true;
    saveUiDirtyGen++;
    if (saveUiSavedTimer) { clearTimeout(saveUiSavedTimer); saveUiSavedTimer = null; }
    setSaveBtnUi("dirty");
  }

  const copyState = value => JSON.parse(JSON.stringify(value));
  const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // La visibilidad pertenece al servidor. Conservar cambios locales de diseño
  // y pedir confirmación si dos operadores editaron el mismo elemento.
  function receiveState(remote) {
    if (remote.revision < confirmedState.revision) return;
    if (remote.revision > confirmedState.revision) remoteGeneration++;
    if (hasUnsavedChanges || isDragging || draftItems.size) {
      const previous = new Map(confirmedState.items.map(it => [it.id, it]));
      const incoming = new Map(remote.items.map(it => [it.id, it]));
      const local = new Map(appState.items.map(it => [it.id, it]));
      const design = it => it && { ...it, visible: false };
      const order = items => items.map(it => it.id);
      const localOrder = order(appState.items);
      const originalOrder = order(confirmedState.items);
      const remoteOrder = order(remote.items);
      const reordered = !sameValue(localOrder, originalOrder);
      if (reordered && !sameValue(originalOrder, remoteOrder) && !sameValue(localOrder, remoteOrder)) conflict = true;
      const merged = [];
      const ids = reordered ? new Set([...localOrder, ...remoteOrder]) : new Set([...remoteOrder, ...localOrder]);
      for (const id of ids) {
        const before = previous.get(id), next = incoming.get(id), mine = local.get(id);
        const changed = draftItems.has(id) || !sameValue(design(mine), design(before));
        if (changed && !sameValue(design(before), design(next)) &&
            !sameValue(design(draftItems.get(id) || mine), design(next))) conflict = true;
        const chosen = changed ? mine : next;
        if (chosen) merged.push({ ...chosen, visible: Boolean(next?.visible) });
      }
      const updated = copyState(remote);
      for (const key of ["brand", "settings", "userTemplates", "templateOverrides", "bibleQueue", "speakerPresets", "customThemes"]) {
        if (sameValue(appState[key], confirmedState[key])) continue;
        if (!sameValue(remote[key], confirmedState[key]) && !sameValue(appState[key], remote[key])) conflict = true;
        updated[key] = appState[key];
      }
      updated.items = merged;
      appState = updated;
    } else {
      appState = copyState(remote);
    }
    confirmedState = remote;
    bibQueue = appState.bibleQueue;
    if (appState.assets) RND.injectCustomFonts(appState.assets);
    if (!userClearedSelection && !selectedLiveItem()) selectedId = appState.items[0]?.id || null;
    renderRundown();
    if (!isDragging) renderStage();
    updateTopControls();
    if (!document.activeElement?.closest?.("#inspectorBody")) renderInspector();
    if (bottomTab === "bible") renderBibleVersesPanel();
  }

  window.manualSaveNow = async function (opts = {}) {
    if (!appState || saveUiState === "saving") return false;
    if (conflict) {
      const revision = confirmedState.revision;
      const ok = await openConfirmDialog("Edición simultánea", "Otro operador modificó los mismos elementos. ¿Sobrescribir esos cambios con tu versión?", "Usar mi versión");
      if (!ok || revision !== confirmedState.revision) return false;
      conflict = false;
    }
    const gen = ++saveUiDirtyGen;
    hasUnsavedChanges = true;
    clearTimeout(saveUiSavedTimer);
    setSaveBtnUi("saving");
    const startedMs = Date.now();
    if (!opts.keepDrafts) {
      for (const [id, draft] of draftItems) {
        const idx = appState.items.findIndex(x => x.id === id);
        if (idx >= 0) appState.items[idx] = { ...draft, visible: appState.items[idx].visible };
      }
      draftItems.clear();
    }
    const saved = await persistState(true, { fromManualSave: true });
    if (!saved) return false;
    const elapsed = Date.now() - startedMs;
    if (!opts.instant && elapsed < 320) {
      await new Promise(r => setTimeout(r, 320 - elapsed));
    }
    if (gen !== saveUiDirtyGen) return true;
    hasUnsavedChanges = false;
    setSaveBtnUi("saved");
    renderRundown();
    renderStage();
    updateTopControls();
    saveUiSavedTimer = setTimeout(() => {
      if (gen === saveUiDirtyGen) setSaveBtnUi("idle");
    }, 2600);
    return true;
  };

  function persistState(immediate, opts = {}) {
    if (!opts.fromManualSave && !opts.liveAction) {
      markUnsavedChange();
      return;
    }
    // Capturar la intención al pulsar. Las órdenes en vivo parten del último
    // estado confirmado, nunca del proyecto completo que se está editando.
    const snapshot = opts.fromManualSave ? copyState(appState) : null;
    const target = opts.id && copyState(appState.items.find(it => it.id === opts.id));
    const sendOnce = async (allowRetry) => {
      if (opts.hideAll && serverOnline) {
        const response = await apiFetch("/api/clear", { method: "POST" });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!result.ok || !result.state) throw new Error();
        receiveState(ensureStateDefaults(result.state));
        if (!result.saved) throw new Error("Capas ocultas en OBS. No se pudo guardar en disco.");
        return true;
      }
      if (conflict && !opts.hide && !opts.hideAll && !opts.hideScripture) {
        throw new Error("Resuelve la edición simultánea con Guardar antes de publicar.");
      }
      if (deferredState && deferredState.revision > confirmedState.revision) {
        receiveState(deferredState);
        deferredState = null;
        if (conflict) throw new Error("Otro operador editó el mismo overlay. Revisa y vuelve a guardar.");
      }
      const payload = snapshot ? copyState(appState) : copyState(confirmedState);
      payload.revision = confirmedState.revision || 0;
      if (target) {
        const index = payload.items.findIndex(it => it.id === target.id);
        if (opts.hide) {
          if (index >= 0) payload.items[index].visible = false;
        } else if (index < 0) payload.items.push(target);
        else payload.items[index] = target;
        if (target.visible && !opts.hide) applyLocalExclusiveChannel(target.id, payload);
      }
      if (opts.hideAll || opts.hideScripture) {
        for (const it of payload.items) if (opts.hideAll || it.service === "scripture") it.visible = false;
      }
      if (!serverOnline) {
        payload.revision++;
        localStorage.setItem("jvera_overlays_demo_state", JSON.stringify(payload));
      } else {
        const body = { ...payload };
        for (const key of ["assets", "biblesInfo", "updateInfo", "serverNowMs", "obsStreaming"]) delete body[key];
        const response = await apiFetch("/api/state", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
        });
        if (response.status === 409) {
          const current = ensureStateDefaults(await response.json());
          receiveState(current);
          if (allowRetry && !conflict) {
            return sendOnce(false);
          }
          throw new Error("El estado cambió en otro equipo. Revisa la vista actual y repite la acción.");
        }
        if (!response.ok) throw new Error("No se confirmó el cambio en OBS. Revisa la conexión y vuelve a intentarlo.");
        const result = await response.json();
        if (!result.ok || typeof result.revision !== "number") throw new Error();
        payload.revision = result.revision;
        if (result.items) payload.items = result.items;
        if (result.saved === false) {
          confirmedState = payload;
          throw new Error("Cambio aplicado en OBS, pero sin guardar en disco. Reintenta Guardar.");
        }
      }
      confirmedState = payload;
      return true;
    };
    const send = () => sendOnce(true);
    inFlightSaves++;
    writeQueue = writeQueue.then(send).catch(error => {
      markUnsavedChange();
      showToast(error.message || "No se confirmó el cambio. Comprueba la conexión y vuelve a intentarlo.", "warn");
      return false;
    }).finally(() => {
      if (--inFlightSaves) return;
      appState.revision = confirmedState.revision;
      const visibility = new Map(confirmedState.items.map(it => [it.id, it.visible]));
      for (const it of appState.items) it.visible = Boolean(visibility.get(it.id));
      if (deferredState && deferredState.revision > confirmedState.revision) receiveState(deferredState);
      deferredState = null;
      if (hasUnsavedChanges && !draftItems.size && sameValue(
        { items: appState.items, brand: appState.brand, settings: appState.settings, userTemplates: appState.userTemplates, templateOverrides: appState.templateOverrides, speakerPresets: appState.speakerPresets, bibleQueue: appState.bibleQueue },
        { items: confirmedState.items, brand: confirmedState.brand, settings: confirmedState.settings, userTemplates: confirmedState.userTemplates, templateOverrides: confirmedState.templateOverrides, speakerPresets: confirmedState.speakerPresets, bibleQueue: confirmedState.bibleQueue }
      )) {
        hasUnsavedChanges = false;
        setSaveBtnUi("idle");
      }
      renderRundown();
      renderStage();
      updateTopControls();
    });
    return writeQueue;
  }

  // --------------------------------------------------------------------------
  // COMPACTAR LIENZO + PESTANAS DEL DOCK INFERIOR
  // --------------------------------------------------------------------------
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
    if (draftItems.has(live.id) || (safeMode && live.visible)) {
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

  function historySnapshot() {
    return JSON.stringify({
      items: appState.items, brand: appState.brand, settings: appState.settings,
      userTemplates: appState.userTemplates, templateOverrides: appState.templateOverrides || {}, drafts: Array.from(draftItems)
    });
  }

  function restoreHistory(snapshot) {
    const { items, brand, settings, userTemplates, templateOverrides, drafts } = JSON.parse(snapshot);
    const visible = new Set(confirmedState.items.filter(it => it.visible).map(it => it.id));
    for (const it of items) it.visible = visible.has(it.id);
    Object.assign(appState, { items, brand, settings, userTemplates, templateOverrides: templateOverrides || {} });
    draftItems.clear();
    for (const [id, draft] of drafts) draftItems.set(id, draft);
    markUnsavedChange();
    renderAll();
    updateUndoButtons();
  }

  function pushUndoSnapshot(force) {
    if (!appState) return;
    const now = Date.now();
    if (!force && now - lastHistoryPushMs < 750) return;
    lastHistoryPushMs = now;
    const snap = historySnapshot();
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
    redoStack.push(historySnapshot());
    restoreHistory(undoStack.pop());
  };

  window.redoAction = function () {
    if (!redoStack.length || !appState) return;
    undoStack.push(historySnapshot());
    restoreHistory(redoStack.pop());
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

  window.commitSelectedDraft = async function () {
    const live = selectedLiveItem();
    if (!live || !draftItems.has(live.id)) return;
    pushUndoSnapshot(true);
    const draft = draftItems.get(live.id);
    draft.visible = live.visible;
    const idx = appState.items.findIndex(x => x.id === live.id);
    if (idx >= 0) appState.items[idx] = draft;
    draftItems.delete(live.id);
    const saved = persistState(true, { liveAction: true, id: live.id });
    renderRundown();
    renderStage();
    updateTopControls();
    if (await saved) showToast("✓ Cambios publicados");
  };

  window.discardSelectedDraft = function () {
    const live = selectedLiveItem();
    if (!live) return;
    draftItems.delete(live.id);
    if (describePendingChanges().count === 0 && !draftItems.size) {
      hasUnsavedChanges = false;
      setSaveBtnUi("idle");
    } else {
      setSaveBtnUi("dirty");
    }
    renderAll();
    showToast("Cambios descartados — OBS sigue mostrando la versión anterior", "info");
  };

  let galleryRefreshTimer = null;

  function scheduleGalleryRefresh(immediate) {
    if (bottomTab !== "templates") return;
    if (galleryRefreshTimer) { clearTimeout(galleryRefreshTimer); galleryRefreshTimer = null; }
    if (immediate) {
      window.renderGallery();
      return;
    }
    galleryRefreshTimer = setTimeout(() => {
      galleryRefreshTimer = null;
      if (bottomTab === "templates") window.renderGallery();
    }, 120);
  }

  function recordTemplateOverrideFromItem(it) {
    if (!appState || !it || !it.templateId || it.locked) return;
    appState.templateOverrides = appState.templateOverrides || {};
    appState.templateOverrides[it.templateId] = {
      service: it.service,
      style: JSON.parse(JSON.stringify(it.style || {})),
      pos: {
        x: it.transform ? it.transform.x : undefined,
        y: it.transform ? it.transform.y : undefined,
        maxWidth: it.transform ? it.transform.maxWidth : undefined,
        scale: it.transform ? it.transform.scale : undefined
      },
      animIn: it.animation ? it.animation.in : undefined,
      animOut: it.animation ? it.animation.out : undefined
    };
  }

  function afterMutateSelected(immediate, rerenderInsp, opts = {}) {
    const curDisp = getDisplayItem(selectedLiveItem());
    if (opts.designChanged && curDisp) {
      recordTemplateOverrideFromItem(curDisp);
    }
    if (previewSelectedOnStage && selectedId) {
      stagePreviewItemId = selectedId;
    }
    if (isSelectedUsingDraft()) {
      markUnsavedChange();
      renderRundown();
      renderStage();
      updateTopControls();
      if (rerenderInsp) renderInspector();
      scheduleGalleryRefresh(Boolean(immediate));
      return;
    }
    persistState(immediate);
    renderRundown();
    renderStage();
    updateTopControls();
    if (rerenderInsp) renderInspector();
    scheduleGalleryRefresh(Boolean(immediate));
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
  window.toggleAddOverlayPopover = function (ev) {
    if (ev) ev.stopPropagation();
    const gp = document.getElementById("addServicesGrid");
    if (gp) gp.classList.toggle("open");
  };

  window.toggleStageOptsPopover = function (ev) {
    if (ev) ev.stopPropagation();
    const g = document.getElementById("guidesPopover");
    if (g) g.classList.remove("open");
    const op = document.getElementById("stageOptsPopover");
    if (op) op.classList.toggle("open");
  };

  function renderAddServiceButtons() {
    const grid = document.getElementById("addServicesGrid");
    grid.innerHTML = CAT.SERVICES.map(s => `
      <button class="add-svc-btn" style="border-left:3px solid ${s.color};" onclick="window.__jveraAddService('${s.id}')" title="${s.desc}">
        <span>${s.icon}</span><span>${s.name}</span>
      </button>
    `).join("");
  }

  window.__jveraAddService = async function (serviceId) {
    const pop = document.getElementById("addServicesGrid");
    if (pop) pop.classList.remove("open");
    pushUndoSnapshot(true);
    const item = CAT.createNewOverlayItem(serviceId);
    appState.items.push(item);
    userClearedSelection = false;
    explicitTemplatePickId = null;
    stagePreviewItemId = null;
    selectedId = item.id;
    galleryTagFilter = "Todos";
    if (serviceId === "scripture") bottomTab = "bible";
    else bottomTab = "templates";
    switchBottomTab(bottomTab);
    renderAll();
    await persistState(true, { fromManualSave: true });
    showToast(`✓ Overlay "${item.name}" agregado y guardado`);
  };

  window.__jveraOpenCardMenu = function (ev, id) {
    if (ev) ev.stopPropagation();
    const menu = document.getElementById("rdCardMenu");
    const it = appState && appState.items && appState.items.find(x => x.id === id);
    if (!menu || !it) return;
    const disp = getDisplayItem(it);
    const isSameOpen = menu.classList.contains("open") && menu.dataset.itemId === id;
    menu.classList.remove("open");
    if (isSameOpen) return;

    menu.dataset.itemId = id;
    const safeId = escJsAttr(id);
    menu.innerHTML = `
      <button class="rd-menu-item" onclick="window.__jveraCardMenuAction('lock','${safeId}')">${disp.locked ? "🔓 Desbloquear diseño" : "🔒 Bloquear diseño"}</button>
      <button class="rd-menu-item" onclick="window.__jveraCardMenuAction('up','${safeId}')">↑ Subir en escaleta</button>
      <button class="rd-menu-item" onclick="window.__jveraCardMenuAction('down','${safeId}')">↓ Bajar en escaleta</button>
      <button class="rd-menu-item" onclick="window.__jveraCardMenuAction('dup','${safeId}')">⧉ Duplicar overlay</button>
      <button class="rd-menu-item danger" onclick="window.__jveraCardMenuAction('del','${safeId}')">🗑 Eliminar overlay</button>
    `;

    const rect = ev && ev.currentTarget ? ev.currentTarget.getBoundingClientRect() : { right: 240, bottom: 200 };
    menu.classList.add("open");
    const mw = menu.offsetWidth || 180;
    const mh = menu.offsetHeight || 170;
    const left = Math.max(8, Math.min(window.innerWidth - mw - 8, rect.right - mw));
    const top = (rect.bottom + mh + 8 > window.innerHeight)
      ? Math.max(54, rect.top - mh - 4)
      : (rect.bottom + 4);
    menu.style.left = left + "px";
    menu.style.top = top + "px";
  };

  window.__jveraCardMenuAction = function (action, id) {
    const menu = document.getElementById("rdCardMenu");
    if (menu) menu.classList.remove("open");
    if (action === "lock") window.__jveraToggleLock(id);
    else if (action === "up") window.__jveraMove(id, -1);
    else if (action === "down") window.__jveraMove(id, 1);
    else if (action === "dup") window.__jveraDup(id);
    else if (action === "del") window.__jveraDel(id);
  };

  function getRundownService(it) {
    return CAT.SERVICES.find(s => s.id === (it && it.service)) || CAT.SERVICES[0];
  }

  function getRundownSubtitle(it) {
    if (!it) return "";
    if (typeof it.customLabel === "string") return it.customLabel;
    const raw = String(it.name || "");
    const sepIdx = raw.indexOf(" — ");
    if (sepIdx >= 0) return raw.slice(sepIdx + 3).trim();
    const svc = getRundownService(it);
    return raw && raw !== svc.name ? raw : "";
  }

  function setRundownSubtitle(it, rawLabel) {
    if (!it) return;
    const svc = getRundownService(it);
    const val = String(rawLabel ?? "");
    it.customLabel = val;
    const trimmed = val.trim();
    it.name = trimmed ? `${svc.name} — ${trimmed}` : svc.name;
  }

  function renderRundown() {
    const list = document.getElementById("rundownList");
    const items = (appState && appState.items) || [];
    const liveCount = items.filter(x => x.visible).length;
    document.getElementById("liveCountBadge").textContent = `${liveCount} EN AIRE`;
    const topLive = document.getElementById("topLiveCountPill");
    if (topLive) {
      topLive.textContent = liveCount > 0 ? `● ${liveCount} EN AIRE` : "0 EN AIRE";
      topLive.classList.toggle("has-live", liveCount > 0);
    }

    if (!items.length) {
      list.innerHTML = `<div style="text-align:center;color:#94a3b8;padding:24px 10px;">Pulsa arriba cualquier servicio para crear tu primer overlay.</div>`;
      return;
    }

    list.innerHTML = items.map((it, idx) => {
      const disp = getDisplayItem(it);
      const svc = getRundownService(it);
      const tpl = CAT.getTemplateById(disp.templateId, it.service, appState.userTemplates);
      const sel = it.id === selectedId;
      const hasDraft = draftItems.has(it.id);
      const isCustomTpl = tpl && !tpl.builtIn;
      const subTxt = getRundownSubtitle(disp).trim();
      const subDisplay = subTxt
        ? esc(subTxt)
        : `<span style="opacity:0.65;">${isCustomTpl ? "⭐ " : ""}${tpl ? esc(tpl.name) : esc(disp.templateId)}</span>`;
      return `<div class="rd-item ${sel ? "selected" : ""} ${it.visible ? "is-live" : ""} ${hasDraft ? "has-draft" : ""}" data-rd-id="${esc(it.id)}" style="border-left-color:${svc.color};" onclick="window.__jveraSelect('${escJsAttr(it.id)}')" ondblclick="window.__jveraToggle('${escJsAttr(it.id)}')" title="1 clic: seleccionar / deseleccionar • Doble clic: EN AIRE / Ocultar">
        <div class="rd-top">
          ${idx < 9 ? `<span class="rd-key">${idx + 1}</span>` : ""}
          <span>${svc.icon}</span>
          <span class="rd-name">${esc(svc.name)}</span>
          <span class="rd-sel-badge">✓ SEL</span>
          ${disp.locked ? `<span title="Diseño bloqueado contra ediciones accidentales" style="font-size:11px;">🔒</span>` : ""}
        </div>
        <div class="rd-sub">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#cbd5e1;">${subDisplay}</span>
          ${hasDraft
            ? `<span class="rd-status-draft">● Pendiente</span>`
            : (it.visible ? `<span class="rd-status-live">● EN AIRE</span>` : `<span class="rd-status-off">Oculto</span>`)}
        </div>
        <div class="rd-actions" onclick="event.stopPropagation()">
          <button class="btn live-btn ${it.visible ? "btn-green is-on-air" : "btn-off-air"}" onclick="window.__jveraToggle('${escJsAttr(it.id)}')" title="${it.visible ? "Está EN AIRE en OBS — clic para ocultar" : "Oculto — clic para mostrar en OBS"}">
            ${it.visible ? "● EN AIRE" : "▶ Mostrar"}
          </button>
          <button class="btn btn-sm rd-mob-edit-btn" title="Elegir plantilla" onclick="window.__jveraMobQuickJump(event,'${escJsAttr(it.id)}','templates')">🎨 Estilo</button>
          <button class="btn btn-sm rd-mob-edit-btn" title="Editar texto y diseño" onclick="window.__jveraMobQuickJump(event,'${escJsAttr(it.id)}','edit')">✏️ Editar</button>
          <button class="btn btn-sm rd-more-btn" title="Más opciones (Bloquear, Subir, Bajar, Duplicar, Eliminar)" onclick="window.__jveraOpenCardMenu(event,'${escJsAttr(it.id)}')">⋯</button>
        </div>
      </div>`;
    }).join("");
    renderMobileOverlayBar();
  }

  function deselectCurrentOverlay() {
    if (rundownDeselectTimer) {
      clearTimeout(rundownDeselectTimer);
      rundownDeselectTimer = null;
    }
    if (tplDeselectTimer) {
      clearTimeout(tplDeselectTimer);
      tplDeselectTimer = null;
    }
    if (selectedId === null) return;
    const prev = selectedLiveItem();
    if (prev) {
      lastGalleryService = prev.service;
      lastSelectedIdBeforeClear = prev.id;
    }
    selectedId = null;
    explicitTemplatePickId = null;
    stagePreviewItemId = null;
    userClearedSelection = true;
    document.querySelectorAll("#rundownList .rd-item").forEach(el => {
      el.classList.remove("selected");
    });
    syncActiveTemplateCard();
    renderStage();
    renderInspector();
    updateTopControls();
    updateDockInfo();
  }
  window.deselectCurrentOverlay = deselectCurrentOverlay;

  window.__jveraSelect = function (id) {
    if (rundownDeselectTimer) {
      clearTimeout(rundownDeselectTimer);
      rundownDeselectTimer = null;
    }
    const prev = selectedLiveItem();
    const wasSameId = (selectedId === id);
    if (wasSameId) {
      // 1 clic sobre un elemento ya seleccionado lo deselecciona (espera breve para respetar doble clic EN AIRE)
      rundownDeselectTimer = setTimeout(() => {
        rundownDeselectTimer = null;
        deselectCurrentOverlay();
      }, 220);
      return;
    }
    userClearedSelection = false;
    explicitTemplatePickId = null;
    stagePreviewItemId = null;
    selectedId = id;
    const next = selectedLiveItem();
    const serviceChanged = !prev || !next || prev.service !== next.service;
    if (serviceChanged) {
      galleryTagFilter = "Todos";
    }
    // Actualizar .selected sin destruir el DOM de la escaleta para que ondblclick siempre dispare
    document.querySelectorAll("#rundownList .rd-item").forEach(el => {
      el.classList.toggle("selected", el.getAttribute("data-rd-id") === id);
    });
    renderMobileOverlayBar();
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
  };

  window.__jveraToggleLock = async function (id) {
    const it = appState.items.find(x => x.id === id);
    if (!it) return;
    pushUndoSnapshot(true);
    it.locked = !it.locked;
    if (draftItems.has(id)) draftItems.get(id).locked = it.locked;
    renderRundown();
    renderStage();
    renderInspector();
    await persistState(true, { fromManualSave: true });
  };

  function applyLocalExclusiveChannel(justActivatedId, state = appState) {
    const s = state.settings || {};
    const exclSame = s.exclusiveByService !== false;
    const exclCross = s.exclusiveCrossService !== false;
    if (!exclSame && !exclCross) return;
    const target = state.items.find(x => x.id === justActivatedId);
    if (!target) return;
    const excl = ["lower_third", "scripture", "ticker", "countdown"];
    const isFocusLayer = (svc) => (svc === "lower_third" || svc === "scripture");
    for (const it of state.items) {
      if (it.id === justActivatedId || !it.visible) continue;
      const sameConflict = exclSame && excl.includes(target.service) && it.service === target.service;
      const crossConflict = exclCross && isFocusLayer(target.service) && isFocusLayer(it.service);
      if (sameConflict || crossConflict) {
        it.visible = false;
      }
    }
  }

  window.__jveraToggle = function (id) {
    if (rundownDeselectTimer) {
      clearTimeout(rundownDeselectTimer);
      rundownDeselectTimer = null;
    }
    const idx = appState.items.findIndex(x => x.id === id);
    if (idx < 0) return;
    const it = appState.items[idx];
    pushUndoSnapshot(true);
    const nextVisible = !it.visible;
    // Si tiene borrador pendiente al sacarlo EN AIRE, aplicar borrador para no proyectar texto viejo
    if (nextVisible && draftItems.has(id)) {
      const draft = draftItems.get(id);
      appState.items[idx] = { ...draft, visible: true };
      draftItems.delete(id);
    } else {
      it.visible = nextVisible;
    }
    if (nextVisible) applyLocalExclusiveChannel(id);
    persistState(true, { liveAction: true, id, hide: !nextVisible });
    renderRundown();
    renderStage();
    updateTopControls();
    syncActiveTemplateCard();
    if (bottomTab === "bible") renderBibleVersesPanel();
  };

  window.__jveraMove = async function (id, delta) {
    const idx = appState.items.findIndex(x => x.id === id);
    const next = idx + delta;
    if (idx < 0 || next < 0 || next >= appState.items.length) return;
    pushUndoSnapshot(true);
    const [el] = appState.items.splice(idx, 1);
    appState.items.splice(next, 0, el);
    renderRundown();
    await persistState(true, { fromManualSave: true });
  };

  window.__jveraDup = async function (id) {
    const orig = appState.items.find(x => x.id === id);
    if (!orig) return;
    pushUndoSnapshot(true);
    const copy = JSON.parse(JSON.stringify(orig));
    copy.id = "ov-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5);
    const baseSub = getRundownSubtitle(orig).trim();
    setRundownSubtitle(copy, baseSub ? `${baseSub} (copia)` : "Copia");
    copy.visible = false;
    copy.locked = false;
    appState.items.push(copy);
    userClearedSelection = false;
    explicitTemplatePickId = null;
    stagePreviewItemId = null;
    selectedId = copy.id;
    renderAll();
    if (await persistState(true, { fromManualSave: true })) {
      showToast(`✓ Overlay duplicado y guardado`);
    }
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
    renderAll();
    await persistState(true, { fromManualSave: true });
  };

  window.clearAllLive = function () {
    pushUndoSnapshot(true);
    (appState.items || []).forEach(it => { it.visible = false; });
    persistState(true, { liveAction: true, hideAll: true });
    renderRundown();
    renderStage();
    updateTopControls();
    syncActiveTemplateCard();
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
      instBtn.textContent = on ? "⚡ Al Aire" : "👁 Solo previo";
    }
    const gmBtn = document.getElementById("btnGuidesMenu");
    if (gmBtn) gmBtn.classList.toggle("active", Boolean(showGuides || showMobileGuides || showVerticalGuides));
    const prevBtn = document.getElementById("btnPreviewSelected");
    if (prevBtn) prevBtn.classList.toggle("active", Boolean(previewSelectedOnStage && live && stagePreviewItemId === live.id));
    if (draftBar) {
      const showDraft = isSelectedUsingDraft();
      draftBar.classList.toggle("show", showDraft);
      const dt = document.getElementById("draftBarText");
      if (dt && showDraft && disp) {
        const svc = getRundownService(disp);
        dt.textContent = `EN AIRE · Cambios sin aplicar en ${svc.name} (OBS sigue mostrando la versión anterior):`;
      }
    }
    if (saveUiState === "dirty" || saveUiState === "idle") setSaveBtnUi(saveUiState);

    if (!live) {
      btn.disabled = true;
      btn.className = "btn btn-sm";
      btn.textContent = "Selecciona un overlay";
      btn.title = "Haz clic en un overlay de la escaleta para seleccionarlo";
      cdBar.classList.remove("show");
      return;
    }
    btn.disabled = false;
    btn.className = live.visible ? "btn btn-sm btn-green" : "btn btn-sm btn-blue";
    btn.textContent = live.visible ? "● EN AIRE · Ocultar" : "▶ Mostrar en OBS";
    btn.title = live.visible ? "Este overlay está visible en OBS — clic para ocultar" : "Mostrar este overlay en OBS";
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
    const obsStreaming = Boolean(appState && appState.obsStreaming);
    const hasUpd = Boolean(updateInfo && updateInfo.hasUpdate);
    const isSkipped = Boolean(updateInfo && updateInfo.latestVersion && updateInfo.latestVersion === updateInfo.skippedVersion);
    const show = hasUpd && !isSkipped && !anyLive && !obsStreaming;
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
    const u = updateInfo || { currentVersion: "1.1.1", hasUpdate: false };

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
        ? "Estás usando la versión más reciente de JVERA OBS MultiSuite."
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
    frame.addEventListener("click", (ev) => {
      if (isDragging) return;
      if (!ev.target.closest(".jv-slot") && selectedId !== null) {
        deselectCurrentOverlay();
      }
    });
    rescaleStageNow();
  }

  window.setPreviewBg = function (cls) { document.getElementById("stageFrame").className = "stage-frame " + cls; saveUiPrefs(); };
  window.toggleGuidesPopover = function (ev) {
    if (ev) ev.stopPropagation();
    const op = document.getElementById("stageOptsPopover");
    if (op) op.classList.remove("open");
    const gp = document.getElementById("guidesPopover");
    if (gp) gp.classList.toggle("open");
  };
  window.toggleGuides = function () {
    showGuides = !showGuides;
    document.getElementById("stageGuides").classList.toggle("show", showGuides);
    document.getElementById("btnGuides").classList.toggle("active", showGuides);
    const gmBtn = document.getElementById("btnGuidesMenu");
    if (gmBtn) gmBtn.classList.toggle("active", Boolean(showGuides || showMobileGuides || showVerticalGuides));
    saveUiPrefs();
  };
  window.toggleMobileGuide = function () {
    showMobileGuides = !showMobileGuides;
    document.getElementById("mobileGuides").classList.toggle("show", showMobileGuides);
    document.getElementById("btnMobileGuide").classList.toggle("active", showMobileGuides);
    const gmBtn = document.getElementById("btnGuidesMenu");
    if (gmBtn) gmBtn.classList.toggle("active", Boolean(showGuides || showMobileGuides || showVerticalGuides));
    saveUiPrefs();
  };
  window.toggleVerticalGuide = function () {
    showVerticalGuides = !showVerticalGuides;
    document.getElementById("verticalGuides").classList.toggle("show", showVerticalGuides);
    document.getElementById("btnVerticalGuide").classList.toggle("active", showVerticalGuides);
    const gmBtn = document.getElementById("btnGuidesMenu");
    if (gmBtn) gmBtn.classList.toggle("active", Boolean(showGuides || showMobileGuides || showVerticalGuides));
    saveUiPrefs();
  };
  window.togglePreviewSelected = function () {
    const live = selectedLiveItem();
    if (!live) {
      previewSelectedOnStage = !previewSelectedOnStage;
      document.getElementById("btnPreviewSelected").classList.toggle("active", previewSelectedOnStage);
      renderStage();
      return;
    }
    if (stagePreviewItemId === live.id && previewSelectedOnStage) {
      stagePreviewItemId = null;
    } else {
      previewSelectedOnStage = true;
      stagePreviewItemId = live.id;
    }
    renderStage();
    updateTopControls();
  };
  window.testSelectedAnim = function () {
    const live = selectedLiveItem();
    if (!live) return;
    if (!live.visible && stagePreviewItemId !== live.id) {
      previewSelectedOnStage = true;
      stagePreviewItemId = live.id;
      renderStage();
      updateTopControls();
    }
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
      const shouldShow = live.visible || (previewSelectedOnStage && live.id === selectedId && stagePreviewItemId === live.id);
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
          entry.badge.textContent = "● PENDIENTE" + lockTxt;
        } else if (live.visible) {
          entry.badge.className = "jv-slot-badge is-live";
          entry.badge.textContent = "● EN AIRE" + lockTxt;
        } else {
          entry.badge.className = "jv-slot-badge is-preview";
          entry.badge.textContent = "👁 SOLO PREVIO" + lockTxt;
        }
        entry.badge.style.display = (isSel || live.visible) ? "" : "none";
      }
      RND.applySlotTransform(entry.slot, disp, appState.userTemplates);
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
        userClearedSelection = false;
        explicitTemplatePickId = null;
        selectedId = itemId;
        renderRundown();
        if (bottomTab === "templates") renderGallery();
        renderInspector();
        updateTopControls();
      }
      const target = getEditableSelectedItem();
      if (!target || target.locked) return; // Protegido contra arrastre accidental
      if (slot.classList.contains("jv-slot-fullscreen")) return; // Plantillas pantalla completa fijadas a 1920x1080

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
        RND.applySlotTransform(slot, target, appState.userTemplates);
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
        afterMutateSelected(true, false, { designChanged: true });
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
      apiFetch(`/api/countdown/${encodeURIComponent(live.id)}/${encodeURIComponent(action)}`, { method: "POST" })
        .then(r => { if (!r.ok) throw new Error(); })
        .catch(() => showToast("No se pudo confirmar el cambio del reloj.", "warn"));
    } else {
      persistState(true, { liveAction: true, id: live.id });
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
      `<option value="${esc(b.id)}" ${b.id === activeBibleId ? "selected" : ""}>${esc(b.version)}${b.title && b.title !== b.version ? " — " + esc(b.title.slice(0, 20)) : ""}</option>`
    ).join("");
  }

  function getBibleSession() {
    if (bibleSession) return bibleSession;
    bibleSession = BIB.createBibleSessionController({
      initialBibleId: activeBibleId,
      initialBibleData: activeBibleData,
      getBibleMeta: (id) => getBibleMetaById(id),
      loadBible: (meta, signal) => {
        const opts = {};
        if (activePin) opts.headers = { "X-Jvera-Pin": activePin };
        if (signal) opts.signal = signal;
        return BIB.loadBibleUrl(meta.url, opts);
      },
      getLiveScriptureItem: () => (appState && appState.items || []).find(it => it.service === "scripture" && it.visible) || null,
      isInstantAirEnabled: () => Boolean(!appState || !appState.settings || appState.settings.bibleInstantAir !== false),
      onStateUpdated: (ev) => {
        activeBibleId = ev.activeBibleId;
        activeBibleData = ev.activeBibleData;
        const sel = document.getElementById("bibleVersionSelect");
        if (sel && sel.value !== activeBibleId) sel.value = activeBibleId;
        if (ev.mappedBrowser && ev.mappedBrowser.hit) {
          bibBookIdx = ev.mappedBrowser.hit.bookIdx;
          bibChapter = ev.mappedBrowser.hit.chapter;
          bibSelectedVerses = ev.mappedBrowser.hit.verseNums.slice();
          bibAnchorVerse = bibSelectedVerses[0];
        } else if (!ev.reverted && activeBibleData) {
          syncBibleSelectionToActiveBook();
        }
        updateDockInfo();
        renderBiblePanels();
      },
      onApplyLiveHit: (liveItem, hit) => {
        // Actualiza exclusivamente el overlay scripture que esta EN AIRE, sin tocar los preparados
        applyBiblePassage(hit, true, liveItem);
      },
      onNotify: (msg, kind) => {
        showToast(msg, kind || "info");
      }
    });
    return bibleSession;
  }

  async function ensureActiveBibleLoaded() {
    const sess = getBibleSession();
    const res = await sess.ensureLoaded(activeBibleId);
    if (res && res.ok && res.bible) {
      activeBibleData = res.bible;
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
      bookIdx: hit.bookIdx, bookNum: hit.bookNum || 0, bookName: hit.bookName || "",
      chapter: hit.chapter,
      verseStart: hit.verseStart, verseEnd: hit.verseEnd,
      verseNums: Array.isArray(hit.verseNums) && hit.verseNums.length ? hit.verseNums.slice() : [hit.verseStart || 1],
      reference: hit.reference, version: hit.version, text: hit.text
    });
    if (bibRecent.length > 30) bibRecent.length = 30;
    saveLocalBibleHelpers();
  }

  function buildPassageMeta(hit) {
    if (!hit) return null;
    const nums = Array.isArray(hit.verseNums) && hit.verseNums.length
      ? hit.verseNums.slice()
      : (hit.verseStart ? [hit.verseStart] : []);
    return {
      reference: hit.reference || "",
      bookName: hit.bookName || "",
      bookNum: Number(hit.bookNum || 0),
      chapter: Number(hit.chapter || 1),
      verseNums: nums
    };
  }

  function applyBiblePassage(hit, forceLive, explicitTargetItem) {
    if (!hit) return;
    const liveItem = explicitTargetItem || ensureScriptureOverlayItem();
    const goLive = Boolean(forceLive);
    const pMeta = buildPassageMeta(hit);
    const shouldAutoPaginate = (item) => {
      const limit = Number((item && item.content && item.content.maxCharsPerPage) || 185);
      return Boolean(hit.verseNums && hit.verseNums.length > 1 && String(hit.text || "").length > limit);
    };

    pushUndoSnapshot(true);
    if (goLive) {
      draftItems.delete(liveItem.id);
      liveItem.content.reference = hit.reference;
      liveItem.content.version = hit.version || "RV1909";
      liveItem.content.verse = hit.text;
      liveItem.content.pageIndex = 0;
      liveItem.content.passageMeta = pMeta;
      if (shouldAutoPaginate(liveItem)) liveItem.content.paginateLong = true;
      setRundownSubtitle(liveItem, hit.reference);
      liveItem.visible = true;
      if (!explicitTargetItem) {
        applyLocalExclusiveChannel(liveItem.id);
      }
      pushBibleRecent(hit);
      persistState(true, { liveAction: true, id: liveItem.id });
      renderRundown();
      renderStage();
      renderInspector();
      updateTopControls();
      renderBibleVersesPanel();
    } else {
      const target = explicitTargetItem || getEditableSelectedItem();
      target.content.reference = hit.reference;
      target.content.version = hit.version || "RV1909";
      target.content.verse = hit.text;
      target.content.pageIndex = 0;
      target.content.passageMeta = pMeta;
      if (shouldAutoPaginate(target)) target.content.paginateLong = true;
      setRundownSubtitle(target, hit.reference);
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
        changed = true;
      }
    }
    if (changed) {
      pushUndoSnapshot(true);
      const saved = persistState(true, { liveAction: true, hideScripture: true });
      renderRundown();
      renderStage();
      updateTopControls();
      renderBibleVersesPanel();
      saved.then(ok => { if (ok) showToast("■ Versículo retirado del aire", "info"); });
    }
  };

  window.stepBiblePage = function (delta) {
    const visibleLive = (appState && appState.items || []).find(it => it.service === "scripture" && it.visible) || null;
    const liveItem = visibleLive || ensureScriptureOverlayItem();
    const target = (appState.settings.bibleInstantAir !== false && liveItem.visible) ? liveItem : getEditableSelectedItem();
    if (!target) return;
    const disp = RND.resolveVerseDisplay(target.content);
    if (disp.totalPages <= 1) return;
    const nextIdx = Math.max(0, Math.min(disp.totalPages - 1, disp.pageIndex + delta));
    if (nextIdx === disp.pageIndex) return;
    target.content.pageIndex = nextIdx;
    if (target === liveItem && liveItem.visible && appState.settings.bibleInstantAir !== false) {
      persistState(true, { liveAction: true, id: liveItem.id });
      renderStage();
      renderInspector();
      updateTopControls();
    } else {
      afterMutateSelected(true, true);
      updateBibleAirBarState();
    }
  };

  function syncBibleSelectionToActiveBook() {
    if (!activeBibleData || !Array.isArray(activeBibleData.books) || !activeBibleData.books.length) return;
    if (bibBookIdx < 0 || bibBookIdx >= activeBibleData.books.length) bibBookIdx = 0;
    const book = activeBibleData.books[bibBookIdx];
    const realChaps = BIB.getBookChapters(book);
    if (!realChaps.length) { bibChapter = 1; bibSelectedVerses = [1]; bibAnchorVerse = 1; return; }
    if (!realChaps.some(ch => ch.chapter === bibChapter)) {
      bibChapter = realChaps[0].chapter;
    }
    const realVerses = BIB.getChapterVerses(book, bibChapter);
    if (!realVerses.length) { bibSelectedVerses = [1]; bibAnchorVerse = 1; return; }
    const validSet = new Set(realVerses.map(v => v.verse));
    const filtered = bibSelectedVerses.filter(n => validSet.has(n));
    bibSelectedVerses = filtered.length ? filtered : [realVerses[0].verse];
    bibAnchorVerse = bibSelectedVerses[0];
  }

  window.onBibleSourceChanged = async function (newId) {
    const prevBook = activeBibleData && activeBibleData.books && activeBibleData.books[bibBookIdx]
      ? { n: activeBibleData.books[bibBookIdx].n, num: activeBibleData.books[bibBookIdx].num || (activeBibleData.books.length === 66 ? bibBookIdx + 1 : 0) }
      : null;
    const prevChapter = bibChapter;
    const prevVerses = Array.isArray(bibSelectedVerses) && bibSelectedVerses.length
      ? bibSelectedVerses.slice()
      : [1];

    const sess = getBibleSession();
    await sess.switchBible(newId, { prevBook, prevChapter, prevVerses });
  };

  window.setTestamentFilter = function (f) {
    bibleTestament = f;
    ["all", "ot", "nt"].forEach(k => document.getElementById("btab-" + k).classList.toggle("active", k === f));
    renderBibleBooksCol();
  };

  window.setBibleMobileCol = function (col) {
    const grid = document.getElementById("bibleNavGrid");
    if (!grid) return;
    const target = ["books", "chapters", "verses"].includes(col) ? col : "verses";
    grid.classList.remove("mob-col-books", "mob-col-chapters", "mob-col-verses");
    grid.classList.add("mob-col-" + target);
    document.querySelectorAll("#bibleMobileSubtabs [data-bib-mob]").forEach(b => {
      b.classList.toggle("active", b.getAttribute("data-bib-mob") === target);
    });
  };

  window.setBibleRightView = function (v) {
    bibleRightView = v;
    ["chapter", "search", "queue", "recent"].forEach(k => document.getElementById("bvtab-" + k).classList.toggle("active", k === v));
    window.setBibleMobileCol("verses");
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
    if (bibBookIdx >= books.length) bibBookIdx = 0;
    el.innerHTML = books.map((b, idx) => {
      const isNt = b.num ? Number(b.num) >= 40 : (books.length === 66 ? idx >= 39 : false);
      if (bibleTestament === "ot" && isNt) return "";
      if (bibleTestament === "nt" && !isNt) return "";
      const realChapCount = BIB.getBookChapters(b).length;
      return `<button class="bib-book-btn ${isNt ? "nt" : "ot"} ${idx === bibBookIdx ? "active" : ""}" onclick="window.__bibPickBook(${idx})">
        <span>${esc(b.n)}</span>
        <span style="font-size:9.5px;color:#64748b;">${realChapCount}</span>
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
    const realChaps = BIB.getBookChapters(book);
    if (!realChaps.length) {
      grid.innerHTML = `<div style="padding:8px;color:#94a3b8;font-size:10.5px;">Sin capítulos</div>`;
      return;
    }
    if (!realChaps.some(ch => ch.chapter === bibChapter)) {
      bibChapter = realChaps[0].chapter;
    }
    grid.innerHTML = realChaps.map(ch =>
      `<button class="bib-chap-btn ${ch.chapter === bibChapter ? "active" : ""}" onclick="window.__bibPickChapter(${ch.chapter})">${ch.chapter}</button>`
    ).join("");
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
          <div style="display:flex;gap:3px;flex-shrink:0;" onclick="event.stopPropagation()">
            <button class="btn btn-sm" onclick="window.__bibQueueSearchHit(${i})" title="Agregar este resultado a la Cola de Prédica">📌</button>
          </div>
        </div>`;
      }).join("");
      return;
    }

    // Vista principal: lista completa de versiculos reales del capitulo actual (respeta numeracion explicita sin desplazar ausentes)
    if (!activeBibleData || !activeBibleData.books[bibBookIdx]) {
      el.innerHTML = `<div style="padding:18px;text-align:center;color:#94a3b8;">Cargando versiculos offline...</div>`;
      return;
    }
    const book = activeBibleData.books[bibBookIdx];
    const realVerses = BIB.getChapterVerses(book, bibChapter);
    if (!realVerses.length) {
      el.innerHTML = `<div style="padding:18px;text-align:center;color:#94a3b8;">Este capítulo no contiene versículos en la versión seleccionada.</div>`;
      return;
    }
    const selSet = new Set(bibSelectedVerses);

    el.innerHTML = realVerses.map(({ verse: vNum, text: txt }) => {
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
    const book = activeBibleData && activeBibleData.books && activeBibleData.books[idx];
    const realChaps = book ? BIB.getBookChapters(book) : [];
    bibChapter = realChaps.length ? realChaps[0].chapter : 1;
    const realVerses = book ? BIB.getChapterVerses(book, bibChapter) : [];
    const firstV = realVerses.length ? realVerses[0].verse : 1;
    bibSelectedVerses = [firstV];
    bibAnchorVerse = firstV;
    bibleRightView = "chapter";
    setBibleRightView("chapter");
    renderBibleBooksCol();
    renderBibleChaptersCol();
    if (window.innerWidth <= 768) window.setBibleMobileCol("chapters");
  };

  window.__bibPickChapter = function (ch) {
    bibChapter = ch;
    const book = activeBibleData && activeBibleData.books && activeBibleData.books[bibBookIdx];
    const realVerses = book ? BIB.getChapterVerses(book, ch) : [];
    const firstV = realVerses.length ? realVerses[0].verse : 1;
    bibSelectedVerses = [firstV];
    bibAnchorVerse = firstV;
    bibleRightView = "chapter";
    setBibleRightView("chapter");
    renderBibleChaptersCol();
    if (window.innerWidth <= 768) window.setBibleMobileCol("verses");
  };

  function syncBibleVerseSelectionClasses() {
    const selSet = new Set(bibSelectedVerses);
    document.querySelectorAll("#bibleVersesList [data-vnum]").forEach(row => {
      row.classList.toggle("selected", selSet.has(Number(row.getAttribute("data-vnum"))));
    });
  }

  window.__bibClickVerse = function (ev, vNum) {
    if (bibDeselectTimer) {
      clearTimeout(bibDeselectTimer);
      bibDeselectTimer = null;
    }
    if (ev.shiftKey && bibAnchorVerse) {
      const a = Math.min(bibAnchorVerse, vNum);
      const b = Math.max(bibAnchorVerse, vNum);
      const book = activeBibleData && activeBibleData.books && activeBibleData.books[bibBookIdx];
      const realVerses = book ? BIB.getChapterVerses(book, bibChapter) : [];
      bibSelectedVerses = realVerses
        .map(v => v.verse)
        .filter(n => n >= a && n <= b);
      if (!bibSelectedVerses.length) bibSelectedVerses = [vNum];
    } else if (ev.ctrlKey || ev.metaKey) {
      if (bibSelectedVerses.includes(vNum)) {
        bibSelectedVerses = bibSelectedVerses.filter(x => x !== vNum);
        if (!bibSelectedVerses.length) bibAnchorVerse = null;
      } else {
        bibSelectedVerses.push(vNum);
        bibSelectedVerses.sort((a, b) => a - b);
        bibAnchorVerse = vNum;
      }
    } else {
      if (bibSelectedVerses.length === 1 && bibSelectedVerses[0] === vNum) {
        // 1 clic sobre el versiculo ya seleccionado lo deselecciona (espera breve para respetar doble clic EN AIRE)
        bibDeselectTimer = setTimeout(() => {
          bibDeselectTimer = null;
          bibSelectedVerses = [];
          bibAnchorVerse = null;
          syncBibleVerseSelectionClasses();
        }, 220);
        return;
      }
      bibSelectedVerses = [vNum];
      bibAnchorVerse = vNum;
    }

    syncBibleVerseSelectionClasses();
    if (!bibSelectedVerses.length) return;

    const hit = BIB.buildMultiVerseHit(activeBibleData, bibBookIdx, bibChapter, bibSelectedVerses);
    if (hit) {
      // 1 clic: previsualizar sin interrumpir OBS (si el overlay esta oculto, actualiza el borrador/vista previa)
      const liveItem = ensureScriptureOverlayItem();
      if (!liveItem.visible) {
        const target = getEditableSelectedItem();
        if (target) {
          target.content.reference = hit.reference;
          target.content.version = hit.version || "RV1909";
          target.content.verse = hit.text;
          target.content.pageIndex = 0;
          target.content.passageMeta = buildPassageMeta(hit);
          setRundownSubtitle(target, hit.reference);
          afterMutateSelected(false, true);
        }
      }
    }
  };

  window.__bibDblClickVerse = function (vNum) {
    if (bibDeselectTimer) {
      clearTimeout(bibDeselectTimer);
      bibDeselectTimer = null;
    }
    if (!bibSelectedVerses.includes(vNum)) {
      bibSelectedVerses = [vNum];
      bibAnchorVerse = vNum;
      syncBibleVerseSelectionClasses();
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
      bibSelectedVerses = (Array.isArray(h.verseNums) && h.verseNums.length)
        ? h.verseNums.slice()
        : [h.verseStart || 1];
      bibAnchorVerse = bibSelectedVerses[0];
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
    if (appState) { appState.bibleQueue = bibQueue; persistState(true, { fromManualSave: true }); }
    saveLocalBibleHelpers();
    renderBibleVersesPanel();
  };

  window.__bibClearQueue = async function () {
    const ok = await openConfirmDialog("Limpiar Cola de Prédica", "¿Deseas vaciar todos los pasajes de la Cola de Prédica?", "Vaciar cola");
    if (!ok) return;
    bibQueue = [];
    if (appState) { appState.bibleQueue = bibQueue; persistState(true, { fromManualSave: true }); }
    saveLocalBibleHelpers();
    renderBibleVersesPanel();
    showToast("Cola de Prédica vaciada", "info");
  };

  window.__bibRemoveQueue = function (idx) {
    bibQueue.splice(idx, 1);
    if (appState) { appState.bibleQueue = bibQueue; persistState(true, { fromManualSave: true }); }
    saveLocalBibleHelpers();
    renderBibleVersesPanel();
  };

  function pushHitToBibleQueue(hit) {
    if (!hit) return;
    if (!bibQueue.some(x => x.reference === hit.reference)) {
      bibQueue.push(hit);
      if (appState) { appState.bibleQueue = bibQueue; persistState(true, { fromManualSave: true }); }
      saveLocalBibleHelpers();
      showToast(`📌 ${hit.reference} agregado a Cola de Prédica`);
    } else {
      showToast(`${hit.reference} ya está en tu Cola`, "info");
    }
    renderBibleVersesPanel();
  }

  window.__bibQueueSearchHit = function (idx) {
    const h = bibSearchHits[idx];
    if (h) pushHitToBibleQueue(h);
  };

  window.addCurrentVerseToQueue = function () {
    if (!activeBibleData) return;
    if (bibleRightView === "search" && bibSearchHits.length) {
      pushHitToBibleQueue(bibSearchHits[0]);
      return;
    }
    const hit = BIB.buildMultiVerseHit(activeBibleData, bibBookIdx, bibChapter, bibSelectedVerses);
    pushHitToBibleQueue(hit);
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
        bibSelectedVerses = (parsed.verseNums && parsed.verseNums.length)
          ? parsed.verseNums.slice()
          : [parsed.verseStart];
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
        syncBibleSelectionToActiveBook();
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
      bibSelectedVerses = (parsed.verseNums && parsed.verseNums.length)
        ? parsed.verseNums.slice()
        : [parsed.verseStart];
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
    const curHit = BIB.buildMultiVerseHit(activeBibleData, bibBookIdx, bibChapter, bibSelectedVerses) || {
      bookIdx: bibBookIdx,
      chapter: bibChapter,
      verseStart: bibSelectedVerses[0] || 1,
      verseEnd: bibSelectedVerses[bibSelectedVerses.length - 1] || 1
    };
    const nextHit = BIB.stepVerse(activeBibleData, curHit, delta);
    if (!nextHit) return;

    bibBookIdx = nextHit.bookIdx;
    bibChapter = nextHit.chapter;
    bibSelectedVerses = [nextHit.verseStart];
    bibAnchorVerse = nextHit.verseStart;

    const instant = appState.settings.bibleInstantAir !== false;
    const scItem = ensureScriptureOverlayItem();
    // Si Directo al Aire esta activo y la Biblia ya esta EN AIRE, actualiza en vivo al instante
    applyBiblePassage(nextHit, instant && scItem.visible);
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
            ${b.bookCount || 66} libros${b.chapterCount ? ` • ${b.chapterCount.toLocaleString()} capítulos` : ""} • ${(b.verseCount || 0).toLocaleString()} versículos • ${esc(b.license || "")}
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

  function computeBibleSlugFromVersion(versionStr) {
    const clean = String(versionStr || "LOCAL").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_").replace(/^_+|_+$/g, "") || "local";
    return clean === "rvr1909" ? "rvr1909_custom" : clean;
  }

  function describeEncodingSource(src) {
    if (src === "bom") return "BOM";
    if (src === "xml-declaration") return "Declaración XML";
    if (src === "manual") return "Manual";
    return "Auto-detectada";
  }

  window.refreshBibleImportCollisionNotice = function () {
    const box = document.getElementById("bibleImportCollisionBox");
    const msg = document.getElementById("bibleImportCollisionMsg");
    const chk = document.getElementById("impBibAllowOverwrite");
    if (!box || !msg || !chk) return;
    if (!pendingBibleImport) {
      box.classList.remove("show");
      chk.checked = false;
      return;
    }
    const ver = (document.getElementById("impBibVersion").value || "LOCAL").trim();
    const targetSlug = computeBibleSlugFromVersion(ver);
    const existing = (biblesInfo.installed || []).find(b => !b.builtIn && b.id === targetSlug);
    if (existing) {
      if (pendingBibleImport.collisionSlug !== targetSlug) {
        chk.checked = false;
        pendingBibleImport.collisionSlug = targetSlug;
      }
      msg.textContent = `⚠️ Ya existe una Biblia instalada con la sigla "${existing.version}" (${existing.title}). Cambia la abreviatura o marca la casilla si deseas reemplazarla.`;
      box.classList.add("show");
    } else {
      pendingBibleImport.collisionSlug = "";
      box.classList.remove("show");
      chk.checked = false;
    }
  };

  function renderBibleImportPreview(inspected, preserveUserMeta) {
    const box = document.getElementById("bibleImportConfirmBox");
    if (!box || !inspected) return;

    const sumEl = document.getElementById("bibleImportSummary");
    const fmtBadge = document.getElementById("impBibFormatBadge");
    const encBadge = document.getElementById("impBibEncodingBadge");
    const encRow = document.getElementById("impBibEncRow");
    const encHint = document.getElementById("impBibEncHint");
    const encSel = document.getElementById("impBibEncodingSelect");

    if (sumEl) sumEl.textContent = "✔ Previsualización lista para importar";
    if (fmtBadge) fmtBadge.textContent = inspected.formatLabel || "Biblia";
    if (encBadge) {
      const srcLbl = describeEncodingSource(inspected.encodingSource);
      const showSrc = !(inspected.encodingSource === "bom" && /\bBOM\b/i.test(inspected.encodingLabel || ""));
      encBadge.textContent = showSrc ? `${inspected.encodingLabel} (${srcLbl})` : inspected.encodingLabel;
      encBadge.classList.toggle("ambiguous", Boolean(inspected.ambiguous));
    }
    if (encRow) encRow.classList.toggle("ambiguous", Boolean(inspected.ambiguous));
    if (encHint) {
      encHint.textContent = inspected.ambiguous
        ? "Codificación ambigua: verifica acentos/ñ abajo o cambia manualmente."
        : "Puedes cambiar la codificación manualmente si notas algún carácter extraño.";
      encHint.style.color = inspected.ambiguous ? "#fde68a" : "#94a3b8";
    }
    if (encSel && pendingBibleImport) {
      encSel.value = pendingBibleImport.encodingOverride || "auto";
    }

    const stBooks = document.getElementById("impBibStatBooks");
    const stChaps = document.getElementById("impBibStatChapters");
    const stVerses = document.getElementById("impBibStatVerses");
    if (stBooks) stBooks.textContent = String(inspected.stats.bookCount);
    if (stChaps) stChaps.textContent = inspected.stats.chapterCount.toLocaleString();
    if (stVerses) stVerses.textContent = inspected.stats.verseCount.toLocaleString();

    if (!preserveUserMeta) {
      document.getElementById("impBibVersion").value = inspected.bible.version || "LOCAL";
      document.getElementById("impBibTitle").value = inspected.bible.title || (pendingBibleImport && pendingBibleImport.fileName.replace(/\.[^.]+$/, "")) || "Biblia Local";
    }

    const sampleEl = document.getElementById("bibleImportSampleList");
    if (sampleEl) {
      const samples = inspected.sampleVerses || [];
      sampleEl.innerHTML = samples.length
        ? samples.map(s => `<div class="bib-imp-sample-row">
            <div class="bib-imp-sample-ref">${esc(s.reference)}</div>
            <div class="bib-imp-sample-txt">${esc(s.text)}</div>
          </div>`).join("")
        : `<div style="color:#94a3b8;font-size:11px;">Sin muestra disponible.</div>`;
    }

    const warnBox = document.getElementById("bibleImportWarningsBox");
    const warnList = document.getElementById("bibleImportWarningsList");
    const warns = inspected.warnings || [];
    if (warnBox && warnList) {
      if (warns.length) {
        warnList.innerHTML = warns.map(w => `<div class="bib-imp-warn-item">• ${esc(w)}</div>`).join("");
        warnBox.classList.add("show");
      } else {
        warnList.innerHTML = "";
        warnBox.classList.remove("show");
      }
    }

    box.style.display = "flex";
    window.refreshBibleImportCollisionNotice();
  }

  window.handleBibleFilePicked = function (input) {
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    const msg = document.getElementById("bibleImportStageMsg");
    if (msg) msg.textContent = "Analizando archivo y codificación...";

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rawBytes = new Uint8Array(reader.result);
        const inspected = BIB.inspectBibleImport(rawBytes, file.name, { encoding: "auto" });
        pendingBibleImport = {
          rawBytes,
          fileName: file.name,
          encodingOverride: "auto",
          inspected,
          parsed: inspected.bible,
          verseCount: inspected.stats.verseCount,
          chapterCount: inspected.stats.chapterCount,
          bookCount: inspected.stats.bookCount
        };
        const chkOverwrite = document.getElementById("impBibAllowOverwrite");
        if (chkOverwrite) chkOverwrite.checked = false;
        renderBibleImportPreview(inspected, false);
        if (msg) msg.textContent = "";
      } catch (err) {
        pendingBibleImport = null;
        document.getElementById("bibleImportConfirmBox").style.display = "none";
        if (msg) msg.textContent = "";
        showToast("Error leyendo Biblia: " + (err && err.message ? err.message : "Formato no compatible"), "warn");
      }
    };
    reader.onerror = () => {
      pendingBibleImport = null;
      document.getElementById("bibleImportConfirmBox").style.display = "none";
      if (msg) msg.textContent = "";
      showToast("No se pudo leer el archivo seleccionado.", "warn");
    };
    reader.readAsArrayBuffer(file);
  };

  window.onBibleImportEncodingChanged = function (encValue) {
    if (!pendingBibleImport || !pendingBibleImport.rawBytes) return;
    const chosen = String(encValue || "auto");
    try {
      const inspected = BIB.inspectBibleImport(pendingBibleImport.rawBytes, pendingBibleImport.fileName, { encoding: chosen });
      pendingBibleImport.encodingOverride = chosen;
      pendingBibleImport.inspected = inspected;
      pendingBibleImport.parsed = inspected.bible;
      pendingBibleImport.verseCount = inspected.stats.verseCount;
      pendingBibleImport.chapterCount = inspected.stats.chapterCount;
      pendingBibleImport.bookCount = inspected.stats.bookCount;
      renderBibleImportPreview(inspected, false);
    } catch (err) {
      showToast("No se pudo analizar con " + chosen + ": " + (err && err.message ? err.message : "Error de lectura"), "warn");
    }
  };

  window.cancelPendingBibleImport = function () {
    pendingBibleImport = null;
    document.getElementById("bibleImportConfirmBox").style.display = "none";
    const chk = document.getElementById("impBibAllowOverwrite");
    if (chk) chk.checked = false;
  };

  window.confirmInstallPendingBible = async function () {
    if (!pendingBibleImport || !pendingBibleImport.parsed) return;
    const version = (document.getElementById("impBibVersion").value || "LOCAL").trim().slice(0, 24);
    const title = (document.getElementById("impBibTitle").value || version).trim().slice(0, 80);
    const setDefault = Boolean(document.getElementById("impBibDefault").checked);
    const parsed = pendingBibleImport.parsed;
    const stats = BIB.getBibleStats(parsed);
    if (!stats.bookCount || !stats.verseCount) {
      showToast("Importación cancelada: el archivo no contiene versículos válidos.", "warn");
      return;
    }

    const targetSlug = computeBibleSlugFromVersion(version);
    const existing = (biblesInfo.installed || []).find(b => !b.builtIn && b.id === targetSlug);
    const chkOverwriteEl = document.getElementById("impBibAllowOverwrite");
    const allowOverwrite = Boolean(
      existing &&
      chkOverwriteEl &&
      chkOverwriteEl.checked &&
      pendingBibleImport.collisionSlug === targetSlug
    );
    if (existing && !allowOverwrite) {
      window.refreshBibleImportCollisionNotice();
      showToast(`Ya existe "${existing.version}". Cambia la sigla o marca la casilla de reemplazo.`, "warn");
      return;
    }

    const confirmBtn = document.getElementById("btnConfirmImportBible");
    if (confirmBtn) confirmBtn.disabled = true;

    try {
      if (serverOnline) {
        const resp = await apiFetch("/api/bibles", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: targetSlug,
            version, title,
            language: parsed.language || "es",
            license: parsed.license || "Instalada localmente",
            setDefault,
            allowOverwrite,
            books: parsed.books
          })
        });
        if (!resp.ok) {
          const e = await resp.json().catch(() => ({}));
          showToast("Error al guardar Biblia (las existentes no fueron modificadas): " + (e.error || resp.status), "warn");
          return;
        }
        const j = await resp.json();
        if (j.biblesInfo) biblesInfo = j.biblesInfo;
        activeBibleId = j.id;
        BIB.clearCacheForUrl(j.url);
      } else {
        const id = existing ? existing.id : targetSlug;
        const localClone = {
          version,
          title,
          language: parsed.language || "es",
          license: parsed.license || "Local",
          books: parsed.books,
          __loadedId: id
        };
        const metaEntry = {
          id, builtIn: false, version, title,
          language: localClone.language, license: localClone.license, url: "",
          bookCount: stats.bookCount, chapterCount: stats.chapterCount, verseCount: stats.verseCount
        };
        const existIdx = biblesInfo.installed.findIndex(b => b.id === id);
        if (existIdx >= 0) biblesInfo.installed[existIdx] = metaEntry;
        else biblesInfo.installed.push(metaEntry);
        if (setDefault) biblesInfo.defaultBibleId = id;
        activeBibleId = id;
        activeBibleData = localClone;
      }

      pendingBibleImport = null;
      document.getElementById("bibleImportConfirmBox").style.display = "none";
      const chk = document.getElementById("impBibAllowOverwrite");
      if (chk) chk.checked = false;
      syncBibleSelectorOptions();
      renderBibleManagerModal();
      if (serverOnline) {
        activeBibleData = null;
        getBibleSession().setActive(activeBibleId, null);
        await ensureActiveBibleLoaded();
      } else {
        getBibleSession().setActive(activeBibleId, activeBibleData);
      }
      syncBibleSelectionToActiveBook();
      updateDockInfo();
      renderBiblePanels();
      showToast(`✓ Biblia "${version}" instalada offline (${stats.bookCount} libros, ${stats.verseCount.toLocaleString()} versículos)`);
    } catch (err) {
      showToast("Fallo al instalar Biblia (tus Biblias previas siguen intactas): " + (err && err.message ? err.message : "Error de red"), "warn");
    } finally {
      if (confirmBtn) confirmBtn.disabled = false;
    }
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
      const rawBuf = await dl.arrayBuffer();
      if (btn) btn.textContent = "⚙ Procesando...";
      const parsed = BIB.parseImportedBible(new Uint8Array(rawBuf), slug + ".xml");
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
          allowOverwrite: false,
          books: parsed.books
        })
      });
      if (!saveResp.ok) {
        const e = await saveResp.json().catch(() => ({}));
        throw new Error(e.error || "No se pudo guardar en disco.");
      }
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
      getBibleSession().setActive(id, null);
      await ensureActiveBibleLoaded();
      renderBiblePanels();
    } else {
      const e = await r.json().catch(() => ({}));
      showToast("No se pudo cambiar la Biblia por defecto: " + (e.error || r.status), "warn");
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
    } else {
      const e = await r.json().catch(() => ({}));
      showToast("No se pudo renombrar la Biblia: " + (e.error || r.status), "warn");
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
      if (activeBibleId === id) {
        activeBibleId = "rvr1909";
        activeBibleData = null;
        getBibleSession().setActive("rvr1909", null);
      }
      syncBibleSelectorOptions();
      renderBibleManagerModal();
      showToast(`Biblia ${meta.version} desinstalada`, "info");
    } else {
      const e = await r.json().catch(() => ({}));
      showToast("No se pudo desinstalar la Biblia: " + (e.error || r.status), "warn");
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
    const liveSel = selectedLiveItem();
    const it = getDisplayItem(liveSel);
    if (it && it.service) lastGalleryService = it.service;
    const service = it ? it.service : (lastGalleryService || "lower_third");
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
        if (String(variant || "").startsWith("cd-fs-")) return 1920;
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

    const keepColorsChk = document.getElementById("chkKeepColors");
    const keepColorsPreview = Boolean(keepColorsChk && keepColorsChk.checked && it && it.style);
    const overrides = (appState && appState.templateOverrides) || {};

    const renderCard = (t, isCustom, displayIdx) => {
      const isCur = Boolean(it && explicitTemplatePickId === t.id && it.templateId === t.id);
      const isLiveTpl = Boolean(liveSel && liveSel.visible && it && it.templateId === t.id);
      const ov = overrides[t.id];
      const isCustomized = Boolean(!isCustom && ov && ov.style);
      const sampleMaxW = sampleWidthForTemplate(service, t.variant);
      const isFsThumb = Boolean(service === "countdown" && String(t.variant || "").startsWith("cd-fs-"));
      const initScale = isFsThumb ? 0.088 : fallbackScaleForService(service);
      const mergedStyle = Object.assign({
        primary: "#2563EB", accent: "#F59E0B", bg: "#0F172A", bgOpacity: 93,
        text: "#F8FAFC", textMuted: "#CBD5E1", borderColor: "#3B82F6", borderWidth: 1,
        radius: 14, surface: "satin-grad", shadow: 65, padding: 18, align: "left",
        fontFamily: "Inter", titleSize: 34, subtitleSize: 20, fontWeight: 700,
        letterSpacing: 0.2, lineHeight: 1.32, uppercase: false, textShadow: true, customCss: ""
      }, t.style, ov && ov.style ? ov.style : null, (it && it.templateId === t.id && it.style) ? it.style : null);
      if (keepColorsPreview && (!it || it.templateId !== t.id)) {
        mergedStyle.primary = it.style.primary;
        mergedStyle.accent = it.style.accent;
        mergedStyle.bg = it.style.bg;
        mergedStyle.text = it.style.text;
        mergedStyle.textMuted = it.style.textMuted;
        mergedStyle.borderColor = it.style.borderColor;
        mergedStyle.fontFamily = it.style.fontFamily;
      }
      const sampleItem = {
        service,
        templateId: t.id,
        content: sampleContent,
        transform: { maxWidth: sampleMaxW },
        style: mergedStyle
      };
      const miniHtml = RND.renderInnerCardHtml(sampleItem, appState.brand, 0, appState.userTemplates);
      const num = String(displayIdx).padStart(2, "0");
      return `<div class="tpl-card ${isCustom ? "is-custom" : ""} ${isCur ? "active" : ""} ${isLiveTpl ? "is-live-tpl" : ""}" data-tpl-id="${esc(t.id)}" onclick="window.__jveraApplyTemplate('${escJsAttr(t.id)}',false)" ondblclick="window.__jveraApplyTemplate('${escJsAttr(t.id)}',true)" title="1 clic: seleccionar / deseleccionar • Doble clic: EN AIRE / Ocultar">
        <span class="tpl-badge-corner">${isCustom ? "⭐ PROPIA" : (isCustomized ? "✦ EDITADA" : "🛡 OFICIAL")}</span>
        <span class="tpl-state-pill">${isLiveTpl ? "● EN AIRE" : "✓ SEL"}</span>
        ${isCustom ? `<div class="tpl-custom-tools" onclick="event.stopPropagation()">
          <button class="tpl-mini-btn" title="Actualizar esta plantilla con el diseño actual" onclick="window.__updateCustomTpl('${escJsAttr(t.id)}')">⟳</button>
          <button class="tpl-mini-btn" title="Renombrar" onclick="window.__renameCustomTpl('${escJsAttr(t.id)}')">✎</button>
          <button class="tpl-mini-btn del" title="Eliminar plantilla propia" onclick="window.__deleteCustomTpl('${escJsAttr(t.id)}')">✕</button>
        </div>` : ""}
        <div class="tpl-thumb ${isFsThumb ? "is-fs-thumb" : ""}">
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
              Aún no has creado plantillas propias para este servicio. Personaliza colores, fuente o posición y pulsa <strong>⭐ Crear plantilla propia</strong> para crear la primera sin tocar las 30 oficiales.
            </div>`}
      </div>`;
    }

    if (templateScope === "all" || templateScope === "official") {
      sectionsHtml += `<div>
        <div class="tpl-group-hdr">
          <span>🛡 Plantillas Oficiales (${filteredOfficial.length} de 30)</span>
          <span style="font-size:10px;text-transform:none;font-weight:600;color:#94a3b8;">1 clic: aplicar • Doble clic: EN AIRE • Personalizables y restaurables con ↺ Fábrica</span>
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
      const isFs = thumb.classList.contains("is-fs-thumb");
      const availW = Math.max(80, thumb.clientWidth - (isFs ? 4 : 18));
      const availH = Math.max(36, thumb.clientHeight - (isFs ? 4 : 28));
      const natW = card.offsetWidth || (isFs ? 1920 : 720);
      const natH = card.offsetHeight || (isFs ? 1080 : 160);
      if (natW > 0 && natH > 0) {
        const sc = Math.min(availW / natW, availH / natH, 0.52);
        scaler.style.transform = `scale(${Math.max(0.04, sc).toFixed(4)})`;
      }
    });
  }

  function syncActiveTemplateCard() {
    const liveSel = selectedLiveItem();
    const it = getDisplayItem(liveSel);
    const curId = it ? it.templateId : "";
    const isLive = Boolean(liveSel && liveSel.visible);
    document.querySelectorAll("#galleryGrid .tpl-card").forEach(el => {
      const cardId = el.getAttribute("data-tpl-id");
      const explicitMatch = Boolean(curId && explicitTemplatePickId === cardId && cardId === curId);
      const liveMatch = Boolean(curId && cardId === curId && isLive);
      el.classList.toggle("active", explicitMatch);
      el.classList.toggle("is-live-tpl", liveMatch);
      const pill = el.querySelector(".tpl-state-pill");
      if (pill) pill.textContent = liveMatch ? "● EN AIRE" : "✓ SEL";
    });
  }

  window.__jveraSetTag = function (tag) { galleryTagFilter = tag; window.renderGallery(); };

  function resolveOverlayForGalleryClick() {
    let liveItem = selectedLiveItem();
    if (liveItem) return liveItem;
    const items = (appState && appState.items) || [];
    if (lastSelectedIdBeforeClear) {
      liveItem = items.find(x => x.id === lastSelectedIdBeforeClear && x.service === lastGalleryService) || null;
    }
    if (!liveItem) {
      liveItem = items.find(x => x.service === lastGalleryService) || items[0] || null;
    }
    if (liveItem) {
      userClearedSelection = false;
      selectedId = liveItem.id;
      document.querySelectorAll("#rundownList .rd-item").forEach(el => {
        el.classList.toggle("selected", el.getAttribute("data-rd-id") === liveItem.id);
      });
    }
    return liveItem;
  }

  window.__jveraApplyTemplate = function (tplId, goLiveNow) {
    if (tplDeselectTimer) {
      clearTimeout(tplDeselectTimer);
      tplDeselectTimer = null;
    }

    const hadSelected = Boolean(selectedLiveItem());
    const liveItem = resolveOverlayForGalleryClick();
    if (!liveItem) return;

    const dispNow = getDisplayItem(liveItem);
    const isSameTpl = Boolean(dispNow && dispNow.templateId === tplId);
    const wasExplicitlyPicked = Boolean(hadSelected && explicitTemplatePickId === tplId && isSameTpl);

    // 1 clic sobre la miniatura YA clicada la deselecciona y limpia la vista previa del lienzo (espera breve para respetar doble clic EN AIRE)
    if (!goLiveNow && wasExplicitlyPicked) {
      tplDeselectTimer = setTimeout(() => {
        tplDeselectTimer = null;
        explicitTemplatePickId = null;
        stagePreviewItemId = null;
        syncActiveTemplateCard();
        renderStage();
        updateTopControls();
      }, 220);
      return;
    }

    // 1 clic sobre la misma plantilla cuando NO estaba pre-clicada la marca seleccionada y la muestra en vista previa sin perder ajustes
    if (!goLiveNow && isSameTpl) {
      explicitTemplatePickId = tplId;
      previewSelectedOnStage = true;
      stagePreviewItemId = liveItem.id;
      renderStage();
      renderInspector();
      updateTopControls();
      syncActiveTemplateCard();
      updateDockInfo();
      return;
    }

    // Doble clic sobre la misma miniatura alterna EN AIRE / Oculto preservando tus personalizaciones
    if (goLiveNow && isSameTpl) {
      explicitTemplatePickId = tplId;
      stagePreviewItemId = liveItem.id;
      window.__jveraToggle(liveItem.id);
      return;
    }

    if (liveItem.locked) {
      if (goLiveNow) {
        window.__jveraToggle(liveItem.id);
      } else {
        showToast("🔒 Overlay bloqueado — desbloquéalo para cambiar su plantilla", "warn");
      }
      return;
    }
    const it = goLiveNow ? liveItem : getEditableSelectedItem();
    if (!it) return;
    const t = CAT.getTemplateById(tplId, it.service, appState.userTemplates);
    if (!t) return;
    explicitTemplatePickId = t.id;
    previewSelectedOnStage = true;
    stagePreviewItemId = liveItem.id;
    pushUndoSnapshot(true);
    const keepColors = document.getElementById("chkKeepColors").checked;
    const prevStyle = Object.assign({}, it.style);
    const savedOv = (appState && appState.templateOverrides && appState.templateOverrides[t.id]) || null;

    it.templateId = t.id;
    it.style = Object.assign({}, it.style, JSON.parse(JSON.stringify(t.style)), (savedOv && savedOv.style) ? JSON.parse(JSON.stringify(savedOv.style)) : null);
    if (keepColors) {
      it.style.primary = prevStyle.primary; it.style.accent = prevStyle.accent;
      it.style.bg = prevStyle.bg; it.style.text = prevStyle.text;
      it.style.textMuted = prevStyle.textMuted; it.style.borderColor = prevStyle.borderColor;
      it.style.fontFamily = prevStyle.fontFamily;
    }
    it.animation.in = (savedOv && savedOv.animIn) || t.animIn || it.animation.in;
    it.animation.out = (savedOv && savedOv.animOut) || t.animOut || it.animation.out;

    // Restablecer posición base limpia (respetando personalización previa de esta plantilla si existe)
    const svcDef = CAT.defaultTransformForService(it.service);
    const targetPos = Object.assign({}, svcDef, t.pos || {}, (savedOv && savedOv.pos) ? savedOv.pos : null);
    it.transform.maxWidth = targetPos.maxWidth;
    it.transform.y = targetPos.y;
    if (targetPos.scale !== undefined) it.transform.scale = targetPos.scale;
    const shouldAutoCenter = (!t.pos && (it.service === "scripture" || it.service === "countdown" || it.service === "ticker")) ||
                             (t.style && t.style.align === "center" && it.service !== "bug" && it.service !== "giving");
    it.transform.x = shouldAutoCenter ? RND.computeCenteredX(it) : targetPos.x;
    if (it.service === "giving") autoFitGivingSlotForQr(it);

    if (goLiveNow) {
      draftItems.delete(it.id);
      it.visible = true;
      applyLocalExclusiveChannel(it.id);
      const saved = persistState(true, { liveAction: true, id: it.id });
      renderRundown();
      renderStage();
      renderInspector();
      updateTopControls();
      syncActiveTemplateCard();
      window.testSelectedAnim();
      saved.then(ok => { if (ok) showToast(`● "${t.name}" EN AIRE`); });
    } else {
      // NO reconstruir #galleryGrid en el 1er clic para que ondblclick funcione siempre al 100%
      afterMutateSelected(true, true);
      updateTopControls();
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

  window.openFactoryResetModal = function () {
    const liveSel = selectedLiveItem();
    const disp = getDisplayItem(liveSel);
    const service = (disp && disp.service) || lastGalleryService || "lower_third";
    const svc = CAT.SERVICES.find(s => s.id === service) || CAT.SERVICES[0];
    const otherNames = CAT.SERVICES.filter(s => s.id !== service).slice(0, 3).map(s => s.name).join(", ");
    const sameSvcItems = (appState && appState.items || []).filter(x => x.service === service);
    const sameSvcCustomTpls = getCustomTemplatesForService(service);
    const curTpl = disp ? CAT.getTemplateById(disp.templateId, service, appState.userTemplates) : null;

    document.getElementById("factoryModalTitle").textContent = `↺ Restaurar de fábrica — ${svc.icon} ${svc.name}`;
    document.getElementById("factoryModalScopeBanner").innerHTML =
      `Esta acción aplica <strong>exclusivamente a ${esc(svc.name)}</strong>. Tus demás capas (${esc(otherNames)}, etc.) <strong>no se tocarán</strong>.`;

    const btnOne = document.getElementById("btnFactoryOne");
    const optOneTitle = document.getElementById("factoryOptOneTitle");
    const optOneDesc = document.getElementById("factoryOptOneDesc");
    if (disp && !disp.locked) {
      const tplLabel = curTpl ? curTpl.name : disp.templateId;
      optOneTitle.textContent = `1. Solo esta plantilla (${tplLabel})`;
      optOneDesc.textContent = `Devuelve a sus valores de fábrica únicamente el diseño actual de este ${svc.name} (colores, fuente, posición y animación). Conserva tus textos y no borra tus plantillas propias.`;
      btnOne.disabled = false;
      btnOne.textContent = `↺ Solo esta plantilla (${svc.name})`;
    } else if (disp && disp.locked) {
      optOneTitle.textContent = `1. Solo esta plantilla (🔒 bloqueada)`;
      optOneDesc.textContent = `Este ${svc.name} tiene el candado 🔒 activado. Desbloquéalo en la escaleta si deseas restaurarlo.`;
      btnOne.disabled = true;
      btnOne.textContent = "🔒 Desbloquea este overlay primero";
    } else {
      optOneTitle.textContent = `1. Solo esta plantilla`;
      optOneDesc.textContent = `Selecciona un overlay de ${svc.name} en la escaleta para restaurar solo su plantilla actual.`;
      btnOne.disabled = true;
      btnOne.textContent = "Selecciona un overlay primero";
    }

    document.getElementById("factoryOptAllTitle").textContent = `2. Todas las plantillas de ${svc.name}`;
    document.getElementById("factoryOptAllDesc").textContent =
      `Restaura de fábrica ${sameSvcItems.length} overlay(s) desbloqueado(s) de ${svc.name}${sameSvcCustomTpls.length ? ` y elimina ${sameSvcCustomTpls.length} plantilla(s) propia(s) de ${svc.name}` : ""}. Las 30 plantillas oficiales de ${svc.name} y todos los demás servicios permanecen intactos.`;
    const btnAll = document.getElementById("btnFactoryAllService");
    btnAll.textContent = `↺ Todas las plantillas de ${svc.name}`;

    document.getElementById("factoryResetModal").dataset.service = service;
    document.getElementById("factoryResetModal").classList.add("open");
  };

  window.executeFactoryReset = async function (scope) {
    const modal = document.getElementById("factoryResetModal");
    const service = (modal && modal.dataset.service) || lastGalleryService || "lower_third";
    const svc = CAT.SERVICES.find(s => s.id === service) || CAT.SERVICES[0];

    if (scope === "single") {
      const it = getEditableSelectedItem();
      if (!it || it.service !== service) { closeModal("factoryResetModal"); return; }
      if (it.locked) {
        showToast("🔒 Desbloquea el diseño antes de restaurar valores de fábrica", "warn");
        return;
      }
      const curTpl = CAT.getTemplateById(it.templateId, it.service, appState.userTemplates);
      const baseId = (curTpl && curTpl.baseOfficialId) || (curTpl && curTpl.builtIn ? curTpl.id : null);
      const factory = CAT.getTemplateById(baseId, it.service);
      if (!factory) return;
      pushUndoSnapshot(true);
      const fresh = CAT.createNewOverlayItem(it.service, factory.id);
      if (appState.templateOverrides) {
        delete appState.templateOverrides[it.templateId];
        delete appState.templateOverrides[factory.id];
      }
      it.templateId = factory.id;
      it.style = fresh.style;
      it.transform = fresh.transform;
      it.animation = fresh.animation;
      closeModal("factoryResetModal");
      afterMutateSelected(true, true);
      syncActiveTemplateCard();
      showToast(`↺ ${svc.name}: restaurada solo "${factory.name}" de fábrica`, "info");
      return;
    }

    if (scope === "service") {
      pushUndoSnapshot(true);
      let resetCount = 0;
      if (appState.templateOverrides) {
        for (const key of Object.keys(appState.templateOverrides)) {
          const ov = appState.templateOverrides[key];
          if (ov && ov.service === service) delete appState.templateOverrides[key];
        }
      }
      for (const item of (appState.items || [])) {
        if (item.service !== service || item.locked) continue;
        const curTpl = CAT.getTemplateById(item.templateId, service, appState.userTemplates);
        const baseId = (curTpl && curTpl.baseOfficialId) || (curTpl && curTpl.builtIn ? curTpl.id : null);
        const factory = CAT.getTemplateById(baseId, service);
        if (!factory) continue;
        const fresh = CAT.createNewOverlayItem(service, factory.id);
        item.templateId = factory.id;
        item.style = fresh.style;
        item.transform = fresh.transform;
        item.animation = fresh.animation;
        draftItems.delete(item.id);
        resetCount++;
      }
      const beforeCustom = (appState.userTemplates || []).length;
      appState.userTemplates = (appState.userTemplates || []).filter(t => t && t.service !== service);
      const removedCustom = beforeCustom - appState.userTemplates.length;

      closeModal("factoryResetModal");
      if (!await persistState(true, { fromManualSave: true })) return;
      renderAll();
      showToast(`↺ ${svc.name}: ${resetCount} overlay(s) restaurado(s)${removedCustom ? ` y ${removedCustom} plantilla(s) propia(s) eliminada(s)` : ""} (demás servicios intactos)`, "info");
    }
  };

  window.resetSelectedToFactory = window.openFactoryResetModal;

  window.openSaveCustomTemplateModal = function () {
    const it = getDisplayItem(selectedLiveItem());
    if (!it) return;
    document.getElementById("ctName").value = `${it.name.replace(/^[^—]+—\s*/, "")} (Propia)`;
    document.getElementById("ctTag").value = "Iglesia";
    openModal("saveTplModal");
    setTimeout(() => document.getElementById("ctName").focus(), 50);
  };

  window.confirmSaveCustomTemplate = async function () {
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
    closeModal("saveTplModal");
    setTemplateScope("custom");
    switchBottomTab("templates");
    renderRundown();
    if (await persistState(true, { fromManualSave: true })) {
      showToast(`⭐ Plantilla "${name}" guardada en Mis Plantillas (PC y tablet)`);
    }
  };

  window.__updateCustomTpl = async function (tplId) {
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
    renderGallery();
    if (await persistState(true, { fromManualSave: true })) {
      showToast(`✓ Plantilla "${tpl.name}" actualizada y guardada`);
    }
  };

  window.__renameCustomTpl = async function (tplId) {
    const tpl = (appState.userTemplates || []).find(t => t.id === tplId);
    if (!tpl) return;
    const next = await openPromptDialog("Renombrar Mi Plantilla", "Nuevo nombre para tu plantilla propia:", tpl.name, "Renombrar");
    if (!next || !next.trim()) return;
    pushUndoSnapshot(true);
    tpl.name = next.trim();
    renderGallery();
    renderRundown();
    if (await persistState(true, { fromManualSave: true })) {
      showToast(`✓ Renombrada a "${tpl.name}"`);
    }
  };

  window.__deleteCustomTpl = async function (tplId) {
    const tpl = (appState.userTemplates || []).find(t => t.id === tplId);
    if (!tpl) return;
    const ok = await openConfirmDialog("Eliminar plantilla propia", `¿Eliminar tu plantilla "${tpl.name}"?\n(Las 180 plantillas oficiales nunca se tocan).`, "Eliminar");
    if (!ok) return;
    pushUndoSnapshot(true);
    appState.userTemplates = (appState.userTemplates || []).filter(t => t.id !== tplId);
    renderGallery();
    renderRundown();
    if (await persistState(true, { fromManualSave: true })) {
      showToast(`Plantilla "${tpl.name}" eliminada`, "info");
    }
  };

  // --------------------------------------------------------------------------
  // INSPECTOR DERECHO COMPLETO (CON RESPETO AL CANDADO DE DISENO)
  // --------------------------------------------------------------------------
  const QUICK_PALETTES = [
    { name: "Iglesia Azul",  primary: "#2563EB", accent: "#F59E0B", bg: "#0F172A", text: "#F8FAFC", border: "#3B82F6" },
    { name: "Dorado Eleg.",  primary: "#D97706", accent: "#FDE68A", bg: "#141210", text: "#FFFBEB", border: "#D97706" },
    { name: "Esmeralda",     primary: "#10B981", accent: "#A7F3D0", bg: "#0B1F1A", text: "#ECFDF5", border: "#10B981" },
    { name: "Adoración",     primary: "#7C3AED", accent: "#F472B6", bg: "#160F29", text: "#F8FAFC", border: "#8B5CF6" },
    { name: "Blanco TV",     primary: "#2563EB", accent: "#0EA5E9", bg: "#F8FAFC", text: "#0F172A", border: "#CBD5E1" },
    { name: "Negro Pro",     primary: "#E11D48", accent: "#F59E0B", bg: "#09090B", text: "#FAFAFA", border: "#3F3F46" }
  ];

  window.__applyQuickPalette = function (idx) {
    const p = QUICK_PALETTES[idx];
    const it = getEditableSelectedItem();
    if (!p || !it || it.locked) return;
    pushUndoSnapshot(true);
    it.style.primary = p.primary;
    it.style.accent = p.accent;
    it.style.bg = p.bg;
    it.style.text = p.text;
    it.style.textMuted = autoMutedForBg(p.bg);
    it.style.borderColor = p.border;
    afterMutateSelected(true, true, { designChanged: true });
    showToast(`🎨 Paleta "${p.name}" aplicada`, "info");
  };

  window.__applyQuickTextSize = function (mainSz, subSz) {
    const it = getEditableSelectedItem();
    if (!it || it.locked) return;
    pushUndoSnapshot(true);
    it.style.titleSize = mainSz;
    if (subSz) it.style.subtitleSize = subSz;
    afterMutateSelected(true, true, { designChanged: true });
  };

  window.switchInspTab = function (tab) {
    const norm = tab === "typo" ? "style" : (["content", "style", "pos"].includes(tab) ? tab : "content");
    inspTab = norm;
    ["content", "style", "pos"].forEach(k => {
      const el = document.getElementById("itab-" + k);
      if (el) el.classList.toggle("active", k === norm);
    });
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

  function renderInspectorContextBar(it) {
    const bar = document.getElementById("inspContextBar");
    if (!bar) return;
    if (!it) {
      bar.innerHTML = `<div class="insp-ctx-meta">
        <span class="insp-ctx-title">Sin selección</span>
        <span class="insp-ctx-sub">Elige un overlay en la escaleta</span>
      </div>`;
      return;
    }
    const svc = getRundownService(it);
    const tpl = CAT.getTemplateById(it.templateId, it.service, appState && appState.userTemplates);
    const sub = getRundownSubtitle(it).trim();
    bar.innerHTML = `
      <div class="insp-ctx-meta">
        <span class="insp-ctx-title">${svc.icon} ${esc(svc.name)}${sub ? ` · ${esc(sub)}` : ""}</span>
        <span class="insp-ctx-sub">Plantilla: ${tpl ? esc(tpl.name) : esc(it.templateId)}</span>
      </div>
      <button class="btn btn-sm btn-blue" onclick="openTemplatesForSelected()" title="Cambiar la plantilla visual de este overlay">🎨 Plantillas</button>
    `;
  }

  let advStyleOpen = false;
  let advPosOpen = false;
  window.__setAdvOpen = function (which, isOpen) {
    if (which === "style") advStyleOpen = Boolean(isOpen);
    else if (which === "pos") advPosOpen = Boolean(isOpen);
  };

  function renderInspector() {
    const body = document.getElementById("inspectorBody");
    const it = getDisplayItem(selectedLiveItem());
    renderInspectorContextBar(it);
    if (!it) {
      body.innerHTML = `<div style="color:#94a3b8;text-align:center;padding:34px 14px;display:flex;flex-direction:column;gap:8px;align-items:center;">
        <div style="font-size:24px;opacity:0.7;">🎛️</div>
        <strong style="color:#e2e8f0;font-size:12px;">Ningún overlay seleccionado</strong>
        <span style="font-size:11px;line-height:1.45;">Haz <strong>1 clic</strong> en una tarjeta de la escaleta para seleccionarla y editarla, otro clic para deseleccionar, o <strong>doble clic</strong> para sacarla EN AIRE.</span>
      </div>`;
      return;
    }

    const c = it.content, st = it.style, tr = it.transform, an = it.animation;
    const disAttr = it.locked ? "disabled" : "";

    if (inspTab === "content") {
      let svcFields = "";
      if (it.service === "lower_third") {
        const speakers = (appState && appState.speakerPresets) || [];
        const curTitleLower = String(c.title || "").trim().toLowerCase();
        const spkHtml = speakers.map((sp, idx) => {
          const isCur = curTitleLower && String(sp.title || "").trim().toLowerCase() === curTitleLower;
          return `
            <span class="spk-chip${isCur ? " active" : ""}" onclick="window.__applySpeakerPreset(${idx})" title="${esc((sp.subtitle || "Sin cargo") + (sp.kicker ? " · " + sp.kicker : ""))}">
              <span>🎤 ${esc(sp.title)}</span>
              <button class="spk-chip-del" onclick="event.stopPropagation();window.__delSpeakerPreset(${idx})" title="Quitar del directorio">✕</button>
            </span>
          `;
        }).join("");
        const isAlreadyInDir = curTitleLower && speakers.some(sp => String(sp.title || "").trim().toLowerCase() === curTitleLower);
        const curHide = Number(an.autoHideSec || 0);
        svcFields = `
          <div class="field"><label>Nombre del predicador / invitado</label><input type="text" value="${esc(c.title)}" placeholder="Ej: Pr. Juan Vera" oninput="window.__uPreacherTitle(this.value)" /></div>
          <div class="field"><label>Cargo / Serie / Mensaje</label><input type="text" value="${esc(c.subtitle)}" placeholder="Ej: Serie: Viviendo en Gracia" oninput="window.__uContent('subtitle',this.value)" /></div>
          <div class="field"><label>Etiqueta superior (Kicker opcional)</label><input type="text" value="${esc(c.kicker)}" placeholder="Ej: MENSAJE DE HOY" oninput="window.__uContent('kicker',this.value)" /></div>
          ${assetPickerBlock("Foto / Logo del predicador", "imageUrl", c.imageUrl)}
          <div class="box-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
              <strong style="font-size:11px;color:#e2e8f0;">🎤 Lista rápida de predicadores</strong>
              <button class="btn btn-sm btn-green" onclick="window.__saveCurrentSpeakerPreset()" title="Añade o actualiza este predicador en tu lista reutilizable para cambiarlo en 1 toque desde PC o tablet">${isAlreadyInDir ? "✓ Actualizar en lista" : "+ Añadir a lista"}</button>
            </div>
            <div style="font-size:10px;color:#94a3b8;line-height:1.35;">Toca un nombre para cargarlo al instante (mantiene tu plantilla y colores).</div>
            <div class="speaker-chips">${spkHtml || `<span style="font-size:10.5px;color:#64748b;">Lista vacía. Escribe el nombre arriba y pulsa <strong>+ Añadir a lista</strong>.</span>`}</div>
          </div>
          <div class="field"><label>Auto-ocultar rápido (TV Broadcast)</label>
            <div class="quick-pills">
              ${[0, 8, 12, 20].map(sec => `<button class="btn btn-sm ${curHide === sec ? "active" : ""}" onclick="window.__uAnim('autoHideSec',${sec});renderInspector();">${sec === 0 ? "Fijo" : sec + "s"}</button>`).join("")}
            </div>
          </div>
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
          <div class="box-card">
            <strong style="font-size:11px;color:#93c5fd;">🏛 Logo de la Iglesia y Fondo (ideal Pantalla Completa)</strong>
            <label class="chk-line">
              <input type="checkbox" ${c.showLogo !== false ? "checked" : ""} onchange="window.__uContent('showLogo',this.checked,true)" />
              Mostrar logo / nombre de la iglesia
            </label>
            ${c.showLogo !== false ? `
              <div class="field">
                <label>Tamaño del logo <span class="val">${Math.max(48, Math.min(260, Number(c.logoSize ?? 120)))}px</span></label>
                <input type="range" min="48" max="240" step="4" value="${Math.max(48, Math.min(240, Number(c.logoSize ?? 120)))}" oninput="window.__uContent('logoSize',Number(this.value));this.previousElementSibling.querySelector('.val').textContent=this.value+'px'" />
              </div>
              ${assetPickerBlock("Logo propio para esta cuenta (vacío = usa Mi Marca)", "logoUrl", c.logoUrl)}
            ` : ""}
            ${assetPickerBlock("Imagen de fondo opcional (Pantalla Completa)", "bgImageUrl", c.bgImageUrl)}
            ${c.bgImageUrl ? `
              <div class="field">
                <label>Visibilidad de la imagen de fondo <span class="val">${Math.max(5, Math.min(90, Number(c.bgImageOpacity ?? 35)))}%</span></label>
                <input type="range" min="5" max="90" step="5" value="${Math.max(5, Math.min(90, Number(c.bgImageOpacity ?? 35)))}" oninput="window.__uContent('bgImageOpacity',Number(this.value));this.previousElementSibling.querySelector('.val').textContent=this.value+'%'" />
              </div>
            ` : ""}
          </div>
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
        const qrSize = Math.max(110, Math.min(420, Number(c.qrSize ?? 220)));
        const qrPad = Math.max(6, Math.min(28, Number(c.qrPadding ?? 12)));
        const qrRad = Math.max(0, Math.min(28, Number(c.qrRadius ?? 14)));
        const qrFg = safeHexColor(c.qrFgColor, "#0F172A");
        const qrBg = safeHexColor(c.qrBgColor, "#FFFFFF");
        const qrLayout = ["auto", "left", "right", "top", "qr-only", "hide"].includes(c.qrLayout) ? c.qrLayout : "auto";
        const curHide = Number(an.autoHideSec || 0);
        const qrPreviewData = buildGivingQrPreviewAndDiag(c);
        const layouts = [
          { id: "auto", label: "Plantilla" },
          { id: "left", label: "QR Izq" },
          { id: "right", label: "QR Der" },
          { id: "top", label: "QR Arriba" },
          { id: "qr-only", label: "Solo QR" },
          { id: "hide", label: "Ocultar QR" }
        ];
        const sizePresets = [
          { sz: 150, label: "Compacto 150" },
          { sz: 220, label: "Stream 220" },
          { sz: 300, label: "TV 300" },
          { sz: 380, label: "Proyector 380" }
        ];
        svcFields = `
          <div class="box-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong style="font-size:11px;color:#86efac;">📲 Código QR Broadcast (100% Offline)</strong>
              <span style="font-size:10px;color:#94a3b8;">Escaneable desde TV y proyector</span>
            </div>
            <div class="qr-studio-preview-row">
              <div id="qrStudioThumbPreview" class="qr-studio-thumb" style="background:${qrBg};border-radius:${Math.min(14, qrRad)}px;">${qrPreviewData.thumbHtml}</div>
              <div id="qrStudioDiagList" class="qr-diag-list">${qrPreviewData.diagHtml}</div>
            </div>
            <div class="field">
              <label>Enlace del QR (sin caducidad ni webs externas)</label>
              <input type="text" value="${esc(c.qrText || "")}" placeholder="Ej: https://tuiglesia.org/ofrendas" oninput="window.__uQrField('qrText',this.value)" />
            </div>
            <div class="field">
              <label>Tamaño del QR <span class="val" id="qrSizeValLbl">${qrSize}px</span></label>
              <input id="qrSizeRange" type="range" min="110" max="420" step="5" value="${qrSize}" oninput="window.__uQrSize(Number(this.value))" />
              <div class="quick-pills" style="margin-top:3px;">
                ${sizePresets.map(p => `<button class="btn btn-sm ${qrSize === p.sz ? "active" : ""}" onclick="window.__uQrPreset(${p.sz})">${p.label}</button>`).join("")}
              </div>
            </div>
            <div class="field">
              <label>Disposición del QR</label>
              <div class="qr-layout-grid">
                ${layouts.map(l => `<button class="btn btn-sm ${qrLayout === l.id ? "active" : ""}" onclick="window.__uQrLayout('${l.id}')">${l.label}</button>`).join("")}
              </div>
            </div>
            <div class="field">
              <label>Llamado bajo el QR (CTA)</label>
              <input type="text" value="${esc(c.qrCaption ?? "ESCANEA PARA OFRENDAR")}" placeholder="Ej: ESCANEA PARA OFRENDAR" oninput="window.__uContent('qrCaption',this.value)" />
            </div>
            <div class="row2">
              <div class="field"><label>Margen QR <span class="val">${qrPad}px</span></label><input type="range" min="6" max="28" step="1" value="${qrPad}" oninput="window.__uContent('qrPadding',Number(this.value));this.previousElementSibling.querySelector('.val').textContent=this.value+'px'" /></div>
              <div class="field"><label>Esquinas QR <span class="val">${qrRad}px</span></label><input type="range" min="0" max="28" step="1" value="${qrRad}" oninput="window.__uContent('qrRadius',Number(this.value));this.previousElementSibling.querySelector('.val').textContent=this.value+'px'" /></div>
            </div>
            <div class="color-grid">
              <div class="color-chip"><span>Módulos</span><input type="color" value="${qrFg}" oninput="window.__uQrField('qrFgColor',this.value)" /></div>
              <div class="color-chip"><span>Fondo QR</span><input type="color" value="${qrBg}" oninput="window.__uQrField('qrBgColor',this.value)" /></div>
            </div>
            <div style="display:flex;justify-content:flex-end;">
              <button class="btn btn-sm" onclick="window.__resetQrColors()">↺ Alto contraste (Negro / Blanco)</button>
            </div>
          </div>
          <div class="field"><label>Duración recomendada en pantalla (Auto-ocultar)</label>
            <div class="quick-pills">
              ${[0, 45, 60, 90].map(sec => `<button class="btn btn-sm ${curHide === sec ? "active" : ""}" onclick="window.__uAnim('autoHideSec',${sec});renderInspector();">${sec === 0 ? "Fijo" : sec + "s"}</button>`).join("")}
            </div>
          </div>
          <div class="field"><label>Etiqueta superior</label><input type="text" value="${esc(c.kicker)}" oninput="window.__uContent('kicker',this.value)" /></div>
          <div class="field"><label>Título</label><input type="text" value="${esc(c.title)}" oninput="window.__uContent('title',this.value)" /></div>
          <div class="field"><label>Alternativa para móvil (Bizum / IBAN / Transferencia)</label><textarea oninput="window.__uQrField('details',this.value)">${esc(c.details)}</textarea></div>
          <div class="field"><label>URL corta o Redes (respaldo legible)</label><input type="text" value="${esc(c.handle)}" oninput="window.__uQrField('handle',this.value)" /></div>
          ${assetPickerBlock("O subir imagen de Código QR propia (PayPal / MercadoPago / Bizum)", "qrImageUrl", c.qrImageUrl)}
          ${c.qrImageUrl ? `
            <div class="box-card" style="border-color:#0284c7;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                <strong style="font-size:11px;color:#7dd3fc;">✂️ Recorte y Encuadre de Foto QR</strong>
                <button class="btn btn-sm btn-blue" type="button" onclick="openQrCropModal()">✂️ Recortar / Encuadrar</button>
              </div>
              <div class="field">
                <label>Zoom de la foto <span class="val">${Math.max(50, Math.min(350, Number(c.qrImgZoom ?? 100)))}%</span></label>
                <input type="range" min="50" max="350" step="2" value="${Math.max(50, Math.min(350, Number(c.qrImgZoom ?? 100)))}" oninput="window.__uQrField('qrImgZoom',Number(this.value));this.previousElementSibling.querySelector('.val').textContent=this.value+'%'" />
              </div>
              <div class="row2">
                <div class="field">
                  <label>Mover X <span class="val">${Math.max(-60, Math.min(60, Number(c.qrImgOffsetX ?? 0)))}%</span></label>
                  <input type="range" min="-60" max="60" step="1" value="${Math.max(-60, Math.min(60, Number(c.qrImgOffsetX ?? 0)))}" oninput="window.__uQrField('qrImgOffsetX',Number(this.value));this.previousElementSibling.querySelector('.val').textContent=this.value+'%'" />
                </div>
                <div class="field">
                  <label>Mover Y <span class="val">${Math.max(-60, Math.min(60, Number(c.qrImgOffsetY ?? 0)))}%</span></label>
                  <input type="range" min="-60" max="60" step="1" value="${Math.max(-60, Math.min(60, Number(c.qrImgOffsetY ?? 0)))}" oninput="window.__uQrField('qrImgOffsetY',Number(this.value));this.previousElementSibling.querySelector('.val').textContent=this.value+'%'" />
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn btn-sm" type="button" onclick="window.__rotateQrImg()">↻ Rotar 90° (${Number(c.qrImgRotate || 0)}°)</button>
                <button class="btn btn-sm" type="button" onclick="window.__resetQrImgFrame()">↺ Centrar encuadre</button>
              </div>
            </div>
          ` : ""}
        `;
      }

      const fixedSvc = getRundownService(it);
      body.innerHTML = `
        ${svcFields}
        <div class="field" style="padding-top:6px; border-top:1px solid var(--border);">
          <label>Etiqueta corta en escaleta <span class="val" style="color:#94a3b8;font-weight:700;">${esc(fixedSvc.name)}</span></label>
          <input id="inpRundownAlias" type="text" value="${esc(getRundownSubtitle(it))}" placeholder="Ej: Pastor Principal, Culto 11h, Anuncios..." oninput="window.__uName(this.value)" />
        </div>
      `;
      return;
    }

    if (inspTab === "style" || inspTab === "typo") {
      const surfOpts = RND.SURFACES.map(s => `<option value="${s.id}" ${(st.surface || "satin-grad") === s.id ? "selected" : ""}>${s.name}</option>`).join("");
      const curFont = st.fontFamily || "Inter";
      const sampleTxt = (it.service === "countdown")
        ? "05:00 • Comenzamos"
        : (it.service === "scripture"
            ? "El Señor es mi pastor · 23:1"
            : ((c && (c.title || c.label || c.heading)) ? String(c.title || c.label || c.heading).slice(0, 30) : "Abc 123 · Dios es amor"));
      const curTitleSz = Number(st.titleSize ?? 36);
      const sizeOpts = it.service === "countdown"
        ? [{ lbl: "Compacto", m: 54, s: 20 }, { lbl: "Normal", m: 82, s: 24 }, { lbl: "Grande", m: 110, s: 28 }]
        : [{ lbl: "Pequeño", m: 28, s: 18 }, { lbl: "Normal", m: 38, s: 22 }, { lbl: "Grande", m: 48, s: 26 }, { lbl: "XL", m: 60, s: 30 }];

      body.innerHTML = `
        ${lockBannerHtml(it)}
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          <button class="btn btn-sm btn-blue" style="flex:1;" ${disAttr} onclick="window.__applyBrandToSelected()">🎨 Aplicar Mi Marca</button>
          <button class="btn btn-sm" onclick="openModal('brandModal')" title="Configurar colores y logo global de la iglesia">⚙ Marca</button>
          <button class="btn btn-sm btn-amber" onclick="openSaveCustomTemplateModal()" title="Crea una plantilla visual nueva y reutilizable en Mis Plantillas">⭐ Crear plantilla</button>
        </div>

        <div class="field">
          <label>Paletas rápidas (1 clic)</label>
          <div class="palette-grid">
            ${QUICK_PALETTES.map((p, idx) => `
              <button type="button" class="palette-btn" ${disAttr} onclick="window.__applyQuickPalette(${idx})">
                <div class="palette-swatches">
                  <span class="palette-dot" style="background:${p.bg};"></span>
                  <span class="palette-dot" style="background:${p.primary};"></span>
                  <span class="palette-dot" style="background:${p.accent};"></span>
                </div>
                <span class="palette-name">${esc(p.name)}</span>
              </button>
            `).join("")}
          </div>
        </div>

        <div class="field">
          <label>Colores personalizados (100% editables)</label>
          <div class="color-grid">
            <div class="color-chip"><span>Primario</span><input type="color" ${disAttr} value="${safeHexColor(st.primary, "#2563EB")}" oninput="window.__uStyle('primary',this.value)" /></div>
            <div class="color-chip"><span>Acento</span><input type="color" ${disAttr} value="${safeHexColor(st.accent, "#F59E0B")}" oninput="window.__uStyle('accent',this.value)" /></div>
            <div class="color-chip"><span>Fondo</span><input type="color" ${disAttr} value="${safeHexColor(st.bg, "#0F172A")}" oninput="window.__uStyle('bg',this.value)" /></div>
            <div class="color-chip"><span>Borde</span><input type="color" ${disAttr} value="${safeHexColor(st.borderColor, "#334155")}" oninput="window.__uStyle('borderColor',this.value)" /></div>
            <div class="color-chip"><span>Texto 1</span><input type="color" ${disAttr} value="${safeHexColor(st.text, "#FFFFFF")}" oninput="window.__uStyle('text',this.value)" /></div>
            <div class="color-chip"><span>Texto 2</span><input type="color" ${disAttr} value="${safeHexColor(st.textMuted, "#CBD5E1")}" oninput="window.__uStyle('textMuted',this.value)" /></div>
          </div>
        </div>

        <div class="row2">
          <div class="field">
            <label>Superficie</label>
            <select ${disAttr} onchange="window.__uStyle('surface',this.value)">${surfOpts}</select>
          </div>
          ${sliderField("Opacidad fondo", st.bgOpacity ?? 93, 20, 100, "%", "bgOpacity", 1, disAttr)}
        </div>

        <div class="field">
          <label>Tipografía (vista previa real) <span class="val">${esc(curFont)}</span></label>
          <input id="fontPickerSearch" type="text" value="${esc(fontFilterQuery)}" placeholder="Buscar fuente (Playfair, Oswald, Inter...)" oninput="window.__filterFontList(this.value)" />
          <div id="visualFontList" class="font-pick-list">${renderVisualFontCardsHtml(curFont, sampleTxt, disAttr)}</div>
        </div>

        <div class="field">
          <label>Tamaño de letra rápido</label>
          <div class="quick-pills">
            ${sizeOpts.map(o => `<button class="btn btn-sm ${Math.abs(curTitleSz - o.m) <= 3 ? "active" : ""}" ${disAttr} onclick="window.__applyQuickTextSize(${o.m},${o.s})">${o.lbl}</button>`).join("")}
          </div>
        </div>
        ${sliderField("Tamaño principal", st.titleSize ?? 36, 16, 150, "px", "titleSize", 1, disAttr)}

        <details class="adv-details" ${advStyleOpen ? "open" : ""} ontoggle="window.__setAdvOpen('style', this.open)">
          <summary>⚙ Más ajustes de diseño (bordes, sombra, espaciado, peso)</summary>
          <div class="adv-body">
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
            ${sliderField("Tamaño subtítulo", st.subtitleSize ?? 22, 14, 56, "px", "subtitleSize", 1, disAttr)}
            <div class="field"><label>Peso tipográfico</label>
              <select ${disAttr} onchange="window.__uStyle('fontWeight',Number(this.value))">
                ${[400, 500, 600, 700, 800, 900].map(w => `<option value="${w}" ${(st.fontWeight || 700) === w ? "selected" : ""}>${w}</option>`).join("")}
              </select>
            </div>
            ${sliderField("Espaciado letras", st.letterSpacing ?? 0, -1, 10, "px", "letterSpacing", 0.5, disAttr)}
            ${sliderField("Altura de línea", st.lineHeight ?? 1.25, 0.9, 2.0, "", "lineHeight", 0.05, disAttr)}
            <label class="chk-line"><input type="checkbox" ${disAttr} ${st.uppercase ? "checked" : ""} onchange="window.__uStyle('uppercase',this.checked)" /> MAYÚSCULAS</label>
            <label class="chk-line"><input type="checkbox" ${disAttr} ${st.textShadow ? "checked" : ""} onchange="window.__uStyle('textShadow',this.checked)" /> Sombra de legibilidad</label>
            <button class="btn btn-sm btn-blue" ${disAttr} onclick="window.triggerUpload('font')">+ Importar fuente (.ttf / .otf / .woff2)</button>
          </div>
        </details>
      `;
      return;
    }

    const animOpts = (cur) => CAT.ANIMATIONS.map(a => `<option value="${a.id}" ${cur === a.id ? "selected" : ""}>${a.name}</option>`).join("");
    const curHidePos = Number(an.autoHideSec || 0);
    body.innerHTML = `
      ${lockBannerHtml(it)}
      <div class="field"><label>Ubicación en pantalla (1 clic SMPTE)</label>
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
      ${transSlider("Tamaño general (Escala)", tr.scale ?? 100, 40, 180, "%", "scale", 1, disAttr)}
      ${transSlider("Ancho tarjeta", tr.maxWidth ?? 820, 240, 1920, "px", "maxWidth", 20, disAttr)}
      ${transSlider("Opacidad", tr.opacity ?? 100, 15, 100, "%", "opacity", 1, disAttr)}
      <div class="field"><label>Animación de entrada</label><select ${disAttr} onchange="window.__uAnim('in',this.value)">${animOpts(an.in)}</select></div>
      <div class="field"><label>Auto-ocultar automático</label>
        <div class="quick-pills">
          ${[0, 8, 15, 60].map(sec => `<button class="btn btn-sm ${curHidePos === sec ? "active" : ""}" ${disAttr} onclick="window.__uAnim('autoHideSec',${sec});renderInspector();">${sec === 0 ? "Fijo" : sec + "s"}</button>`).join("")}
        </div>
      </div>

      <details class="adv-details" ${advPosOpen ? "open" : ""} ontoggle="window.__setAdvOpen('pos', this.open)">
        <summary>⚙ Posición exacta, rotación, salida y CSS</summary>
        <div class="adv-body">
          <div class="row2">
            <div class="field"><label>Pos X (%)</label><input id="inpPosX" type="number" step="0.5" ${disAttr} value="${safeNum(tr.x, 5)}" oninput="window.__uTrans('x',Number(this.value))" /></div>
            <div class="field"><label>Pos Y (%)</label><input id="inpPosY" type="number" step="0.5" ${disAttr} value="${safeNum(tr.y, 75)}" oninput="window.__uTrans('y',Number(this.value))" /></div>
          </div>
          ${transSlider("Rotación", tr.rotation ?? 0, -25, 25, "°", "rotation", 1, disAttr)}
          <div class="field"><label>Animación SALIDA</label><select ${disAttr} onchange="window.__uAnim('out',this.value)">${animOpts(an.out)}</select></div>
          <div class="row2">
            <div class="field"><label>Duración (ms)</label><input type="number" min="150" max="2000" step="50" ${disAttr} value="${safeNum(an.durationMs, 520)}" oninput="window.__uAnim('durationMs',Number(this.value))" /></div>
            <div class="field"><label>Auto-ocultar exacto (s)</label><input type="number" min="0" max="600" ${disAttr} value="${safeNum(an.autoHideSec, 0)}" oninput="window.__uAnim('autoHideSec',Number(this.value))" /></div>
          </div>
          <div class="field"><label>CSS Personalizado (sanitizado)</label><textarea ${disAttr} placeholder="Ej: border-style: double;" oninput="window.__uStyle('customCss',this.value)">${esc(st.customCss || "")}</textarea></div>
        </div>
      </details>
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
        <input type="text" value="${esc(currentUrl || "")}" placeholder="Sube imagen local..." oninput="window.__uContent('${contentKey}',this.value)" onchange="window.__uContent('${contentKey}',this.value,true)" />
        <button class="btn btn-sm btn-blue" onclick="window.triggerUpload('content:${contentKey}')">Subir</button>
        ${currentUrl ? `<button class="btn btn-sm" onclick="window.__uContent('${contentKey}','',true)">✕</button>` : ""}
      </div>${quick}</div>`;
  }

  // MUTATORS + DIRECTORIO DE PREDICADORES (PERSISTENCIA REAL EN OBS Y TABLETS)
  window.__uPreacherTitle = function (v) {
    pushUndoSnapshot(false);
    const it = getEditableSelectedItem();
    if (!it) return;
    const prevTitle = String(it.content.title || "").trim();
    const curSub = getRundownSubtitle(it).trim();
    it.content.title = v;
    if (!curSub || curSub === "Pastor Principal" || curSub === prevTitle) {
      setRundownSubtitle(it, String(v || "").trim() || "Pastor Principal");
      const aliasInp = document.getElementById("inpRundownAlias");
      if (aliasInp) aliasInp.value = getRundownSubtitle(it);
    }
    afterMutateSelected(false, false);
  };

  window.__saveCurrentSpeakerPreset = async function () {
    const it = getDisplayItem(selectedLiveItem());
    if (!it || it.service !== "lower_third") return;
    const title = (it.content.title || "").trim();
    if (!title) {
      showToast("Escribe primero el nombre del predicador arriba", "warn");
      return;
    }
    pushUndoSnapshot(true);
    appState.speakerPresets = appState.speakerPresets || [];
    const existingIdx = appState.speakerPresets.findIndex(s => s.title.toLowerCase() === title.toLowerCase());
    const entry = {
      id: existingIdx >= 0 ? appState.speakerPresets[existingIdx].id : ("spk-" + Date.now().toString(36)),
      kicker: it.content.kicker || "",
      title,
      subtitle: it.content.subtitle || "",
      imageUrl: it.content.imageUrl || ""
    };
    if (existingIdx >= 0) appState.speakerPresets[existingIdx] = entry;
    else appState.speakerPresets.push(entry);
    // Sincronizar etiqueta en escaleta si aún tiene la genérica
    const curSub = getRundownSubtitle(it).trim();
    if (!curSub || curSub === "Pastor Principal") {
      setRundownSubtitle(it, title);
    }
    const ok = await window.manualSaveNow({ keepDrafts: isSelectedUsingDraft() });
    renderInspector();
    if (ok) {
      showToast(existingIdx >= 0
        ? `✓ Predicador "${title}" actualizado y guardado (PC y tablet)`
        : `✓ Predicador "${title}" guardado en Directorio (PC y tablet)`);
    }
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
    setRundownSubtitle(it, sp.title);
    afterMutateSelected(true, true);
    showToast(`🎤 Cargado: ${sp.title}${isSelectedUsingDraft() ? " — pulsa Aplicar en OBS" : ""}`, "info");
  };

  window.__delSpeakerPreset = async function (idx) {
    if (!appState || !Array.isArray(appState.speakerPresets)) return;
    const removed = appState.speakerPresets[idx];
    pushUndoSnapshot(true);
    appState.speakerPresets.splice(idx, 1);
    renderInspector();
    if (await persistState(true, { fromManualSave: true })) {
      showToast(`Predicador "${removed ? removed.title : ""}" eliminado del directorio`, "info");
    }
  };

  function hexLuminance(hex) {
    const clean = String(hex || "#000000").replace("#", "").trim();
    if (clean.length !== 6) return 0;
    const ch = [0, 2, 4].map(i => {
      const v = parseInt(clean.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }

  function hexContrastRatio(hexA, hexB) {
    const l1 = hexLuminance(hexA);
    const l2 = hexLuminance(hexB);
    const hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }

  function buildGivingQrPreviewAndDiag(c) {
    const qrSize = Math.max(110, Math.min(420, Number(c.qrSize ?? 220)));
    const qrFg = safeHexColor(c.qrFgColor, "#0F172A");
    const qrBg = safeHexColor(c.qrBgColor, "#FFFFFF");
    const qrText = String(c.qrText || "").trim();
    const imgUrl = String(c.qrImageUrl || "").trim();
    const layout = c.qrLayout || "auto";

    let thumbHtml = `<div class="qr-studio-thumb-empty">PEGA URL<br>O SUBE QR</div>`;
    if (imgUrl) {
      const z = Math.max(50, Math.min(350, Number(c.qrImgZoom ?? 100))) / 100;
      const ox = Math.max(-60, Math.min(60, Number(c.qrImgOffsetX ?? 0)));
      const oy = Math.max(-60, Math.min(60, Number(c.qrImgOffsetY ?? 0)));
      const rot = [0, 90, 180, 270].includes(Number(c.qrImgRotate)) ? Number(c.qrImgRotate) : 0;
      const tf = (z !== 1 || ox !== 0 || oy !== 0 || rot !== 0)
        ? ` style="transform:translate(${ox.toFixed(1)}%,${oy.toFixed(1)}%) scale(${z.toFixed(3)}) rotate(${rot}deg);"`
        : "";
      thumbHtml = `<div class="qr-studio-thumb-clip"><img src="${esc(imgUrl)}" alt="QR"${tf}></div>`;
    } else if (qrText && window.JVERA_QR) {
      thumbHtml = window.JVERA_QR.generateSvg(qrText, { fg: qrFg, bg: qrBg, quiet: 4 });
    }

    const pills = [];
    if (layout === "hide") {
      pills.push(`<span class="qr-diag-pill warn">👁 QR oculto (solo texto / cuentas)</span>`);
    } else {
      if (qrSize >= 220) {
        pills.push(`<span class="qr-diag-pill ok">✓ Tamaño óptimo TV/Stream (${qrSize}px)</span>`);
      } else if (qrSize >= 160) {
        pills.push(`<span class="qr-diag-pill warn">⚠ Pequeño para TV (${qrSize}px · rec. ≥220px)</span>`);
      } else {
        pills.push(`<span class="qr-diag-pill bad">⚠ Difícil de escanear (${qrSize}px · sube a ≥220px)</span>`);
      }

      if (!imgUrl) {
        const fgL = hexLuminance(qrFg);
        const bgL = hexLuminance(qrBg);
        const ratio = hexContrastRatio(qrFg, qrBg);
        if (fgL >= bgL) {
          pills.push(`<span class="qr-diag-pill bad">⚠ QR invertido: usa oscuro sobre claro</span>`);
        } else if (ratio < 4.5) {
          pills.push(`<span class="qr-diag-pill bad">⚠ Bajo contraste (${ratio.toFixed(1)}:1)</span>`);
        } else {
          pills.push(`<span class="qr-diag-pill ok">✓ Contraste alto (${ratio.toFixed(1)}:1)</span>`);
        }
      }

      if (qrText.length > 75 && !imgUrl) {
        pills.push(`<span class="qr-diag-pill warn">⚠ URL larga (${qrText.length} cars) · usa enlace corto</span>`);
      } else if (!qrText && !imgUrl) {
        pills.push(`<span class="qr-diag-pill warn">💡 Pega tu URL o sube tu imagen QR</span>`);
      }
    }

    if (!String(c.handle || "").trim() && !String(c.details || "").trim()) {
      pills.push(`<span class="qr-diag-pill warn">📱 Agrega web o Bizum para móvil</span>`);
    }

    return { thumbHtml, diagHtml: pills.join("") };
  }

  function refreshGivingQrInspectorPreview() {
    const it = getDisplayItem(selectedLiveItem());
    if (!it || it.service !== "giving") return;
    const thumb = document.getElementById("qrStudioThumbPreview");
    const diag = document.getElementById("qrStudioDiagList");
    if (!thumb || !diag) return;
    const d = buildGivingQrPreviewAndDiag(it.content || {});
    thumb.style.background = safeHexColor(it.content && it.content.qrBgColor, "#FFFFFF");
    thumb.innerHTML = d.thumbHtml;
    diag.innerHTML = d.diagHtml;
  }

  window.__uQrField = function (k, v) {
    pushUndoSnapshot(false);
    const it = getEditableSelectedItem();
    if (!it) return;
    it.content[k] = v;
    afterMutateSelected(false, false);
    refreshGivingQrInspectorPreview();
  };

  function autoFitGivingSlotForQr(it) {
    if (!it || it.service !== "giving" || it.locked || !it.transform) return;
    const c = it.content || {};
    const sz = Math.max(110, Math.min(420, Number(c.qrSize ?? 220)));
    const layout = c.qrLayout || "auto";
    if (layout === "qr-only") {
      it.transform.maxWidth = Math.max(Number(it.transform.maxWidth || 0), sz + 140);
      it.transform.y = Math.min(Number(it.transform.y || 55), Math.max(14, Math.round(52 - (sz - 220) * 0.08)));
      it.transform.x = RND.computeCenteredX(it);
    } else if (layout !== "hide") {
      if (sz >= 260) {
        it.transform.maxWidth = Math.max(Number(it.transform.maxWidth || 670), Math.min(1120, sz + 450));
      }
      // Evitar que al agrandar el QR la tarjeta sobresalga por abajo o por la derecha en 1920x1080
      const estH = sz + (c.qrCaption ? 120 : 80);
      const maxSafeY = Math.max(8, Number((93 - (estH / 1080) * 100).toFixed(1)));
      if (Number(it.transform.y || 0) > maxSafeY) {
        it.transform.y = maxSafeY;
      }
      const sc = Math.max(0.2, Number(it.transform.scale ?? 100) / 100);
      const wPct = ((Number(it.transform.maxWidth || 740) * sc) / 1920) * 100;
      const maxSafeX = Math.max(5, Number((95 - wPct).toFixed(1)));
      if (Number(it.transform.x || 0) > maxSafeX) {
        it.transform.x = maxSafeX;
      }
    }
  }

  window.__uQrSize = function (sz) {
    pushUndoSnapshot(false);
    const it = getEditableSelectedItem();
    if (!it) return;
    const clamped = Math.max(110, Math.min(420, Number(sz || 220)));
    it.content.qrSize = clamped;
    autoFitGivingSlotForQr(it);
    const lbl = document.getElementById("qrSizeValLbl");
    if (lbl) lbl.textContent = clamped + "px";
    afterMutateSelected(false, false);
    refreshGivingQrInspectorPreview();
  };

  window.__uQrPreset = function (sz) {
    pushUndoSnapshot(true);
    const it = getEditableSelectedItem();
    if (!it) return;
    it.content.qrSize = Math.max(110, Math.min(420, Number(sz || 220)));
    if (it.content.qrLayout === "hide") it.content.qrLayout = "auto";
    autoFitGivingSlotForQr(it);
    afterMutateSelected(true, true);
  };

  window.__uQrLayout = function (layout) {
    pushUndoSnapshot(true);
    const it = getEditableSelectedItem();
    if (!it) return;
    it.content.qrLayout = layout;
    if (layout === "qr-only" && Number(it.content.qrSize || 220) < 300) {
      it.content.qrSize = 320;
    }
    autoFitGivingSlotForQr(it);
    afterMutateSelected(true, true);
  };

  window.__resetQrColors = function () {
    pushUndoSnapshot(true);
    const it = getEditableSelectedItem();
    if (!it) return;
    it.content.qrFgColor = "#0F172A";
    it.content.qrBgColor = "#FFFFFF";
    afterMutateSelected(true, true);
  };

  window.__rotateQrImg = function () {
    pushUndoSnapshot(true);
    const it = getEditableSelectedItem();
    if (!it || !it.content) return;
    it.content.qrImgRotate = ((Number(it.content.qrImgRotate || 0) + 90) % 360 + 360) % 360;
    afterMutateSelected(true, true);
  };

  window.__resetQrImgFrame = function () {
    pushUndoSnapshot(true);
    const it = getEditableSelectedItem();
    if (!it || !it.content) return;
    it.content.qrImgZoom = 100;
    it.content.qrImgOffsetX = 0;
    it.content.qrImgOffsetY = 0;
    it.content.qrImgRotate = 0;
    afterMutateSelected(true, true);
  };

  // ========================================================================
  // EDITOR INTERACTIVO DE RECORTE / ZOOM / ENCUADRE DE FOTO QR (100% OFFLINE)
  // ========================================================================
  let qrCropState = {
    img: null,
    zoom: 100,
    panX: 0,
    panY: 0,
    rotate: 0,
    dragging: false,
    startX: 0,
    startY: 0,
    origPanX: 0,
    origPanY: 0,
    bound: false
  };

  function bindQrCropCanvasEvents() {
    if (qrCropState.bound) return;
    const canvas = document.getElementById("qrCropCanvas");
    if (!canvas) return;
    qrCropState.bound = true;

    canvas.addEventListener("pointerdown", (ev) => {
      if (!qrCropState.img) return;
      ev.preventDefault();
      canvas.setPointerCapture(ev.pointerId);
      qrCropState.dragging = true;
      qrCropState.startX = ev.clientX;
      qrCropState.startY = ev.clientY;
      qrCropState.origPanX = qrCropState.panX;
      qrCropState.origPanY = qrCropState.panY;
    });

    canvas.addEventListener("pointermove", (ev) => {
      if (!qrCropState.dragging || !qrCropState.img) return;
      const rect = canvas.getBoundingClientRect();
      const ratio = rect.width > 0 ? (canvas.width / rect.width) : 1;
      qrCropState.panX = qrCropState.origPanX + (ev.clientX - qrCropState.startX) * ratio;
      qrCropState.panY = qrCropState.origPanY + (ev.clientY - qrCropState.startY) * ratio;
      window.qrCropRedraw();
    });

    const endDrag = () => { qrCropState.dragging = false; };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);

    canvas.addEventListener("wheel", (ev) => {
      if (!qrCropState.img) return;
      ev.preventDefault();
      const delta = ev.deltaY < 0 ? 10 : -10;
      window.qrCropStepZoom(delta);
    }, { passive: false });
  }

  function renderQrCropToContext(ctx, size, showGuides) {
    const img = qrCropState.img;
    const useMargin = Boolean(document.getElementById("qrCropWhiteMargin") && document.getElementById("qrCropWhiteMargin").checked);
    const pad = useMargin ? Math.round(size * 0.06) : 0;
    const inner = size - pad * 2;
    const scaleFactor = size / 360;

    ctx.save();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, size, size);

    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(pad, pad, inner, inner);
      ctx.clip();

      const rotRad = (qrCropState.rotate * Math.PI) / 180;
      const rotated = (Math.abs(qrCropState.rotate) % 180) === 90;
      const effW = rotated ? img.naturalHeight : img.naturalWidth;
      const effH = rotated ? img.naturalWidth : img.naturalHeight;
      const baseScale = Math.min(inner / effW, inner / effH);
      const totalScale = baseScale * (qrCropState.zoom / 100);

      ctx.translate(size / 2 + qrCropState.panX * scaleFactor, size / 2 + qrCropState.panY * scaleFactor);
      ctx.rotate(rotRad);
      ctx.scale(totalScale, totalScale);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      ctx.restore();
    }

    if (showGuides) {
      ctx.strokeStyle = "rgba(14, 165, 233, 0.72)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(pad + 1, pad + 1, inner - 2, inner - 2);
      ctx.setLineDash([]);
      // Guías de esquina para alinear el cuadrado del QR
      const cLen = 18;
      ctx.strokeStyle = "#0284C7";
      ctx.lineWidth = 3;
      const corners = [
        [pad + 2, pad + 2, 1, 1],
        [size - pad - 2, pad + 2, -1, 1],
        [pad + 2, size - pad - 2, 1, -1],
        [size - pad - 2, size - pad - 2, -1, -1]
      ];
      corners.forEach(([x, y, dx, dy]) => {
        ctx.beginPath();
        ctx.moveTo(x, y + dy * cLen);
        ctx.lineTo(x, y);
        ctx.lineTo(x + dx * cLen, y);
        ctx.stroke();
      });
    }
    ctx.restore();
  }

  window.qrCropRedraw = function () {
    const canvas = document.getElementById("qrCropCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderQrCropToContext(ctx, canvas.width, true);
    const lbl = document.getElementById("qrCropZoomVal");
    const rng = document.getElementById("qrCropZoomRange");
    if (lbl) lbl.textContent = Math.round(qrCropState.zoom) + "%";
    if (rng && Number(rng.value) !== Math.round(qrCropState.zoom)) rng.value = Math.round(qrCropState.zoom);
  };

  window.qrCropSetZoom = function (val) {
    qrCropState.zoom = Math.max(40, Math.min(400, Number(val || 100)));
    window.qrCropRedraw();
  };

  window.qrCropStepZoom = function (delta) {
    window.qrCropSetZoom(qrCropState.zoom + Number(delta || 0));
  };

  window.qrCropRotate = function (deg) {
    qrCropState.rotate = ((qrCropState.rotate + Number(deg || 0)) % 360 + 360) % 360;
    window.qrCropRedraw();
  };

  window.qrCropReset = function (mode) {
    qrCropState.panX = 0;
    qrCropState.panY = 0;
    if (mode === "fill" && qrCropState.img && qrCropState.img.naturalWidth > 0 && qrCropState.img.naturalHeight > 0) {
      const rot90 = (Math.abs(qrCropState.rotate) % 180) === 90;
      const w = rot90 ? qrCropState.img.naturalHeight : qrCropState.img.naturalWidth;
      const h = rot90 ? qrCropState.img.naturalWidth : qrCropState.img.naturalHeight;
      const ratio = Math.max(w / h, h / w);
      qrCropState.zoom = Math.max(100, Math.min(350, Math.round(ratio * 100)));
    } else {
      qrCropState.zoom = 100;
      if (mode === "fit") qrCropState.rotate = 0;
    }
    window.qrCropRedraw();
  };

  window.openQrCropModal = function () {
    const it = getDisplayItem(selectedLiveItem());
    const src = it && it.content ? String(it.content.qrImageUrl || "").trim() : "";
    if (!src) {
      showToast("Sube primero una imagen QR para recortarla", "warn");
      return;
    }
    bindQrCropCanvasEvents();
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      qrCropState.img = img;
      qrCropState.zoom = Math.max(40, Math.min(400, Number(it.content.qrImgZoom ?? 100)));
      qrCropState.panX = (Number(it.content.qrImgOffsetX ?? 0) / 100) * 320;
      qrCropState.panY = (Number(it.content.qrImgOffsetY ?? 0) / 100) * 320;
      qrCropState.rotate = [0, 90, 180, 270].includes(Number(it.content.qrImgRotate)) ? Number(it.content.qrImgRotate) : 0;
      openModal("qrCropModal");
      window.qrCropRedraw();
    };
    img.onerror = () => {
      showToast("No se pudo cargar la imagen QR para recortar", "warn");
    };
    img.src = src;
  };

  window.applyQrCrop = async function () {
    if (!qrCropState.img) return;
    const it = getEditableSelectedItem();
    if (!it || it.service !== "giving") return;
    const btn = document.getElementById("btnApplyQrCrop");
    if (btn) btn.disabled = true;
    try {
      const outCanvas = document.createElement("canvas");
      outCanvas.width = 640;
      outCanvas.height = 640;
      const ctx = outCanvas.getContext("2d");
      renderQrCropToContext(ctx, 640, false);
      const dataUrl = outCanvas.toDataURL("image/png");
      const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
      const fileName = `qr-recortado-${Date.now().toString(36)}.png`;
      let finalUrl = dataUrl;
      if (serverOnline) {
        try {
          const resp = await apiFetch("/api/assets", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: fileName, kind: "image", dataBase64: base64 })
          });
          if (resp.ok) {
            const j = await resp.json();
            if (j && j.url) finalUrl = j.url;
            if (j && j.assets) appState.assets = j.assets;
          }
        } catch (_) {
          // fallback offline dataUrl if local upload unavailable
        }
      }
      pushUndoSnapshot(true);
      it.content.qrImageUrl = finalUrl;
      it.content.qrImgZoom = 100;
      it.content.qrImgOffsetX = 0;
      it.content.qrImgOffsetY = 0;
      it.content.qrImgRotate = 0;
      closeModal("qrCropModal");
      afterMutateSelected(true, true);
      showToast("✓ Foto QR recortada y encuadrada");
    } catch (_) {
      showToast("No se pudo exportar el recorte (verifica permisos de imagen).", "warn");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  function renderVisualFontCardsHtml(curFont, sampleTxt, disAttr) {
    const q = (fontFilterQuery || "").trim().toLowerCase();
    const bundled = (CAT.BUNDLED_FONTS || []).map(b => ({ label: b.label.replace(/^★\s*/, ""), value: b.family, group: "bundled" }));
    const bundledSet = new Set(bundled.map(b => b.value.toLowerCase()));
    const custom = ((appState && appState.assets) || [])
      .filter(a => a.kind === "font")
      .map(a => ({ label: `${a.family} (Importada)`, value: a.family, group: "custom" }));
    const sys = systemFonts
      .filter(f => !bundledSet.has(f.toLowerCase()))
      .map(f => ({ label: f, value: f, group: "system" }));

    const filterFn = (item) => !q || item.value.toLowerCase().includes(q) || item.label.toLowerCase().includes(q);
    const groups = [
      { title: "★ Broadcast Incluidas (100% Offline)", list: bundled.filter(filterFn) },
      { title: "⬆ Fuentes Importadas", list: custom.filter(filterFn) },
      { title: "💻 Fuentes del Sistema", list: sys.filter(filterFn) }
    ].filter(g => g.list.length > 0);

    if (!groups.length) {
      return `<div style="padding:12px;text-align:center;color:#94a3b8;font-size:11px;">No se encontraron fuentes con "${esc(fontFilterQuery)}".</div>`;
    }

    return groups.map(g => `
      <div class="font-pick-group">${g.title}</div>
      ${g.list.map(f => {
        const isAct = String(curFont || "").toLowerCase() === f.value.toLowerCase();
        const safeFam = RND.sanitizeFontName ? RND.sanitizeFontName(f.value) : f.value.replace(/[^a-zA-Z0-9 _-]/g, "");
        return `<button type="button" class="font-pick-card ${isAct ? "active" : ""}" ${disAttr} onclick="window.__pickFontFamily('${escJsAttr(f.value)}')">
          <div class="font-pick-meta">
            <span>${esc(f.label)}</span>
            <span>${isAct ? "✓ Activa" : ""}</span>
          </div>
          <div class="font-pick-sample" style="font-family:'${esc(safeFam)}', sans-serif;">${esc(sampleTxt)}</div>
        </button>`;
      }).join("")}
    `).join("");
  }

  window.__filterFontList = function (q) {
    fontFilterQuery = String(q || "");
    const el = document.getElementById("visualFontList");
    const it = getDisplayItem(selectedLiveItem());
    if (!el || !it) return;
    const c = it.content || {};
    const sampleTxt = (it.service === "countdown")
      ? "05:00 • Comenzamos"
      : (it.service === "scripture"
          ? "El Señor es mi pastor · 23:1"
          : ((c.title || c.label || c.heading) ? String(c.title || c.label || c.heading).slice(0, 30) : "Abc 123 · Dios es amor"));
    el.innerHTML = renderVisualFontCardsHtml((it.style && it.style.fontFamily) || "Inter", sampleTxt, it.locked ? "disabled" : "");
  };

  window.__pickFontFamily = function (family) {
    const it = getEditableSelectedItem();
    if (!it || it.locked) return;
    pushUndoSnapshot(true);
    it.style.fontFamily = family;
    afterMutateSelected(true, true, { designChanged: true });
  };

  window.updateBrandFontPreview = function (family) {
    const el = document.getElementById("bkFontPreview");
    if (!el) return;
    const safeFam = String(family || "Inter").replace(/[^a-zA-Z0-9 _-]/g, "");
    el.style.fontFamily = `'${safeFam}', sans-serif`;
  };

  window.__uName = function (v) { pushUndoSnapshot(false); const it = getEditableSelectedItem(); if (!it) return; setRundownSubtitle(it, v); afterMutateSelected(false, false); };
  window.__uContent = function (k, v, re) { pushUndoSnapshot(false); const it = getEditableSelectedItem(); if (!it) return; it.content[k] = v; afterMutateSelected(false, re); };
  window.__uCdDuration = function (m, s) {
    pushUndoSnapshot(true); const it = getEditableSelectedItem(); if (!it) return;
    const total = Math.max(5, Number(m || 0) * 60 + Number(s || 0));
    it.content.durationSec = total; if (!it.content.running) it.content.pausedRemainingSec = total;
    afterMutateSelected(true, true);
  };
  window.__uStyle = function (k, v, re) { const it = getEditableSelectedItem(); if (!it || it.locked) return; pushUndoSnapshot(false); it.style[k] = v; afterMutateSelected(false, re, { designChanged: true }); };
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
    afterMutateSelected(false, false, { designChanged: true });
  };
  window.__anchor = function (x, y) { const it = getEditableSelectedItem(); if (!it || it.locked) return; pushUndoSnapshot(true); it.transform.x = x; it.transform.y = y; afterMutateSelected(true, true, { designChanged: true }); };
  window.__anchorCenter = function (y) { const it = getEditableSelectedItem(); if (!it || it.locked) return; pushUndoSnapshot(true); it.transform.x = RND.computeCenteredX(it); it.transform.y = y; afterMutateSelected(true, true, { designChanged: true }); };
  window.__anchorRight = function (y) {
    const it = getEditableSelectedItem(); if (!it || it.locked) return; pushUndoSnapshot(true);
    const mw = Number(it.transform.maxWidth || 660) * (Number(it.transform.scale || 100) / 100);
    const wPct = (mw / 1920) * 100;
    it.transform.x = Number(Math.max(5, 95 - wPct).toFixed(2));
    it.transform.y = y;
    afterMutateSelected(true, true, { designChanged: true });
  };
  window.__uAnim = function (k, v) { const it = getEditableSelectedItem(); if (!it || it.locked) return; pushUndoSnapshot(false); it.animation[k] = v; afterMutateSelected(false, false, { designChanged: true }); if (k === "in") window.testSelectedAnim(); };
  window.__applyBrandToSelected = function () {
    const it = getEditableSelectedItem(); if (!it || it.locked || !appState.brand) return;
    pushUndoSnapshot(true);
    const b = appState.brand;
    it.style.primary = b.primary; it.style.accent = b.accent; it.style.bg = b.bg;
    it.style.text = b.text; it.style.textMuted = b.textMuted || autoMutedForBg(b.bg);
    it.style.borderColor = b.primary; it.style.fontFamily = b.font;
    afterMutateSelected(true, true, { designChanged: true });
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
        const it = getEditableSelectedItem();
        if (it) {
          pushUndoSnapshot(true);
          it.content[k] = finalUrl;
          if (k === "qrImageUrl") {
            it.content.qrImgZoom = 100;
            it.content.qrImgOffsetX = 0;
            it.content.qrImgOffsetY = 0;
            it.content.qrImgRotate = 0;
          }
          afterMutateSelected(true, true);
          if (k === "qrImageUrl" && it.service === "giving") {
            setTimeout(() => window.openQrCropModal(), 120);
          }
        }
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
      window.updateBrandFontPreview(b.font || "Inter");
    }
    if (id === "bibleManagerModal") renderBibleManagerModal();
    if (id === "connectModal") {
      if (serverOnline) {
        apiFetch("/api/info").then(r => r.ok ? r.json() : null).then(j => {
          if (j) { serverInfo = j; updateConnectModal(); }
        }).catch(() => {});
      }
      updateConnectModal();
    }
    if (id === "aboutModal") renderAboutUpdateModal();
    document.getElementById(id).classList.add("open");
  };
  window.closeModal = function (id) { document.getElementById(id).classList.remove("open"); };

  window.saveBrand = async function (applyAll) {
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
    if (!await persistState(true, { fromManualSave: true })) return;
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
    reader.onload = async () => {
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
        if (!await persistState(true, { fromManualSave: true })) return;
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
    reader.onload = async () => {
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
          if (!await persistState(true, { fromManualSave: true })) return;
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

  let selectedWifiIp = "";

  window.onWifiIpChanged = function (ip) {
    selectedWifiIp = String(ip || "").trim();
    updateConnectModal();
  };

  window.openStageInBrowser = function () {
    const port = (serverInfo && serverInfo.port) || 4480;
    const isLocalHost = !serverInfo ? isLoopbackHost() : (serverInfo.isLocalHost !== false);
    const url = (!isLocalHost && location.protocol.startsWith("http"))
      ? `${location.origin}/stage`
      : ((serverInfo && serverInfo.stageUrl) || `http://127.0.0.1:${port}/stage`);
    window.open(url, "_blank", "noopener");
  };

  window.toggleFullscreenMode = function () {
    try {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (document.documentElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch (_) {}
  };

  document.addEventListener("fullscreenchange", () => {
    const fsBtn = document.getElementById("btnFullscreenTop");
    if (!fsBtn) return;
    const isFs = Boolean(document.fullscreenElement);
    fsBtn.textContent = isFs ? "✕⛶" : "⛶";
    fsBtn.title = isFs ? "Salir de pantalla completa" : "Pantalla completa";
  });

  function updateConnectModal() {
    const stageEl = document.getElementById("infoStageUrl");
    const lanEl = document.getElementById("infoLanUrl");
    const pinEl = document.getElementById("infoPinBadge");
    const qrEl = document.getElementById("wifiQrBox");
    const activeGrid = document.getElementById("wifiActiveGrid");
    const inactiveHint = document.getElementById("wifiInactiveHint");
    const toggleBtn = document.getElementById("btnToggleLan");
    const pinControls = document.getElementById("wifiPinControls");
    const remoteLogoutBox = document.getElementById("wifiRemoteSelfLogout");
    const statusPill = document.getElementById("wifiStatusPill");
    const clientsEl = document.getElementById("infoClientsCount");
    const topBtn = document.getElementById("btnWifiTop");
    const topLogoutBtn = document.getElementById("btnRemoteLogoutTop");
    const topFsBtn = document.getElementById("btnFullscreenTop");
    const ipWrap = document.getElementById("wifiIpSelectWrap");
    const ipSelect = document.getElementById("wifiIpSelect");

    const port = (serverInfo && serverInfo.port) || 4480;
    const baseLocal = `http://127.0.0.1:${port}`;
    const lanOn = Boolean(serverInfo && serverInfo.allowLan);
    const isLocalHost = !serverInfo ? isLoopbackHost() : (serverInfo.isLocalHost !== false);
    const lanIps = Array.isArray(serverInfo && serverInfo.lanIps) ? serverInfo.lanIps.filter(Boolean) : [];

    if (ipSelect && ipWrap) {
      if (isLocalHost && lanOn && lanIps.length > 1) {
        if (!selectedWifiIp || !lanIps.includes(selectedWifiIp)) {
          selectedWifiIp = (serverInfo && serverInfo.lanIp && lanIps.includes(serverInfo.lanIp))
            ? serverInfo.lanIp
            : lanIps[0];
        }
        ipSelect.innerHTML = lanIps.map((ip, idx) =>
          `<option value="${esc(ip)}"${ip === selectedWifiIp ? " selected" : ""}>${esc(ip)}${idx === 0 ? " (Recomendada)" : ""}</option>`
        ).join("");
        ipWrap.style.display = "flex";
      } else {
        ipWrap.style.display = "none";
        selectedWifiIp = lanIps[0] || (serverInfo && serverInfo.lanIp) || "";
      }
    }

    let cleanLanUrl = (serverInfo && serverInfo.studioLanUrl) || `${baseLocal}/studio`;
    if (!isLocalHost && location.protocol.startsWith("http")) {
      cleanLanUrl = `${location.origin}/studio`;
    } else if (selectedWifiIp) {
      cleanLanUrl = `http://${selectedWifiIp}:${port}/studio`;
    }

    if (stageEl) stageEl.textContent = (serverInfo && serverInfo.stageUrl) || `${baseLocal}/stage`;

    document.body.classList.toggle("is-remote-session", !isLocalHost);
    if (topLogoutBtn) {
      topLogoutBtn.style.display = (serverOnline && !isLocalHost) ? "" : "none";
    }
    if (topFsBtn) {
      topFsBtn.style.display = (document.fullscreenEnabled && (!isLocalHost || window.innerWidth <= 1024)) ? "" : "none";
    }

    if (topBtn) {
      topBtn.classList.toggle("is-on", lanOn);
      topBtn.textContent = !isLocalHost
        ? "📱 QR"
        : (lanOn ? "📱 Wi-Fi ●" : "📱 Control Wi-Fi");
      topBtn.title = !isLocalHost
        ? "Mostrar QR y dirección para conectar otra tablet o móvil"
        : "Control desde tablet, móvil u otro PC por Wi-Fi y conexión con OBS";
    }

    if (statusPill) {
      statusPill.className = "wifi-status-pill " + (lanOn ? "is-on" : "is-off");
      statusPill.textContent = lanOn ? `● ACTIVO (:${port})` : "○ APAGADO · SOLO ESTE PC";
    }

    if (toggleBtn) {
      if (!isLocalHost) {
        toggleBtn.style.display = "none";
      } else {
        toggleBtn.style.display = "";
        toggleBtn.disabled = !serverOnline;
        toggleBtn.textContent = lanOn ? "⏹ Desactivar Servidor Wi-Fi" : "▶ Activar Servidor Wi-Fi";
        toggleBtn.className = lanOn ? "btn btn-red" : "btn btn-green";
        toggleBtn.title = !serverOnline
          ? "Requiere el servidor local de JVERA Overlays activo"
          : (lanOn ? "Desactiva el acceso Wi-Fi, cierra sesiones remotas y reinicia en modo solo local" : "Activa el servidor Wi-Fi con PIN y QR");
      }
    }

    if (pinControls) pinControls.style.display = (serverOnline && isLocalHost && lanOn) ? "flex" : "none";
    if (remoteLogoutBox) remoteLogoutBox.style.display = (serverOnline && !isLocalHost) ? "block" : "none";
    const mobLogoutBtn = document.getElementById("mobToolsLogoutBtn");
    if (mobLogoutBtn) mobLogoutBtn.style.display = (serverOnline && !isLocalHost) ? "block" : "none";
    const obsBoxCard = document.getElementById("connectObsBoxCard");
    if (obsBoxCard) obsBoxCard.style.display = "";

    if (activeGrid) activeGrid.style.display = lanOn ? "flex" : "none";
    if (inactiveHint) {
      inactiveHint.style.display = lanOn ? "none" : "block";
      if (!serverOnline) {
        inactiveHint.innerHTML = "El servidor HTTP de OBS no está conectado en esta pestaña. Abre <strong>JVERA Overlays</strong> desde OBS Studio para encender el servidor Wi-Fi.";
      } else {
        inactiveHint.innerHTML = "El servidor Wi-Fi está <strong>apagado</strong> (modo seguro solo este PC <code>127.0.0.1</code>). Pulsa <strong>▶ Activar Servidor Wi-Fi</strong> para habilitar el acceso remoto con PIN.";
      }
    }

    if (lanOn) {
      if (lanEl) lanEl.textContent = cleanLanUrl;
      if (pinEl) pinEl.textContent = (serverInfo && serverInfo.pin) ? `PIN: ${serverInfo.pin}` : "PIN: (ver en OBS)";
      if (clientsEl) {
        const rem = Number((serverInfo && serverInfo.remoteClients) ?? 0);
        const tot = Number((serverInfo && serverInfo.clients) ?? 0);
        clientsEl.textContent = rem > 0
          ? `${rem} remoto${rem === 1 ? "" : "s"} (${tot} total)`
          : `${tot} ${tot === 1 ? "conexión activa" : "conexiones activas"}`;
      }
      if (qrEl && window.JVERA_QR) {
        qrEl.innerHTML = window.JVERA_QR.generateSvg(cleanLanUrl, { fg: "#0F172A", bg: "#FFFFFF", quiet: 4 });
      }
    }

    if (serverInfo && serverInfo.obsLayer) {
      updateObsAttachUi(serverInfo.obsLayer);
    }
  }

  function scheduleReconnectAfterServerRestart() {
    setTimeout(async () => {
      try {
        const r = await apiFetch("/api/info");
        if (r.ok) {
          serverInfo = await r.json();
          updateConnectModal();
        }
      } catch (_) {}
      if (serverOnline) connectSse();
    }, 450);
  }

  window.toggleLanRemote = async function () {
    if (!serverOnline) {
      showToast("Conecta primero el servidor de JVERA Overlays", "warn");
      return;
    }
    const nextEnabled = !(serverInfo && serverInfo.allowLan);
    const btn = document.getElementById("btnToggleLan");
    if (btn) btn.disabled = true;
    try {
      const r = await apiFetch("/api/lan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextEnabled })
      });
      if (!r.ok) {
        const e = await r.json().catch(() => ({}));
        throw new Error(e.error || `HTTP ${r.status}`);
      }
      serverInfo = await r.json();
      updateConnectModal();
      showToast(nextEnabled
        ? "✓ Servidor Wi-Fi activado y reiniciado (escanea el QR e ingresa el PIN)"
        : "⏹ Servidor Wi-Fi desactivado: sesiones remotas cerradas y servidor reiniciado en solo local", nextEnabled ? "" : "info");
      scheduleReconnectAfterServerRestart();
    } catch (err) {
      showToast("No se pudo cambiar el estado del servidor Wi-Fi: " + (err && err.message ? err.message : "Error"), "warn");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.renewLanPin = async function () {
    if (!serverOnline) return;
    const btn = document.getElementById("btnRenewPin");
    if (btn) btn.disabled = true;
    try {
      const r = await apiFetch("/api/lan/renew-pin", { method: "POST" });
      if (!r.ok) {
        const e = await r.json().catch(() => ({}));
        throw new Error(e.error || `HTTP ${r.status}`);
      }
      serverInfo = await r.json();
      const inp = document.getElementById("customLanPinInput");
      if (inp) inp.value = "";
      updateConnectModal();
      showToast("🔄 Nuevo PIN generado: todas las sesiones remotas se cerraron y el servidor se reinició", "info");
      scheduleReconnectAfterServerRestart();
    } catch (err) {
      showToast("No se pudo renovar el PIN: " + (err && err.message ? err.message : "Error"), "warn");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.applyCustomLanPin = async function () {
    if (!serverOnline) return;
    const inp = document.getElementById("customLanPinInput");
    const btn = document.getElementById("btnApplyCustomPin");
    const pin = (inp && inp.value || "").trim();
    if (!/^\d{4,8}$/.test(pin)) {
      showToast("El PIN debe tener entre 4 y 8 dígitos numéricos", "warn");
      if (inp) inp.focus();
      return;
    }
    if (btn) btn.disabled = true;
    try {
      const r = await apiFetch("/api/lan/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin })
      });
      if (!r.ok) {
        const e = await r.json().catch(() => ({}));
        throw new Error(e.error || `HTTP ${r.status}`);
      }
      serverInfo = await r.json();
      if (inp) inp.value = "";
      updateConnectModal();
      showToast("✓ PIN actualizado: sesiones remotas cerradas al instante y servidor reiniciado", "info");
      scheduleReconnectAfterServerRestart();
    } catch (err) {
      showToast("No se pudo cambiar el PIN: " + (err && err.message ? err.message : "Error"), "warn");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.logoutAllRemoteSessions = async function () {
    if (!serverOnline) return;
    const btn = document.getElementById("btnLogoutAllLan");
    if (btn) btn.disabled = true;
    try {
      const r = await apiFetch("/api/lan/logout-all", { method: "POST" });
      if (!r.ok) {
        const e = await r.json().catch(() => ({}));
        throw new Error(e.error || `HTTP ${r.status}`);
      }
      serverInfo = await r.json();
      updateConnectModal();
      showToast("🔒 Sesiones remotas cerradas y servidor reiniciado", "info");
      scheduleReconnectAfterServerRestart();
    } catch (err) {
      showToast("No se pudieron cerrar sesiones: " + (err && err.message ? err.message : "Error"), "warn");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.restartLanServer = async function () {
    if (!serverOnline) return;
    const btn = document.getElementById("btnRestartLan");
    if (btn) btn.disabled = true;
    try {
      const r = await apiFetch("/api/lan/restart", { method: "POST" });
      if (!r.ok) {
        const e = await r.json().catch(() => ({}));
        throw new Error(e.error || `HTTP ${r.status}`);
      }
      serverInfo = await r.json();
      updateConnectModal();
      showToast("↻ Servidor reiniciado limpiamente (sesiones remotas cerradas)", "info");
      scheduleReconnectAfterServerRestart();
    } catch (err) {
      showToast("No se pudo reiniciar el servidor: " + (err && err.message ? err.message : "Error"), "warn");
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.logoutRemoteSession = async function () {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch (_) {}
    forceRemoteLogout("Has cerrado sesión en este dispositivo. Ingresa el PIN para volver a entrar.");
  };

  let obsAttachBannerDismissed = false;
  window.dismissObsAttachBanner = function () {
    obsAttachBannerDismissed = true;
    const banner = document.getElementById("obsAttachBanner");
    if (banner) banner.style.display = "none";
  };

  function updateObsAttachUi(layer) {
    if (!layer || !serverOnline) return;
    const banner = document.getElementById("obsAttachBanner");
    const bTxt = document.getElementById("obsAttachBannerText");
    const curBtn = document.getElementById("obsAttachCurBtn");
    const modalSt = document.getElementById("infoObsLayerStatus");
    const connPill = document.getElementById("connPill");
    const p = layer.presence || "missing";
    const sc = layer.currentScene || "actual";
    const tot = Math.max(1, Number(layer.totalScenes || 1));
    const cnt = Number(layer.scenesWithLayer || 0);

    if (p === "active") {
      if (banner) banner.style.display = "none";
      if (connPill) connPill.title = `Capa activa en "${sc}" (${cnt}/${tot} escenas) — clic para opciones OBS y Wi-Fi`;
      if (modalSt) {
        modalSt.style.color = "#86efac";
        modalSt.textContent = `✓ Conectado y visible en "${sc}" (${cnt}/${tot} escenas).`;
      }
    } else if (p === "hidden") {
      if (banner) banner.style.display = obsAttachBannerDismissed ? "none" : "flex";
      if (bTxt) bTxt.textContent = `👁 La capa está oculta (ojito apagado) en "${sc}".`;
      if (curBtn) curBtn.textContent = "👁 Activar y Subir";
      if (modalSt) {
        modalSt.style.color = "#fde68a";
        modalSt.textContent = `👁 Capa oculta (ojito apagado) en "${sc}". Pulsa Activar para mostrarla.`;
      }
    } else if (p === "other_scene") {
      // No mostrar banner alarmante: muchas escenas (Intro, Video, Pantalla negra) no llevan overlays a propósito
      if (banner) banner.style.display = "none";
      if (connPill) connPill.title = `Conectada en ${cnt}/${tot} escenas (no añadida en "${sc}") — clic si deseas añadirla aquí`;
      if (modalSt) {
        modalSt.style.color = "#93c5fd";
        modalSt.textContent = `ℹ️ Conectada en ${cnt}/${tot} escenas de OBS (no añadida en "${sc}").`;
      }
    } else {
      if (banner) banner.style.display = obsAttachBannerDismissed ? "none" : "flex";
      if (bTxt) bTxt.textContent = `💡 Conecta la capa de Overlays en OBS ("${sc}") o copia la URL del navegador.`;
      if (curBtn) curBtn.textContent = "➕ Escena Actual";
      if (modalSt) {
        modalSt.style.color = "#93c5fd";
        modalSt.textContent = `ℹ️ Aún no añadida en OBS. Pulsa '➕ Añadir a Escena Actual' o copia la URL del navegador.`;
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
      if (ev.defaultPrevented || ev.isComposing || document.querySelector("#pinLockOverlay.open")) return;
      const modal = document.querySelector("#dialogModal.open") || document.querySelector(".modal-bg.open");
      if (modal && ev.key !== "Escape") return;
      const editing = ev.target?.isContentEditable || ev.target?.matches?.("input, textarea, select");
      if (editing && (ev.ctrlKey || ev.metaKey) && ["z", "y"].includes(ev.key.toLowerCase())) return;
      if (ev.repeat && !ev.key.startsWith("Arrow")) return;
      // 1. F7 o Ctrl+B -> Abre Biblia y enfoca buscador al instante
      if (ev.key === "F7" || ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "b")) {
        ev.preventDefault();
        switchBottomTab("bible");
        const inp = document.getElementById("bibleSearchInput");
        if (inp) { inp.focus(); inp.select(); }
        return;
      }

      // 2. Guardar (Ctrl+S) y Undo / Redo
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey) {
        const k = ev.key.toLowerCase();
        if (k === "s") { ev.preventDefault(); window.manualSaveNow(); return; }
        if (k === "z" && !ev.shiftKey) { ev.preventDefault(); window.undoAction(); return; }
        if (k === "y" || (k === "z" && ev.shiftKey)) { ev.preventDefault(); window.redoAction(); return; }
      }

      // 3. ESC seguro: cierra primero cualquier modal abierto (JAMÁS apaga el aire al cerrar un modal!)
      if (ev.key === "Escape") {
        if (modal) {
          ev.preventDefault();
          if (modal.id === "dialogModal") window.resolveDialogModal(null);
          else modal.classList.remove("open");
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

      if (editing || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.target?.matches?.("button, a") && (ev.key === "Enter" || ev.key === " ")) return;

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
