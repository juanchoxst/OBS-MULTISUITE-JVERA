// ============================================================================
// JVERA Letras & Proyección Studio v1.0.0 — Controlador de Consola Pro
// Incluye Monitor 16:9 en vivo (Proyector / Stream / Cantantes), gestión de
// medios locales (imágenes, videos loop y logo), avisos, cronómetro y atajos.
// ============================================================================
(function () {
  "use strict";

  const LY = window.JVERA_LYRICS;
  let pin = "";
  let lib = { songs: [] };
  let st = {
    live: false, blackout: false, clearText: false, showLogo: false,
    songId: "", slideIndex: 0, setlist: [],
    quickSlide: {}, alert: {}, stageMessage: {}, stageTimer: {},
    streamStyle: {}, stageStyle: {}, confidenceStyle: {}
  };
  let mediaItems = [];
  let serverInfo = null;
  let obsStatus = null;
  let monitorsList = [];
  let serverOffsetMs = 0;

  let leftTab = "setlist"; // setlist | all | backgrounds
  let monitorMode = "stage"; // stage | stream | confidence
  let inspTab = "stage"; // stage | stream | confidence | alert
  let compactSlides = false;
  let query = "";
  let editId = null;
  let editedSongSnapshot = "";
  let saveDebounceTimer = null;
  let inFlightSaves = 0;
  let pendingSyncState = null;
  let activeEventSource = null;
  let sseReconnectTimer = null;

  const monCanvas = document.getElementById("monCanvas");
  const monMotion = new window.JVERA_MOTION.MotionBackgroundRenderer(monCanvas);
  let monVideoSrc = "";

  function loadPin() {
    const qp = new URLSearchParams(location.search).get("pin");
    if (qp) {
      pin = qp.trim();
      try { sessionStorage.setItem("jvera_lyrics_pin", pin); } catch (_) {}
      try { history.replaceState({}, "", location.pathname); } catch (_) {}
      return;
    }
    try { pin = sessionStorage.getItem("jvera_lyrics_pin") || ""; } catch (_) {}
  }

  function api(url, opts) {
    const o = Object.assign({}, opts || {});
    o.headers = Object.assign({}, o.headers || {});
    if (pin) o.headers["X-Jvera-Pin"] = pin;
    return fetch(url, o);
  }
  function pinQ(url) {
    if (!pin) return url;
    return url + (url.includes("?") ? "&" : "?") + "pin=" + encodeURIComponent(pin);
  }
  function withPin(u) {
    const s = String(u || "").trim();
    if (!s || !pin || !s.startsWith("/")) return s;
    return pinQ(s);
  }
  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  // Escapa cadenas para atributos onclick="..." evitando ruptura por apóstrofes/backslashes y XSS
  function escJsAttr(s) {
    return esc(String(s ?? "")
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "\\'")
      .replace(/"/g, '\\"')
      .replace(/\n/g, "\\n")
      .replace(/\r/g, ""));
  }
  function toast(msg, isErr) {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.className = "toast" + (isErr ? " err" : "");
    t.style.display = "block";
    clearTimeout(t._t);
    t._t = setTimeout(() => { t.style.display = "none"; }, 2600);
  }
  function hexToRgba(hex, opacityPct) {
    const h = String(hex || "#0b1120").replace("#", "").trim();
    const full = h.length === 3 ? h.split("").map(c => c + c).join("") : h;
    const n = parseInt(full, 16);
    if (Number.isNaN(n)) return `rgba(11,17,32,${(opacityPct || 88) / 100})`;
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(100, opacityPct)) / 100})`;
  }
  function curSong() {
    return (lib.songs || []).find(s => s.id === st.songId) || (lib.songs || [])[0] || null;
  }

  function slideCount(song) {
    const count = song.slides?.length || 0;
    return count === 1 ? "1 estrofa" : count + " estrofas";
  }

  async function flushStateToServer() {
    if (!pendingSyncState || inFlightSaves) return;
    const snapshot = pendingSyncState;
    pendingSyncState = null;
    inFlightSaves++;
    try {
      const r = await api("/api/lyrics/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(snapshot)
      });
      if (!r.ok) throw new Error();
      const srv = await r.json();
      if (srv.serverNowMs) serverOffsetMs = Number(srv.serverNowMs) - Date.now();
      if (!pendingSyncState) {
        st = srv;
        render();
      }
    } catch (_) {
      toast("No se pudo sincronizar la proyección. Comprueba la conexión.", true);
      if (!pendingSyncState) {
        const current = await api("/api/lyrics/state")
          .then(r => r.ok ? r.json() : null).catch(() => null);
        if (!current) setConnectedUi(false);
        else if (!pendingSyncState) {
          st = current;
          render();
        }
      }
    } finally {
      inFlightSaves = Math.max(0, inFlightSaves - 1);
      if (pendingSyncState && !saveDebounceTimer) {
        flushStateToServer();
      }
    }
  }

  function patchState(p, debounced) {
    st = Object.assign({}, st, p);
    // Enviar solo el delta modificado (mergeando parches pendientes) para no pisar atajos OBS / otros operadores
    pendingSyncState = Object.assign({}, pendingSyncState || {}, p);
    render();
    if (debounced) {
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = setTimeout(() => {
        saveDebounceTimer = null;
        flushStateToServer();
      }, 110);
    } else {
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = null;
      flushStateToServer();
    }
  }

  let savingLibrary = false;
  let libraryReady = false;
  let libraryRequest = 0;
  async function saveLib(songs) {
    if (savingLibrary) return false;
    if (!libraryReady) {
      toast("Espera a que se cargue el cancionero antes de guardar.", true);
      return false;
    }
    savingLibrary = true;
    const next = { ...lib, songs };
    try {
      const response = await api("/api/lyrics/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next)
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        if (response.status === 409) await reloadLibraryFromServer();
        toast(result.error || "No se pudo guardar el cancionero.", true);
        return false;
      }
      if (result.libraryRevision != null) next.libraryRevision = result.libraryRevision;
      if (!(lib.libraryRevision > next.libraryRevision)) lib = next;
      return true;
    } catch (_) {
      toast("No se pudo guardar el cancionero. Vuelve a intentarlo.", true);
      return false;
    } finally {
      savingLibrary = false;
    }
  }

  async function refreshMedia() {
    const r = await api("/api/lyrics/media").catch(() => null);
    if (r && r.ok) {
      const data = await r.json();
      mediaItems = Array.isArray(data.items) ? data.items : [];
      renderMediaPickers();
    }
  }

  function populateFontSelects() {
    const html = LY.FONTS.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join("");
    const pgF = document.getElementById("pgFont");
    const stF = document.getElementById("stFont");
    if (!pgF.options.length) pgF.innerHTML = html;
    if (!stF.options.length) stF.innerHTML = html;
  }

  function sanitizeLocalMediaUrl(u) {
    const s = String(u || "").trim();
    if (!/^\/media\/[A-Za-z0-9._-]+$/.test(s)) return "";
    return withPin(s).replace(/["'()<>\r\n\\]/g, "");
  }

  function sanitizeHexColor(c, fallback) {
    const s = String(c || "").trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : (fallback || "#04070f");
  }

  function getActiveSlideBgStyle() {
    const pg = st.stageStyle || {};
    const mode = pg.bgMode || "motion";
    if (mode === "motion") {
      const m = LY.MOTION_THEMES.find(x => x.id === pg.motionTheme) || LY.MOTION_THEMES[0];
      return m.preview;
    }
    if (mode === "image" && pg.bgImageUrl) {
      const safe = sanitizeLocalMediaUrl(pg.bgImageUrl);
      if (safe) return `url('${safe}') center/cover no-repeat`;
    }
    if (mode === "solid") return sanitizeHexColor(pg.solidColor, "#04070f");
    const t = LY.STAGE_THEMES.find(x => x.id === pg.theme) || LY.STAGE_THEMES[0];
    return t.bg;
  }

  function render() {
    populateFontSelects();
    renderTopbar();
    renderSongsList();
    renderCenterSlides();
    renderActiveBanners();
    renderMonitor();
    renderInspector();
    renderMediaPickers();
  }

  function renderTopbar() {
    const pill = document.getElementById("statusPill");
    const airBtn = document.getElementById("airBtn");
    const qsActive = Boolean(st.quickSlide && st.quickSlide.active && String(st.quickSlide.text || "").trim());

    if (st.blackout) { pill.className = "pill blk"; pill.textContent = "⬛ NEGRO"; }
    else if (st.showLogo) { pill.className = "pill logo"; pill.textContent = "🏷 LOGO"; }
    else if (st.clearText) { pill.className = "pill clr"; pill.textContent = "🖼 SOLO FONDO"; }
    else if (qsActive) { pill.className = "pill quick"; pill.textContent = "⚡ TEXTO RÁPIDO"; }
    else if (st.live) { pill.className = "pill air"; pill.textContent = "● EN AIRE"; }
    else { pill.className = "pill"; pill.textContent = "● PREVIO"; }

    const onAir = st.live || qsActive;
    airBtn.className = onAir ? "btn btn-red btn-air-main" : "btn btn-green btn-air-main";
    airBtn.textContent = onAir ? "■ QUITAR DEL AIRE" : "▶ PONER EN AIRE";
    document.getElementById("clrBtn").classList.toggle("active", Boolean(st.clearText));
    document.getElementById("logoBtn").classList.toggle("active", Boolean(st.showLogo));
    document.getElementById("blkBtn").classList.toggle("active", Boolean(st.blackout));
    document.getElementById("quickBtn").classList.toggle("active", qsActive);
  }

  function renderSongsList() {
    const all = lib.songs || [];
    const setIds = st.setlist || [];
    document.getElementById("cntAll").textContent = String(all.length);
    document.getElementById("cntSet").textContent = String(setIds.length);

    let shown = leftTab === "setlist"
      ? setIds.map(id => all.find(s => s.id === id)).filter(Boolean)
      : all;
    if (query.trim()) shown = LY.searchSongs(shown, query);

    const active = curSong();
    const isAir = Boolean(st.live) && !st.blackout && !st.clearText && !st.showLogo;

    document.getElementById("songsList").innerHTML = shown.map((s, i) => {
      const inSet = setIds.includes(s.id);
      const position = setIds.indexOf(s.id);
      const isActive = active && active.id === s.id;
      return `<div class="song-row ${isActive ? "active" : ""} ${isActive && isAir ? "is-air" : ""}" onclick="window.__pick('${escJsAttr(s.id)}')">
        <div class="song-num">${i + 1}</div>
        <div style="flex:1;min-width:0;">
          <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
            ${esc(s.title)}${s.key ? `<span class="key-chip">${esc(s.key)}</span>` : ""}${s.bpm ? `<span class="bpm-chip">${esc(s.bpm)}</span>` : ""}
          </div>
          <div style="font-size:10px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
            ${esc(s.author || "Sin autor")} • ${slideCount(s)}
          </div>
        </div>
        <div style="display:flex;gap:3px;" onclick="event.stopPropagation()">
          ${leftTab === "setlist" ? `<button class="btn btn-xs" onclick="window.__mv(${position},-1)" title="Subir">↑</button><button class="btn btn-xs" onclick="window.__mv(${position},1)" title="Bajar">↓</button>` : ""}
          <button class="btn btn-xs ${inSet ? "btn-amber" : ""}" onclick="window.__set('${escJsAttr(s.id)}')" title="${inSet ? "Quitar del Setlist" : "Agregar al Setlist"}">${inSet ? "★" : "+Set"}</button>
          <button class="btn btn-xs" onclick="openEditor('${escJsAttr(s.id)}')" title="Editar">✎</button>
        </div>
      </div>`;
    }).join("") || `<div style="color:#64748b;text-align:center;padding:24px 12px;line-height:1.5;">
      ${leftTab === "setlist" ? "Tu Setlist está vacío.<br>Ve a <strong>Todas</strong> y pulsa <strong>+Set</strong> en las canciones del culto." : "No se encontraron canciones."}
    </div>`;
  }

  function renderCenterSlides() {
    const active = curSong();
    const hdr = document.getElementById("activeSongHdr");
    const sub = document.getElementById("activeSongSub");
    const jumpBar = document.getElementById("jumpBar");
    const grid = document.getElementById("slidesGrid");

    if (!active) {
      hdr.textContent = "Sin canción seleccionada";
      sub.textContent = "Crea o importa una canción desde la columna izquierda.";
      jumpBar.innerHTML = "";
      grid.innerHTML = "";
      return;
    }

    hdr.innerHTML = `${esc(active.title)} ${active.key ? `<span class="key-chip">Tono ${esc(active.key)}</span>` : ""} ${active.bpm ? `<span class="bpm-chip">${esc(active.bpm)} BPM</span>` : ""}`;
    sub.textContent = `${active.author || "Cancionero local"} • ${slideCount(active)}${active.notes ? " • 💡 " + active.notes : ""}`;

    const slides = active.slides || [];
    const curIdx = Math.max(0, Math.min(slides.length - 1, Number(st.slideIndex) || 0));
    const isAir = Boolean(st.live) && !st.blackout && !st.clearText && !st.showLogo;

    // Saltos rápidos por sección (Verso 1, Coro, Puente...)
    jumpBar.innerHTML = slides.map((sl, i) => {
      const low = LY.normalizeText(sl.tag);
      const tcls = low.includes("coro") ? "tag-c" : (low.includes("puente") ? "tag-b" : "tag-v");
      return `<button class="jump-chip ${tcls} ${i === curIdx ? "active" : ""}" onclick="window.__sl(${i},true)" title="Saltar y poner EN AIRE (tecla ${i < 9 ? i + 1 : ""})">${esc(sl.tag || ("#" + (i + 1)))}</button>`;
    }).join("");

    const cardBg = getActiveSlideBgStyle();
    const pg = st.stageStyle || {};
    grid.className = "scroll slides-grid" + (compactSlides ? " compact" : "");
    grid.innerHTML = slides.map((sl, i) => {
      const low = LY.normalizeText(sl.tag);
      const tcls = low.includes("coro") ? "tag-c" : (low.includes("puente") ? "tag-b" : "tag-v");
      const isCur = i === curIdx;
      const isNext = i === curIdx + 1;
      const badge = isCur && isAir
        ? `<span class="badge-air">● EN AIRE</span>`
        : (isNext ? `<span class="badge-next">SIGUIENTE</span>` : `<span class="badge-num">${i < 9 ? "[" + (i + 1) + "]" : "#" + (i + 1)}</span>`);
      return `<div class="slide-card ${isCur ? "is-sel" : ""} ${isCur && isAir ? "is-air" : ""} ${isNext ? "is-next" : ""}"
        onclick="window.__sl(${i},false)" ondblclick="window.__sl(${i},true)">
        <div class="slide-card-top">
          <span class="tag ${tcls}">${esc(sl.tag || ("Estrofa " + (i + 1)))}</span>
          ${badge}
        </div>
        <div class="slide-card-body" style="background:${cardBg};">
          <div class="slide-card-dim"></div>
          <div class="slide-txt" style="font-family:'${esc(pg.fontFamily || "Montserrat")}',sans-serif;text-transform:${pg.uppercase ? "uppercase" : "none"};">${esc(sl.lines)}</div>
        </div>
      </div>`;
    }).join("");
  }

  function alertVisible() {
    const al = st.alert;
    return Boolean(al?.active && String(al.text || "").trim() &&
      (!Number(al.expiresAtMs) || Date.now() + serverOffsetMs < Number(al.expiresAtMs)));
  }

  let alertShown = false;
  function renderActiveBanners() {
    const bar = document.getElementById("liveBannersBar");
    const chips = [];
    if (st.quickSlide && st.quickSlide.active && String(st.quickSlide.text || "").trim()) {
      chips.push(`<span class="active-banner-chip quick">⚡ Texto Rápido: "${esc(String(st.quickSlide.text).slice(0, 34))}" <button class="btn btn-xs btn-red" onclick="stopQuickSlide()">✕</button></span>`);
    }
    alertShown = alertVisible();
    if (alertShown) {
      chips.push(`<span class="active-banner-chip">📢 Aviso Proyector: "${esc(String(st.alert.text).slice(0, 34))}" <button class="btn btn-xs btn-red" onclick="clearAlert()">✕</button></span>`);
    }
    if (st.stageMessage && st.stageMessage.active && String(st.stageMessage.text || "").trim()) {
      chips.push(`<span class="active-banner-chip msg">📣 Cantantes: "${esc(String(st.stageMessage.text).slice(0, 34))}" <button class="btn btn-xs btn-red" onclick="clearStageMsg()">✕</button></span>`);
    }
    bar.innerHTML = chips.join("");
    bar.classList.toggle("show", chips.length > 0);
  }

  function renderMonitor() {
    const frame = document.getElementById("monitorFrame");
    const tally = document.getElementById("monTally");
    const qsObj = st.quickSlide || {};
    const usingQuick = Boolean(qsObj.active) && Boolean(String(qsObj.text || "").trim());
    const active = curSong();
    const slides = (active && active.slides) || [];
    const curIdx = Math.max(0, Math.min(slides.length - 1, Number(st.slideIndex) || 0));
    const curSlide = slides[curIdx] || null;
    const nxtSlide = slides[curIdx + 1] || null;

    const textToShow = usingQuick ? String(qsObj.text).trim() : (curSlide ? curSlide.lines : "");
    const kickerToShow = usingQuick ? String(qsObj.title || "").trim() : "";
    const isAir = !st.blackout && !st.clearText && !st.showLogo && (usingQuick || Boolean(st.live)) && Boolean(textToShow);

    frame.classList.toggle("is-air", isAir);
    if (st.blackout) { tally.className = "mon-tally blk"; tally.textContent = "⬛ NEGRO"; }
    else if (st.showLogo) { tally.className = "mon-tally logo"; tally.textContent = "🏷 LOGO"; }
    else if (isAir) { tally.className = "mon-tally air"; tally.textContent = "● EN AIRE"; }
    else { tally.className = "mon-tally"; tally.textContent = "PREVIO"; }

    const streamView = document.getElementById("monStreamView");
    const confView = document.getElementById("monConfView");
    streamView.classList.toggle("show", monitorMode === "stream");
    confView.classList.toggle("show", monitorMode === "confidence");

    const pg = st.stageStyle || {};
    const monBg = document.getElementById("monBg");
    const monVid = document.getElementById("monVideo");
    const monDim = document.getElementById("monDim");
    const monVig = document.getElementById("monVig");
    const monContent = document.getElementById("monContent");
    const monKicker = document.getElementById("monKicker");
    const monText = document.getElementById("monText");
    const monLogo = document.getElementById("monLogo");
    const monBlk = document.getElementById("monBlk");

    // 1. Vista PROYECTOR (/stage)
    if (monitorMode === "stage") {
      const mode = pg.bgMode || "motion";
      if (mode === "motion") {
        monCanvas.style.display = "block";
        monVid.style.display = "none";
        if (!monVid.paused) monVid.pause();
        monMotion.setTheme(pg.motionTheme || "golden-particles");
        monMotion.start();
      } else if (mode === "video" && pg.bgVideoUrl) {
        monMotion.stop();
        monCanvas.style.display = "none";
        monVid.style.display = "block";
        const src = withPin(pg.bgVideoUrl);
        if (monVideoSrc !== src) { monVideoSrc = src; monVid.src = src; monVid.load(); }
        monVid.play().catch(() => {});
      } else {
        monMotion.stop();
        monCanvas.style.display = "none";
        monVid.style.display = "none";
        if (!monVid.paused) monVid.pause();
        monBg.style.background = getActiveSlideBgStyle();
      }

      const dim = Math.max(0, Math.min(90, Number(pg.dimOpacity ?? 26)));
      monDim.style.background = `rgba(4,7,15,${(dim / 100).toFixed(2)})`;
      monVig.style.opacity = pg.vignette === false ? "0" : "1";

      monContent.style.justifyContent = pg.valign === "top" ? "flex-start" : (pg.valign === "bottom" ? "flex-end" : "center");
      monContent.style.alignItems = pg.align === "left" ? "flex-start" : (pg.align === "right" ? "flex-end" : "center");
      monContent.style.textAlign = pg.align || "center";

      const showLogo = Boolean(st.showLogo) && !st.blackout;
      monLogo.classList.toggle("show", showLogo);
      document.getElementById("monLogoImg").src = pg.logoUrl ? withPin(pg.logoUrl) : "./favicon.png";
      document.getElementById("monLogoImg").style.maxWidth = Math.max(15, Math.min(60, Number(pg.logoSize ?? 30))) + "%";
      document.getElementById("monLogoCap").textContent = pg.logoCaption || "";

      const showStageTxt = !showLogo && !st.blackout && !st.clearText && Boolean(textToShow);
      monContent.style.opacity = showStageTxt ? (isAir ? "1" : "0.62") : "0";
      monKicker.style.display = kickerToShow ? "inline-block" : "none";
      monKicker.style.background = pg.accentColor || "#F59E0B";
      monKicker.textContent = kickerToShow;

      const monFit = LY.computeAutoFitScale(textToShow);
      monText.textContent = textToShow;
      monText.style.fontFamily = `'${pg.fontFamily || "Montserrat"}', sans-serif`;
      monText.style.fontSize = Math.max(8, Math.round((Number(pg.fontSize) || 68) * 0.22 * monFit)) + "px";
      monText.style.lineHeight = String(pg.lineHeight || 1.32);
      monText.style.color = pg.textColor || "#FFFFFF";
      monText.style.textTransform = pg.uppercase ? "uppercase" : "none";
      monText.style.background = pg.shadowMode === "box" ? "rgba(7,11,22,0.62)" : "transparent";
      monText.style.padding = pg.shadowMode === "box" ? "7px 12px" : "0";
      monText.style.textShadow = pg.shadowMode === "none" ? "none" : "0 2px 10px rgba(0,0,0,0.95)";

      const al = st.alert || {};
      const alOn = alertVisible() && !st.blackout;
      const monAl = document.getElementById("monAlert");
      monAl.className = "mon-alert" + (alOn ? " show" : "") + (al.position === "top" ? " pos-top" : "");
      const pill = document.getElementById("monAlertPill");
      pill.style.borderColor = al.color || "#F59E0B";
      pill.style.background = al.style === "badge" ? (al.color || "#F59E0B") : "rgba(9,13,24,0.94)";
      pill.style.color = al.style === "badge" ? "#090d16" : "#fff";
      pill.textContent = String(al.text || "").trim();

      monBlk.classList.toggle("on", Boolean(st.blackout));
    } else {
      monMotion.stop();
      if (!monVid.paused) monVid.pause();
    }

    // 2. Vista STREAM OBS (/stream)
    if (monitorMode === "stream") {
      const ss = st.streamStyle || {};
      const pos = ss.preset === "top-minimal" ? "top" : (ss.preset === "lower-gradient" ? "bottom" : (ss.position || "bottom"));
      streamView.style.justifyContent = pos === "top" ? "flex-start" : (pos === "center" ? "center" : "flex-end");
      const box = document.getElementById("monStreamBox");
      const txt = document.getElementById("monStreamTxt");
      const tg = document.getElementById("monStreamTag");
      const preset = ss.preset || "worship-bar";
      const bgRgba = hexToRgba(ss.bgColor || "#0b1120", ss.bgOpacity ?? 88);
      const acc = ss.accentColor || "#38bdf8";

      box.style.background = (preset === "clean-shadow" || preset === "bold-outline") ? "transparent" : bgRgba;
      box.style.border = preset === "pill-modern" || preset === "luminous-frame" ? `1.5px solid ${acc}` : "none";
      box.style.borderBottom = (preset === "worship-bar" || preset === "cinema-band" || preset === "editorial-gold") ? `2.5px solid ${acc}` : (box.style.border || "none");
      box.style.borderTop = (preset === "cinema-band" || preset === "editorial-gold") ? `1.5px solid ${acc}` : (box.style.border || "none");
      box.style.borderLeft = (preset === "top-minimal" || preset === "left-ribbon") ? `3px solid ${acc}` : (box.style.border || "none");
      box.style.borderRadius = preset === "pill-modern" ? "99px" : (preset === "cinema-band" || preset === "lower-gradient" ? "2px" : "8px");
      box.style.width = (preset === "cinema-band" || preset === "lower-gradient") ? "100%" : "auto";
      box.style.alignSelf = preset === "left-ribbon" ? "flex-start" : "center";
      box.style.textAlign = preset === "left-ribbon" ? "left" : "center";
      box.style.opacity = (!st.blackout && !st.clearText && !st.showLogo && textToShow) ? (isAir ? "1" : "0.62") : "0.18";

      const showTag = usingQuick ? Boolean(kickerToShow) : (Boolean(ss.showSongTag) && Boolean(active));
      tg.style.display = showTag ? "inline-block" : "none";
      tg.style.background = acc;
      tg.textContent = usingQuick ? kickerToShow : (active ? `${active.title}${curSlide ? " • " + curSlide.tag : ""}` : "");

      txt.textContent = textToShow || "(Sin letra en pantalla)";
      txt.style.fontFamily = `'${ss.fontFamily || "Montserrat"}', sans-serif`;
      txt.style.fontSize = Math.max(8, Math.round((Number(ss.fontSize) || 42) * 0.25)) + "px";
      txt.style.color = ss.textColor || "#ffffff";
      txt.style.textTransform = ss.uppercase ? "uppercase" : "none";
      txt.style.textShadow = "0 1px 6px rgba(0,0,0,0.95)";
    }

    // 3. Vista MONITOR CANTANTES (/confidence)
    if (monitorMode === "confidence") {
      document.getElementById("monConfTitle").textContent = active ? `${active.title}${active.key ? " [" + active.key + "]" : ""}` : "Sin canción";
      const sm = st.stageMessage || {};
      const mEl = document.getElementById("monConfMsg");
      const mOn = Boolean(sm.active) && Boolean(String(sm.text || "").trim());
      mEl.classList.toggle("show", mOn);
      mEl.style.background = sm.urgent ? "#dc2626" : "#d97706";
      mEl.textContent = mOn ? ("📣 " + sm.text) : "";
      document.getElementById("monConfTag").textContent = usingQuick ? (kickerToShow || "TEXTO RÁPIDO") : (curSlide ? curSlide.tag : "ACTUAL");
      document.getElementById("monConfCurTxt").textContent = textToShow || "—";
      document.getElementById("monConfNxtLbl").textContent = nxtSlide ? ("SIGUIENTE → " + nxtSlide.tag) : (st.nextSongTitle ? "PRÓXIMA CANCIÓN" : "FIN");
      document.getElementById("monConfNxtTxt").textContent = nxtSlide ? nxtSlide.lines : (st.nextSongTitle || "—");
    }
  }

  function renderInspector() {
    const pg = st.stageStyle || {};
    const ss = st.streamStyle || {};
    const cf = st.confidenceStyle || {};

    // Proyector
    const bgMode = pg.bgMode || "motion";
    document.querySelectorAll("#bgModeSeg button").forEach(b => b.classList.toggle("active", b.dataset.bgmode === bgMode));
    document.getElementById("pgDim").value = String(pg.dimOpacity ?? 26);
    document.getElementById("pgDimVal").textContent = `${pg.dimOpacity ?? 26}%`;
    document.getElementById("pgVig").checked = pg.vignette !== false;
    document.getElementById("pgFont").value = pg.fontFamily || "Montserrat";
    document.getElementById("pgShadow").value = pg.shadowMode || "broadcast";
    document.getElementById("pgSize").value = String(pg.fontSize || 68);
    document.getElementById("pgSizeVal").textContent = `${pg.fontSize || 68}px`;
    const lh = Math.round((Number(pg.lineHeight) || 1.32) * 100);
    document.getElementById("pgLh").value = String(lh);
    document.getElementById("pgLhVal").textContent = (lh / 100).toFixed(2);
    document.getElementById("pgColor").value = pg.textColor || "#ffffff";
    document.getElementById("pgAccent").value = pg.accentColor || "#f59e0b";
    document.getElementById("pgTrans").value = pg.transition || "fade";
    document.getElementById("pgAlign").value = pg.align || "center";
    document.getElementById("pgValign").value = pg.valign || "center";
    document.getElementById("pgUpper").checked = Boolean(pg.uppercase);
    document.getElementById("pgMeta").checked = pg.showMeta !== false;
    document.getElementById("pgProg").checked = pg.showProgress !== false;
    if (document.activeElement !== document.getElementById("pgLogoCap")) {
      document.getElementById("pgLogoCap").value = pg.logoCaption || "";
    }
    document.getElementById("pgLogoSize").value = String(pg.logoSize ?? 30);
    document.getElementById("pgLogoSizeVal").textContent = `${pg.logoSize ?? 30}%`;

    // Stream
    const presetCur = ss.preset || "worship-bar";
    document.getElementById("streamPresetsGrid").innerHTML = LY.STREAM_PRESETS.map(p =>
      `<button class="preset-card ${p.id === presetCur ? "active" : ""}" onclick="window.__stPreset('${p.id}')">
        <strong>${esc(p.name)}</strong><span>${esc(p.desc)}</span>
      </button>`
    ).join("");
    document.getElementById("stPos").value = ss.position || "bottom";
    document.getElementById("stFont").value = ss.fontFamily || "Montserrat";
    document.getElementById("stSize").value = String(ss.fontSize || 42);
    document.getElementById("stSizeVal").textContent = `${ss.fontSize || 42}px`;
    document.getElementById("stOp").value = String(ss.bgOpacity ?? 88);
    document.getElementById("stOpVal").textContent = `${ss.bgOpacity ?? 88}%`;
    document.getElementById("stColor").value = ss.textColor || "#ffffff";
    document.getElementById("stAccent").value = ss.accentColor || "#38bdf8";
    document.getElementById("stBg").value = ss.bgColor || "#0b1120";
    document.getElementById("stMy").value = String(ss.marginY ?? 56);
    document.getElementById("stMyVal").textContent = `${ss.marginY ?? 56}px`;
    document.getElementById("stTrans").value = ss.transition || "fade";
    document.getElementById("stUpper").checked = Boolean(ss.uppercase);
    document.getElementById("stTag").checked = Boolean(ss.showSongTag);

    // Escenario / Confianza
    document.getElementById("cfSize").value = String(cf.fontSize || 58);
    document.getElementById("cfSizeVal").textContent = String(cf.fontSize || 58);
    document.getElementById("cfNext").value = String(cf.nextSize || 30);
    document.getElementById("cfNextVal").textContent = String(cf.nextSize || 30);
    document.getElementById("cfClock").checked = cf.showClock !== false;
    document.getElementById("cfProg").checked = cf.showProgress !== false;
    document.getElementById("cfNextSong").checked = cf.showNextSong !== false;
    document.getElementById("cfHigh").checked = Boolean(cf.highContrast);

    renderBgPickerArea();
  }

  function renderBgPickerArea() {
    const pg = st.stageStyle || {};
    const mode = pg.bgMode || "motion";
    const area = document.getElementById("bgPickerArea");

    if (mode === "motion") {
      area.innerHTML = `<div class="bg-thumbs">${LY.MOTION_THEMES.map(m =>
        `<button class="bg-thumb ${pg.motionTheme === m.id ? "active" : ""}" style="background:${m.preview};" onclick="window.__pickMotion('${m.id}')">
          <span class="bg-thumb-badge">FX</span>
          <span class="bg-thumb-lbl">${esc(m.name)}</span>
        </button>`
      ).join("")}</div>`;
    } else if (mode === "gradient") {
      area.innerHTML = `<div class="bg-thumbs">${LY.STAGE_THEMES.map(t =>
        `<button class="bg-thumb ${pg.theme === t.id ? "active" : ""}" style="background:${t.bg};" onclick="window.__pickGrad('${t.id}')">
          <span class="bg-thumb-lbl">${esc(t.name)}</span>
        </button>`
      ).join("")}</div>`;
    } else if (mode === "image") {
      const imgs = mediaItems.filter(m => m.kind === "image");
      area.innerHTML = imgs.length
        ? `<div class="bg-thumbs">${imgs.map(m =>
            `<div class="bg-thumb ${pg.bgImageUrl === m.url ? "active" : ""}" style="background-image:url('${esc(withPin(m.url))}');" onclick="window.__pickImg('${escJsAttr(m.url)}')">
              <button class="bg-thumb-del" onclick="event.stopPropagation();window.__delMedia('${escJsAttr(m.name)}')" title="Eliminar">×</button>
              <span class="bg-thumb-lbl">${esc(m.name)}</span>
            </div>`
          ).join("")}</div>`
        : `<div style="color:#94a3b8;font-size:11px;text-align:center;padding:12px;border:1px dashed #334155;border-radius:8px;">No hay imágenes subidas aún.<br>Pulsa <strong>⬆ Subir Fondo</strong> para agregar tus fondos PNG/JPG/WebP.</div>`;
    } else if (mode === "video") {
      const vids = mediaItems.filter(m => m.kind === "video");
      area.innerHTML = vids.length
        ? `<div class="bg-thumbs">${vids.map(m =>
            `<div class="bg-thumb ${pg.bgVideoUrl === m.url ? "active" : ""}" style="background:linear-gradient(135deg,#0f172a,#1e3a8a);" onclick="window.__pickVid('${escJsAttr(m.url)}')">
              <button class="bg-thumb-del" onclick="event.stopPropagation();window.__delMedia('${escJsAttr(m.name)}')" title="Eliminar">×</button>
              <span class="bg-thumb-badge">MP4</span>
              <span class="bg-thumb-lbl">🎬 ${esc(m.name)}</span>
            </div>`
          ).join("")}</div>`
        : `<div style="color:#94a3b8;font-size:11px;text-align:center;padding:12px;border:1px dashed #334155;border-radius:8px;">No hay videos en loop subidos.<br>Pulsa <strong>⬆ Subir Fondo</strong> y elige un video MP4 o WebM (máx. 60 MB, guardado en disco).</div>`;
    } else {
      area.innerHTML = `<div class="field"><label>Color sólido (ej. #000000 para pantallas LED)</label><input type="color" value="${esc(pg.solidColor || "#000000")}" oninput="window.__pickSolid(this.value)" /></div>`;
    }
  }

  function renderMediaPickers() {
    const pg = st.stageStyle || {};
    document.getElementById("mediaCountLbl").textContent = String(mediaItems.length);
    const lMedia = document.getElementById("leftMediaGrid");
    lMedia.innerHTML = mediaItems.length
      ? mediaItems.map(m => {
          const isAct = (m.kind === "image" && pg.bgMode === "image" && pg.bgImageUrl === m.url) ||
                        (m.kind === "video" && pg.bgMode === "video" && pg.bgVideoUrl === m.url);
          const bg = m.kind === "image" ? `background-image:url('${esc(withPin(m.url))}');` : "background:linear-gradient(135deg,#0f172a,#1d4ed8);";
          return `<div class="bg-thumb ${isAct ? "active" : ""}" style="${bg}" onclick="${m.kind === "video" ? `window.__pickVid('${escJsAttr(m.url)}')` : `window.__pickImg('${escJsAttr(m.url)}')`}">
            <button class="bg-thumb-del" onclick="event.stopPropagation();window.__delMedia('${escJsAttr(m.name)}')" title="Eliminar">×</button>
            <span class="bg-thumb-badge">${m.kind === "video" ? "VIDEO" : "IMG"}</span>
            <span class="bg-thumb-lbl">${esc(m.name)}</span>
          </div>`;
        }).join("")
      : `<div style="grid-column:1/-1;color:#64748b;font-size:10.5px;text-align:center;padding:10px;">Sube fotos o videos MP4/WebM para cambiar el fondo en vivo.</div>`;

    document.getElementById("leftMotionGrid").innerHTML = LY.MOTION_THEMES.map(m =>
      `<button class="bg-thumb ${pg.bgMode === "motion" && pg.motionTheme === m.id ? "active" : ""}" style="background:${m.preview};" onclick="window.__pickMotion('${m.id}')">
        <span class="bg-thumb-badge">FX</span>
        <span class="bg-thumb-lbl">${esc(m.name)}</span>
      </button>`
    ).join("");

    document.getElementById("leftGradGrid").innerHTML = LY.STAGE_THEMES.map(t =>
      `<button class="bg-thumb ${pg.bgMode === "gradient" && pg.theme === t.id ? "active" : ""}" style="background:${t.bg};" onclick="window.__pickGrad('${t.id}')">
        <span class="bg-thumb-lbl">${esc(t.name)}</span>
      </button>`
    ).join("");

    renderBgPickerArea();
  }

  function tickStudioTimer() {
    if (alertShown !== alertVisible()) {
      renderActiveBanners();
      renderMonitor();
    }
    const t = st.stageTimer || {};
    let rem = Number(t.remainingSec ?? t.durationSec ?? 300);
    if (t.running && t.targetEpochMs) {
      rem = Math.max(0, Math.ceil((Number(t.targetEpochMs) - (Date.now() + serverOffsetMs)) / 1000));
    }
    const txt = LY.formatTimerMMSS(rem);
    const d = document.getElementById("studioTimerDisp");
    d.textContent = txt;
    d.style.color = (t.running && rem <= 30) ? "#ef4444" : ((t.running && rem <= 120) ? "#f59e0b" : "#38bdf8");
    const mc = document.getElementById("monConfTimer");
    if (mc) mc.textContent = t.running ? ("⏱ " + txt) : "";
  }
  setInterval(tickStudioTimer, 500);

  // CONTROLES DE NAVEGACIÓN Y PESTAÑAS
  window.setLeftTab = tab => {
    leftTab = tab;
    document.getElementById("lTabSet").classList.toggle("active", tab === "setlist");
    document.getElementById("lTabAll").classList.toggle("active", tab === "all");
    const bibBtn = document.getElementById("lTabBib");
    if (bibBtn) bibBtn.classList.toggle("active", tab === "bible");
    document.getElementById("lTabBg").classList.toggle("active", tab === "backgrounds");
    document.getElementById("leftSongsPane").style.display = (tab === "setlist" || tab === "all") ? "flex" : "none";
    const bibPane = document.getElementById("leftBiblePane");
    if (bibPane) bibPane.style.display = tab === "bible" ? "flex" : "none";
    document.getElementById("leftBgPane").style.display = tab === "backgrounds" ? "block" : "none";
    if (tab === "bible") ensureSharedBibleLoaded();
    else renderSongsList();
  };

  window.setLyricsMobilePane = pane => {
    document.body.classList.remove("ly-mob-slides", "ly-mob-setlist", "ly-mob-bible", "ly-mob-inspector");
    document.body.classList.add("ly-mob-" + pane);
    document.querySelectorAll("#lyMobileTabBar .ly-mob-btn[data-mob]").forEach(b => {
      b.classList.toggle("active", b.dataset.mob === pane);
    });
    if (pane === "setlist") setLeftTab("setlist");
    else if (pane === "bible") setLeftTab("bible");
  };
  window.setMonitorMode = mode => {
    monitorMode = mode;
    document.getElementById("mTabStage").classList.toggle("active", mode === "stage");
    document.getElementById("mTabStream").classList.toggle("active", mode === "stream");
    document.getElementById("mTabConf").classList.toggle("active", mode === "confidence");
    const mf = document.getElementById("monitorFrame");
    if (mf) mf.classList.toggle("mode-confidence", mode === "confidence");
    renderMonitor();
  };
  window.setInspTab = tab => {
    inspTab = tab;
    document.getElementById("iTabStage").classList.toggle("active", tab === "stage");
    document.getElementById("iTabStream").classList.toggle("active", tab === "stream");
    document.getElementById("iTabConf").classList.toggle("active", tab === "confidence");
    document.getElementById("iTabAlert").classList.toggle("active", tab === "alert");
    document.getElementById("paneStage").classList.toggle("active", tab === "stage");
    document.getElementById("paneStream").classList.toggle("active", tab === "stream");
    document.getElementById("paneConf").classList.toggle("active", tab === "confidence");
    document.getElementById("paneAlert").classList.toggle("active", tab === "alert");
    if (tab === "stage") setMonitorMode("stage");
    else if (tab === "stream") setMonitorMode("stream");
    else if (tab === "confidence") setMonitorMode("confidence");
  };
  window.toggleSlidesView = () => {
    compactSlides = !compactSlides;
    document.getElementById("viewModeBtn").textContent = compactSlides ? "▦ Tarjetas" : "☰ Lista";
    renderCenterSlides();
  };

  window.onSearch = v => { query = v; renderSongsList(); };
  window.__pick = id => patchState({ songId: id, slideIndex: 0, quickSlide: Object.assign({}, st.quickSlide, { active: false }) });
  window.__sl = (i, goAir) => {
    const p = {
      slideIndex: i,
      clearText: false,
      blackout: false,
      showLogo: false,
      quickSlide: Object.assign({}, st.quickSlide, { active: false })
    };
    if (goAir) p.live = true;
    patchState(p);
  };
  window.step = d => {
    const s = curSong();
    if (!s || !s.slides.length) return;
    const next = Math.max(0, Math.min(s.slides.length - 1, (Number(st.slideIndex) || 0) + d));
    window.__sl(next, false);
  };
  window.stepSong = d => {
    api("/api/lyrics/step/" + (d > 0 ? "next-song" : "prev-song"), { method: "POST" })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) { st = data; render(); } }).catch(() => {});
  };
  window.toggleAir = () => {
    const live = !(st.live || (st.quickSlide?.active && String(st.quickSlide.text || "").trim()));
    patchState({
      live, quickSlide: { ...st.quickSlide, active: false },
      ...(live ? { blackout: false, clearText: false, showLogo: false } : {})
    });
  };
  function toggleDisplayMode(mode) {
    patchState({ blackout: false, clearText: false, showLogo: false, [mode]: !st[mode] });
  }
  window.toggleClear = () => toggleDisplayMode("clearText");
  window.toggleLogo = () => toggleDisplayMode("showLogo");
  window.toggleBlackout = () => toggleDisplayMode("blackout");

  window.__set = id => {
    const arr = (st.setlist || []).slice();
    const i = arr.indexOf(id);
    if (i >= 0) arr.splice(i, 1); else arr.push(id);
    patchState({ setlist: arr });
  };
  window.__mv = (i, d) => {
    const arr = (st.setlist || []).slice();
    const n = i + d;
    if (n < 0 || n >= arr.length) return;
    [arr[i], arr[n]] = [arr[n], arr[i]];
    patchState({ setlist: arr });
  };

  // FONDOS Y ESTILO PROYECTOR
  window.setBgMode = mode => patchState({ stageStyle: Object.assign({}, st.stageStyle, { bgMode: mode }) });
  window.__pickMotion = id => patchState({ stageStyle: Object.assign({}, st.stageStyle, { bgMode: "motion", motionTheme: id }) });
  window.__pickGrad = id => patchState({ stageStyle: Object.assign({}, st.stageStyle, { bgMode: "gradient", theme: id }) });
  window.__pickImg = url => patchState({ stageStyle: Object.assign({}, st.stageStyle, { bgMode: "image", bgImageUrl: url }) });
  window.__pickVid = url => patchState({ stageStyle: Object.assign({}, st.stageStyle, { bgMode: "video", bgVideoUrl: url }) });
  window.__pickSolid = hex => patchState({ stageStyle: Object.assign({}, st.stageStyle, { bgMode: "solid", solidColor: hex }) }, true);

  window.updateStageStyle = () => {
    const pg = Object.assign({}, st.stageStyle, {
      dimOpacity: Number(document.getElementById("pgDim").value) || 0,
      vignette: document.getElementById("pgVig").checked,
      fontFamily: document.getElementById("pgFont").value,
      shadowMode: document.getElementById("pgShadow").value,
      fontSize: Number(document.getElementById("pgSize").value) || 68,
      lineHeight: Number(document.getElementById("pgLh").value) / 100,
      textColor: document.getElementById("pgColor").value,
      accentColor: document.getElementById("pgAccent").value,
      transition: document.getElementById("pgTrans").value,
      align: document.getElementById("pgAlign").value,
      valign: document.getElementById("pgValign").value,
      uppercase: document.getElementById("pgUpper").checked,
      showMeta: document.getElementById("pgMeta").checked,
      showProgress: document.getElementById("pgProg").checked,
      logoCaption: document.getElementById("pgLogoCap").value,
      logoSize: Number(document.getElementById("pgLogoSize").value) || 30
    });
    patchState({ stageStyle: pg }, true);
  };

  // ESTILO STREAM
  window.__stPreset = id => patchState({ streamStyle: Object.assign({}, st.streamStyle, { preset: id }) });
  window.updateStreamStyle = () => {
    const ss = Object.assign({}, st.streamStyle, {
      position: document.getElementById("stPos").value,
      fontFamily: document.getElementById("stFont").value,
      fontSize: Number(document.getElementById("stSize").value) || 42,
      bgOpacity: Number(document.getElementById("stOp").value),
      textColor: document.getElementById("stColor").value,
      accentColor: document.getElementById("stAccent").value,
      bgColor: document.getElementById("stBg").value,
      marginY: Number(document.getElementById("stMy").value) || 56,
      transition: document.getElementById("stTrans").value,
      uppercase: document.getElementById("stUpper").checked,
      showSongTag: document.getElementById("stTag").checked
    });
    patchState({ streamStyle: ss }, true);
  };

  // ESCENARIO: MENSAJES, CRONÓMETRO Y CONFIANZA
  window.sendStageMsg = () => {
    const txt = (document.getElementById("smText").value || "").trim();
    if (!txt) { toast("Escribe un mensaje para los cantantes", true); return; }
    patchState({ stageMessage: { active: true, text: txt, urgent: document.getElementById("smUrgent").checked } });
    toast("📣 Mensaje enviado al Monitor de Cantantes");
  };
  window.sendStageMsgPreset = (txt, urgent) => {
    document.getElementById("smText").value = txt;
    document.getElementById("smUrgent").checked = Boolean(urgent);
    patchState({ stageMessage: { active: true, text: txt, urgent: Boolean(urgent) } });
    toast("📣 Mensaje enviado a Cantantes");
  };
  window.clearStageMsg = () => {
    patchState({ stageMessage: { active: false, text: "", urgent: false } });
    toast("Mensaje a cantantes retirado");
  };
  window.setTimerPreset = sec => {
    api("/api/lyrics/timer/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ durationSec: sec, label: document.getElementById("tmLabel").value })
    }).then(r => r.ok ? r.json() : null).then(d => { if (d) { st = d; tickStudioTimer(); toast(`⏱ Cronómetro fijado a ${Math.round(sec / 60)} min`); } });
  };
  window.timerCmd = act => {
    api("/api/lyrics/timer/" + act, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: document.getElementById("tmLabel").value })
    }).then(r => r.ok ? r.json() : null).then(d => { if (d) { st = d; tickStudioTimer(); } });
  };
  window.updateConfStyle = () => {
    patchState({
      confidenceStyle: {
        fontSize: Number(document.getElementById("cfSize").value) || 58,
        nextSize: Number(document.getElementById("cfNext").value) || 30,
        showClock: document.getElementById("cfClock").checked,
        showProgress: document.getElementById("cfProg").checked,
        showNextSong: document.getElementById("cfNextSong").checked,
        highContrast: document.getElementById("cfHigh").checked
      }
    }, true);
  };

  // AVISOS EN PROYECTOR
  window.sendAlert = () => {
    const txt = (document.getElementById("alText").value || "").trim();
    if (!txt) { toast("Escribe el texto del aviso", true); return; }
    const dur = Number(document.getElementById("alDur").value) || 0;
    const exp = dur > 0 ? (Date.now() + serverOffsetMs + dur * 1000) : 0;
    patchState({
      alert: {
        active: true,
        text: txt,
        style: document.getElementById("alStyle").value,
        position: document.getElementById("alPos").value,
        color: document.getElementById("alColor").value,
        expiresAtMs: exp
      }
    });
    toast("📢 Aviso proyectado en pantalla");
  };
  window.clearAlert = () => {
    patchState({ alert: Object.assign({}, st.alert, { active: false, expiresAtMs: 0 }) });
    toast("Aviso retirado");
  };

  // TEXTO RÁPIDO
  window.openQuickModal = () => {
    const q = st.quickSlide || {};
    document.getElementById("qsTitle").value = q.title || "";
    document.getElementById("qsText").value = q.text || "";
    document.getElementById("quickModal").classList.add("open");
    document.getElementById("qsText").focus();
  };
  window.closeQuickModal = () => document.getElementById("quickModal").classList.remove("open");
  window.launchQuickSlide = () => {
    const text = (document.getElementById("qsText").value || "").trim();
    if (!text) { toast("Escribe el texto a proyectar", true); return; }
    patchState({
      quickSlide: { active: true, title: (document.getElementById("qsTitle").value || "").trim(), text },
      blackout: false, clearText: false, showLogo: false
    });
    closeQuickModal();
    toast("⚡ Texto rápido en pantalla");
  };
  window.stopQuickSlide = () => {
    patchState({ quickSlide: Object.assign({}, st.quickSlide, { active: false }) });
    closeQuickModal();
    toast("Texto rápido retirado");
  };

  // SUBIDA Y BORRADO DE FONDOS PROPIOS (IMAGEN / VIDEO / LOGO)
  window.uploadMediaFile = async (input, isLogo) => {
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    if (file.size > 60 * 1024 * 1024) {
      toast("El archivo supera el máximo permitido (60 MB).", true);
      return;
    }
    toast("⏳ Subiendo " + file.name + "...");
    try {
      const buf = await file.arrayBuffer();
      const r = await api("/api/lyrics/media/upload?name=" + encodeURIComponent(file.name), {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream", "X-Filename": file.name },
        body: buf
      });
      const res = await r.json();
      if (!r.ok || !res.ok) throw new Error(res.error || "Error al subir");
      await refreshMedia();
      if (isLogo) {
        patchState({ stageStyle: Object.assign({}, st.stageStyle, { logoUrl: res.url }) });
        toast("✓ Logo de iglesia actualizado");
      } else if (res.kind === "video") {
        patchState({ stageStyle: Object.assign({}, st.stageStyle, { bgMode: "video", bgVideoUrl: res.url }) });
        toast("✓ Video en loop aplicado al Proyector");
      } else {
        patchState({ stageStyle: Object.assign({}, st.stageStyle, { bgMode: "image", bgImageUrl: res.url }) });
        toast("✓ Imagen aplicada al Proyector");
      }
    } catch (e) {
      toast("Error: " + e.message, true);
    }
  };
  window.__delMedia = async name => {
    const r = await api("/api/lyrics/media/" + encodeURIComponent(name), { method: "DELETE" }).catch(() => null);
    if (r && r.ok) {
      await refreshMedia();
      toast("Fondo eliminado");
    }
  };

  // SALIDAS & WI-FI QR
  function activeMonitorPath() {
    return monitorMode === "stream" ? "/stream" : (monitorMode === "confidence" ? "/confidence" : "/stage");
  }
  window.openOut = p => window.open(pinQ(p), "_blank", "noopener");
  window.copyOut = (p, lbl) => {
    navigator.clipboard.writeText(location.origin + pinQ(p))
      .then(() => toast("📋 URL de " + lbl + " copiada"))
      .catch(() => toast("No se pudo copiar al portapapeles", true));
  };
  window.openActiveMonitor = () => openOut(activeMonitorPath());
  window.copyActiveMonitor = () => copyOut(activeMonitorPath(), monitorMode === "stream" ? "Stream OBS" : (monitorMode === "confidence" ? "Monitor Cantantes" : "Proyector"));

  async function refreshObsAndMonitors() {
    const r = await api("/api/monitors").catch(() => null);
    if (r && r.ok) {
      const data = await r.json();
      monitorsList = Array.isArray(data.monitors) ? data.monitors : [];
      obsStatus = data.obsStatus || null;
      renderObsSetupBar();
      renderMonitorsModalContent();
    }
  }

  function renderObsSetupBar() {
    const bar = document.getElementById("obsSetupBar");
    const info = document.getElementById("obsSetupInfo");
    const resSel = document.getElementById("obsResSelect");
    if (!bar || !info) return;
    if (!obsStatus) { bar.classList.remove("show"); return; }

    bar.classList.add("show");
    if (obsStatus.streamResolutionMode && resSel) resSel.value = obsStatus.streamResolutionMode;

    const canvasTxt = `${obsStatus.canvasLabel || (obsStatus.canvasWidth + "×" + obsStatus.canvasHeight)} @ ${obsStatus.fps || 60}fps`;
    const hasLayer = Boolean(obsStatus.hasLyricsSource);
    const inCur = Boolean(obsStatus.lyricsInCurrentScene);
    const scWith = Number(obsStatus.scenesWithLyrics || 0);
    const scTot = Number(obsStatus.sceneCount || 0);

    bar.classList.toggle("connected", hasLayer && inCur);
    if (!hasLayer) {
      info.innerHTML = `⚡ <strong>Lienzo OBS: ${esc(canvasTxt)}</strong> — Aún no has agregado la capa de Letras a OBS. Agrégala en 1 clic:`;
    } else if (!inCur) {
      info.innerHTML = `⚠ <strong>Lienzo OBS: ${esc(canvasTxt)}</strong> — La capa está en ${scWith}/${scTot} escenas (falta en tu escena actual <em>${esc(obsStatus.currentScene || "")}</em>):`;
    } else {
      info.innerHTML = `<span style="color:#4ade80;">✓ OBS Conectado</span> • Lienzo <strong>${esc(canvasTxt)}</strong> • En ${scWith}/${scTot} escena(s)`;
    }
  }

  function renderMonitorsModalContent() {
    const grid = document.getElementById("monitorsCardsGrid");
    const hint = document.getElementById("singleMonitorHint");
    const selStage = document.getElementById("selStageMon");
    const selConf = document.getElementById("selConfMon");
    if (!grid || !selStage || !selConf) return;

    if (!monitorsList.length) {
      grid.innerHTML = `<div style="color:#94a3b8;font-size:11px;">No se reportaron monitores desde el host.</div>`;
      return;
    }
    if (hint) hint.style.display = monitorsList.length <= 1 ? "block" : "none";

    grid.innerHTML = monitorsList.map(m => `
      <div class="mon-card ${m.isPrimary ? "" : "is-sec"}">
        <div style="display:flex;align-items:center;gap:7px;">
          <span class="mon-num-badge">${m.number}</span>
          <div style="min-width:0;">
            <strong style="display:block;font-size:12px;">Monitor ${m.number}</strong>
            <span style="font-size:10px;color:${m.isPrimary ? "#93c5fd" : "#fcd34d"};font-weight:700;">${m.isPrimary ? "Principal (Operador)" : "Secundario / Proyector"}</span>
          </div>
        </div>
        <div style="font-size:11px;color:#e2e8f0;font-weight:700;margin-top:3px;">${m.physWidth}×${m.physHeight} @ ${m.refreshRate}Hz</div>
        <div style="font-size:10px;color:#64748b;">Pos: (${m.x}, ${m.y})${m.model ? " • " + esc(m.model) : ""}</div>
      </div>
    `).join("");

    const opts = monitorsList.map(m => `<option value="${m.index}">${esc(m.label)}</option>`).join("");
    selStage.innerHTML = opts;
    selConf.innerHTML = opts;
    if (obsStatus) {
      selStage.value = String(obsStatus.stageMonitorIndex ?? 0);
      selConf.value = String(obsStatus.confidenceMonitorIndex ?? 0);
    }
  }

  window.attachToObs = async scope => {
    const resMode = (document.getElementById("obsResSelect") && document.getElementById("obsResSelect").value) || "auto";
    toast("⏳ Vinculando capa de Letras en OBS...");
    const r = await api("/api/obs/attach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope, resolutionMode: resMode })
    }).catch(() => null);
    if (!r || !r.ok) { toast("No se pudo conectar con OBS", true); return; }
    const data = await r.json();
    if (!data.ok) { toast(data.error || "Error al vincular en OBS", true); return; }
    if (data.obsStatus) { obsStatus = data.obsStatus; renderObsSetupBar(); }
    toast(`✓ Capa sincronizada en ${data.updatedScenes} escena(s) (${data.resolutionLabel} @ ${data.fps}fps)`);
  };

  window.refreshMonitorsUi = () => refreshObsAndMonitors().then(() => toast("🔄 Lista de monitores actualizada"));
  window.identifyMonitorsNow = async () => {
    const r = await api("/api/monitors/identify", { method: "POST" }).catch(() => null);
    if (r && r.ok) toast("🔎 Números de monitor mostrados en todas las pantallas (3s)");
    else toast("No se pudo invocar el identificador de monitores", true);
  };
  window.launchMonitor = async (role, mode) => {
    const sel = document.getElementById(role === "confidence" ? "selConfMon" : "selStageMon");
    const monitorIndex = sel ? Number(sel.value) : 0;
    const r = await api("/api/monitors/launch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, monitorIndex, mode })
    }).catch(() => null);
    if (!r || !r.ok) { toast("No se pudo lanzar el proyector", true); return; }
    const res = await r.json();
    if (res.ok) {
      toast(`✓ ${role === "confidence" ? "Monitor Cantantes" : "Proyector Templo"} abierto en Monitor ${res.monitorNumber} (${res.width}×${res.height})`);
    } else {
      toast(res.error || "Error al abrir pantalla", true);
    }
  };

  window.openGuideModal = tab => {
    if (tab) setGuideTab(tab);
    document.getElementById("guideModal").classList.add("open");
  };
  window.closeGuideModal = () => document.getElementById("guideModal").classList.remove("open");
  window.setGuideTab = tab => {
    document.querySelectorAll(".guide-tabs button").forEach(b => b.classList.toggle("active", b.dataset.gtab === tab));
    document.querySelectorAll(".guide-pane").forEach(p => p.classList.toggle("active", p.id === "gPane-" + tab));
  };

  let lySelectedLanIp = "";
  const isLocalHost = ["127.0.0.1", "localhost", "::1"].includes(location.hostname);

  function renderLyricsWifiModal() {
    const box = document.getElementById("wifiQrBox");
    const hint = document.getElementById("lyWifiOffHint");
    const pill = document.getElementById("lyWifiStatusPill");
    const tog = document.getElementById("lyWifiToggleBtn");
    const locCtrl = document.getElementById("lyWifiLocalControls");
    const remOut = document.getElementById("lyWifiRemoteLogoutWrap");
    if (!serverInfo || !box) return;

    const verEl = document.getElementById("lyVerLabel");
    if (verEl && serverInfo.version) verEl.textContent = "v" + serverInfo.version;

    const on = Boolean(serverInfo.allowLan);
    if (pill) {
      pill.textContent = on ? "● ACTIVO" : "○ APAGADO";
      pill.className = "ly-wifi-pill " + (on ? "is-on" : "is-off");
    }
    if (tog) {
      tog.style.display = isLocalHost ? "" : "none";
      tog.textContent = on ? "⏹ Apagar Wi-Fi" : "▶ Activar Wi-Fi";
      tog.className = "btn btn-sm " + (on ? "btn-red" : "btn-green");
    }
    if (locCtrl) locCtrl.style.display = isLocalHost ? "flex" : "none";
    if (remOut) remOut.style.display = isLocalHost ? "none" : "block";

    const cntEl = document.getElementById("lyWifiClientsCnt");
    if (cntEl) cntEl.textContent = `${Number(serverInfo.clients || 0)} dispositivo(s)`;

    if (!on) {
      box.style.display = "none";
      if (hint) hint.style.display = "block";
      return;
    }
    if (hint) hint.style.display = "none";
    box.style.display = "flex";

    const ips = Array.isArray(serverInfo.lanIps) && serverInfo.lanIps.length ? serverInfo.lanIps : [];
    const ipWrap = document.getElementById("lyWifiIpWrap");
    const ipSel = document.getElementById("lyWifiIpSelect");
    if (!lySelectedLanIp || !ips.includes(lySelectedLanIp)) {
      lySelectedLanIp = ips[0] || "";
    }
    if (ipWrap && ipSel) {
      ipWrap.style.display = ips.length > 1 ? "block" : "none";
      ipSel.innerHTML = ips.map(ip => `<option value="${esc(ip)}" ${ip === lySelectedLanIp ? "selected" : ""}>${esc(ip)}</option>`).join("");
    }
    const targetUrl = lySelectedLanIp
      ? `http://${lySelectedLanIp}:${serverInfo.port || 4490}/studio`
      : (serverInfo.studioLanUrl || location.origin + "/studio");
    const urlBox = document.getElementById("lyWifiUrlBox");
    if (urlBox) urlBox.textContent = targetUrl;
    const qrSvg = document.getElementById("wifiQrSvg");
    if (qrSvg && window.JVERA_QR) qrSvg.innerHTML = window.JVERA_QR.generateSvg(targetUrl);
    const pinEl = document.getElementById("wifiPinTxt");
    if (pinEl) pinEl.textContent = `PIN: ${serverInfo.pin || "------"}`;
  }

  window.onLyricsWifiIpChanged = ip => {
    lySelectedLanIp = String(ip || "");
    renderLyricsWifiModal();
  };
  window.copyLyricsLanUrl = () => {
    const t = document.getElementById("lyWifiUrlBox")?.textContent || "";
    if (!t || t === "—") return;
    navigator.clipboard?.writeText(t).then(() => toast("📋 URL Wi-Fi copiada")).catch(() => toast("Copia manualmente la URL", true));
  };
  window.toggleLyricsLan = async () => {
    const next = !(serverInfo && serverInfo.allowLan);
    const r = await api("/api/lan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowLan: next })
    }).catch(() => null);
    if (!r || !r.ok) { toast("Solo modificable desde el PC principal", true); return; }
    toast(next ? "📡 Servidor Wi-Fi activado — reiniciando..." : "🔒 Servidor Wi-Fi apagado y sesiones cerradas");
    setTimeout(() => refreshServerInfoAndModal(), 450);
  };
  window.renewLyricsPin = async () => {
    const r = await api("/api/lan/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) }).catch(() => null);
    if (!r || !r.ok) { toast("No se pudo renovar el PIN", true); return; }
    toast("🔄 Nuevo PIN generado — sesiones remotas cerradas");
    setTimeout(() => refreshServerInfoAndModal(), 450);
  };
  window.applyLyricsCustomPin = async () => {
    const val = (document.getElementById("lyCustomPinInp")?.value || "").trim();
    const r = await api("/api/lan/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin: val }) }).catch(() => null);
    if (!r || !r.ok) {
      const err = r ? await r.json().catch(() => ({})) : {};
      toast(err.error || "PIN inválido (usa 4-8 dígitos)", true);
      return;
    }
    const inp = document.getElementById("lyCustomPinInp");
    if (inp) inp.value = "";
    toast("✓ PIN actualizado — sesiones remotas cerradas");
    setTimeout(() => refreshServerInfoAndModal(), 450);
  };
  window.logoutAllLyricsSessions = async () => {
    const r = await api("/api/lan/logout-all", { method: "POST" }).catch(() => null);
    if (!r || !r.ok) { toast("No se pudieron cerrar las sesiones", true); return; }
    toast("🔒 Todas las sesiones Wi-Fi cerradas");
    setTimeout(() => refreshServerInfoAndModal(), 450);
  };
  window.restartLyricsServer = async () => {
    const r = await api("/api/lan/restart", { method: "POST" }).catch(() => null);
    if (!r || !r.ok) { toast("No se pudo reiniciar el servidor", true); return; }
    toast("↻ Reiniciando servidor Letras...");
    setTimeout(() => refreshServerInfoAndModal(), 500);
  };
  window.logoutLyricsRemote = async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => null);
    pin = "";
    try { sessionStorage.removeItem("jvera_lyrics_pin"); } catch (_) {}
    closeScreensModal();
    document.getElementById("pinModal").classList.add("open");
    toast("🔒 Sesión Wi-Fi cerrada");
  };
  async function refreshServerInfoAndModal() {
    const r = await api("/api/info").catch(() => null);
    if (r && r.ok) {
      serverInfo = await r.json();
      renderLyricsWifiModal();
    }
  }

  window.applySharedBrandToLyrics = async () => {
    const r = await api("/api/brand").catch(() => null);
    if (!r || !r.ok) { toast("No se pudo leer la Marca Compartida", true); return; }
    const b = await r.json();
    if (!b || (!b.churchName && !b.resolvedLogoUrl && !b.primary)) {
      toast("Configura primero tu iglesia en Overlays → 🎨 Marca", true);
      return;
    }
    const nextStage = Object.assign({}, st.stageStyle || {});
    if (b.resolvedLogoUrl) nextStage.logoUrl = b.resolvedLogoUrl;
    if (b.churchName) nextStage.logoCaption = b.churchName;
    if (b.accent) nextStage.accentColor = b.accent;
    const nextStream = Object.assign({}, st.streamStyle || {});
    if (b.accent) nextStream.accentColor = b.accent;
    if (b.bg) nextStream.bgColor = b.bg;
    patchState({ stageStyle: nextStage, streamStyle: nextStream });
    toast(`🎨 Marca compartida "${b.churchName || "Iglesia"}" aplicada a Letras`);
  };

  window.openScreensModal = async () => {
    document.getElementById("urlStage").textContent = location.origin + "/stage";
    document.getElementById("urlStream").textContent = location.origin + "/stream";
    document.getElementById("urlConf").textContent = location.origin + "/confidence";
    await Promise.all([refreshObsAndMonitors(), refreshServerInfoAndModal()]);
    document.getElementById("screensModal").classList.add("open");
  };
  window.closeScreensModal = () => document.getElementById("screensModal").classList.remove("open");
  window.openKeysModal = () => document.getElementById("keysModal").classList.add("open");
  window.closeKeysModal = () => document.getElementById("keysModal").classList.remove("open");

  // EDITOR DE CANCIONES
  window.editCurrentSong = () => {
    const s = curSong();
    if (s) openEditor(s.id); else openEditor(null);
  };
  window.splitCurrentSong = async maxLines => {
    const s = curSong();
    if (!s) return;
    const split = { ...s, slides: LY.autoSplitSlides(s.slides, maxLines) };
    LY.invalidateSongIndex(split);
    if (!await saveLib(lib.songs.map(song => song === s ? split : song))) return;
    if (!st.live && curSong()?.id === s.id) patchState({ slideIndex: 0 });
    toast(`✂ Estrofas divididas a máx. ${maxLines} líneas`);
  };
  window.openEditor = id => {
    editId = id;
    const s = id ? (lib.songs || []).find(x => x.id === id) : null;
    editedSongSnapshot = JSON.stringify(s);
    document.getElementById("edHdr").textContent = s ? "✎ Editar Canción" : "🎵 Nueva Canción";
    document.getElementById("edTitle").value = s ? s.title : "";
    document.getElementById("edAuthor").value = s ? (s.author || "") : "";
    document.getElementById("edKey").value = s ? (s.key || "") : "";
    document.getElementById("edBpm").value = s ? (s.bpm || "") : "";
    document.getElementById("edNotes").value = s ? (s.notes || "") : "";
    document.getElementById("edBody").value = s ? LY.songToPlainText(s) : "[Verso 1]\n\n\n[Coro]\n";
    document.getElementById("edDelBtn").style.display = s ? "" : "none";
    document.getElementById("edDupBtn").style.display = s ? "" : "none";
    document.getElementById("edModal").classList.add("open");
  };
  window.closeEditor = () => document.getElementById("edModal").classList.remove("open");
  window.insertTag = tag => {
    const ta = document.getElementById("edBody");
    const pos = ta.selectionStart;
    const ins = (pos > 0 && !ta.value.slice(0, pos).endsWith("\n\n") ? "\n\n" : "") + tag + "\n";
    ta.setRangeText(ins, pos, ta.selectionEnd, "end");
    ta.focus();
  };
  window.cleanEditorChords = () => {
    const ta = document.getElementById("edBody");
    const parsed = LY.parsePlainTextSong(ta.value, "tmp");
    ta.value = LY.songToPlainText(parsed);
    toast("✨ Acordes eliminados");
  };
  window.splitEditorBody = maxLines => {
    const ta = document.getElementById("edBody");
    const parsed = LY.parsePlainTextSong(ta.value, "tmp");
    parsed.slides = LY.autoSplitSlides(parsed.slides, maxLines);
    ta.value = LY.songToPlainText(parsed);
    toast(`✂ Dividido en bloques de ${maxLines} líneas`);
  };
  function editorIsCurrent() {
    if (!editId || editedSongSnapshot === JSON.stringify(lib.songs.find(s => s.id === editId))) return true;
    toast("La canción cambió en otro equipo. Copia tus cambios y vuelve a abrirla.", true);
    return false;
  }
  window.saveEditor = async () => {
    if (!editorIsCurrent()) return;
    const title = document.getElementById("edTitle").value.trim();
    if (!title) { toast("Escribe un título para la canción", true); return; }
    const parsed = LY.parsePlainTextSong(
      document.getElementById("edBody").value,
      title,
      document.getElementById("edAuthor").value,
      document.getElementById("edKey").value,
      document.getElementById("edBpm").value,
      document.getElementById("edNotes").value
    );
    if (!parsed.slides.length) { toast("Agrega al menos una estrofa", true); return; }
    const songs = lib.songs.slice();
    if (editId) {
      parsed.id = editId;
      const idx = songs.findIndex(x => x.id === editId);
      if (idx >= 0) songs[idx] = parsed; else songs.push(parsed);
    } else {
      songs.push(parsed);
    }
    if (!await saveLib(songs)) return;
    closeEditor();
    if (!st.live) patchState({ songId: parsed.id, slideIndex: 0 });
    else render();
    toast("✓ Canción guardada");
  };
  window.duplicateSong = async () => {
    if (!editId) return;
    const orig = (lib.songs || []).find(x => x.id === editId);
    if (!orig) return;
    const copy = JSON.parse(JSON.stringify(orig));
    copy.id = "song-dup-" + Date.now();
    copy.title = orig.title + " (Copia)";
    if (!await saveLib([...lib.songs, copy])) return;
    closeEditor();
    if (!st.live) patchState({ songId: copy.id, slideIndex: 0 });
    else render();
    toast("❐ Canción duplicada");
  };
  let lyConfirmResolver = null;
  function openLyricsConfirm(title, message, okLabel = "Confirmar") {
    return new Promise(resolve => {
      lyConfirmResolver = resolve;
      const t = document.getElementById("lyConfirmTitle");
      const m = document.getElementById("lyConfirmMsg");
      const b = document.getElementById("lyConfirmOkBtn");
      if (t) t.textContent = title || "Confirmar";
      if (m) m.textContent = message || "";
      if (b) b.textContent = okLabel || "Confirmar";
      document.getElementById("lyConfirmModal")?.classList.add("open");
    });
  }
  window.resolveLyricsConfirm = ok => {
    document.getElementById("lyConfirmModal")?.classList.remove("open");
    const fn = lyConfirmResolver;
    lyConfirmResolver = null;
    if (fn) fn(Boolean(ok));
  };

  window.deleteSong = async () => {
    if (!editId || !editorIsCurrent()) return;
    const ok = await openLyricsConfirm(
      "Eliminar canción",
      "¿Eliminar esta canción del cancionero y del setlist? Esta acción no se puede deshacer.",
      "🗑 Eliminar"
    );
    if (!ok) return;
    const songs = lib.songs.filter(x => x.id !== editId);
    const deletedId = editId;
    if (!await saveLib(songs)) return;
    closeEditor();
    const nextSet = (st.setlist || []).filter(id => id !== deletedId);
    patchState(!st.live && st.songId === deletedId
      ? { setlist: nextSet, songId: songs[0]?.id || "", slideIndex: 0, live: false }
      : { setlist: nextSet });
    toast("Canción eliminada");
  };

  // ============================================================================
  // BIBLIA OFFLINE COMPARTIDA EN LETRAS (PROYECTOR HDMI + CONFIANZA + STREAM)
  // ============================================================================
  let lyBiblesMeta = [];
  let lyActiveBibleId = "";
  let lyBibleCache = new Map();
  let lyBibleMatches = [];
  let lyBibleCurrentPos = null; // { bookIdx, chapIdx, verseIdx }

  function normBib(s) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  }

  async function ensureSharedBibleLoaded() {
    const sel = document.getElementById("lyBibVerSelect");
    const box = document.getElementById("lyBibResults");
    if (!lyBiblesMeta.length) {
      if (box) box.innerHTML = `<div style="padding:12px;color:#94a3b8;font-size:11.5px;">Cargando Biblias offline...</div>`;
      const r = await api("/api/bibles").catch(() => null);
      if (r && r.ok) {
        const j = await r.json();
        lyBiblesMeta = Array.isArray(j.bibles) ? j.bibles : [];
        lyActiveBibleId = j.defaultId || (lyBiblesMeta[0] && lyBiblesMeta[0].id) || "";
      }
    }
    if (sel) {
      sel.innerHTML = lyBiblesMeta.length
        ? lyBiblesMeta.map(b => `<option value="${esc(b.id)}" ${b.id === lyActiveBibleId ? "selected" : ""}>${esc(b.version || b.id)}</option>`).join("")
        : `<option value="">Sin Biblias</option>`;
    }
    if (!lyActiveBibleId) {
      if (box) box.innerHTML = `<div style="padding:12px;color:#94a3b8;font-size:11.5px;">Instala Biblias en JVERA Overlays Studio y aparecerán automáticamente aquí.</div>`;
      return;
    }
    if (!lyBibleCache.has(lyActiveBibleId)) {
      const r = await api("/api/bibles/" + encodeURIComponent(lyActiveBibleId)).catch(() => null);
      if (r && r.ok) {
        const data = await r.json();
        lyBibleCache.set(lyActiveBibleId, data);
      }
    }
    searchLyricsBible(document.getElementById("lyBibQuery")?.value || "");
  }

  window.onLyricsBibleVersionChange = async id => {
    lyActiveBibleId = String(id || "");
    await ensureSharedBibleLoaded();
    if (lyBibleCurrentPos) {
      projectLyricsBibleAt(lyBibleCurrentPos.bookIdx, lyBibleCurrentPos.chapIdx, lyBibleCurrentPos.verseIdx);
    }
  };

  function getActiveBibleObj() {
    return lyBibleCache.get(lyActiveBibleId) || null;
  }

  function getActiveBibleVersionLabel() {
    const m = lyBiblesMeta.find(b => b.id === lyActiveBibleId);
    return (m && m.version) || lyActiveBibleId.toUpperCase() || "BIBLIA";
  }

  function getBookChapters(book) {
    if (!book) return [];
    if (Array.isArray(book.c)) return book.c;
    if (Array.isArray(book.chapters)) return book.chapters;
    return [];
  }

  function extractBibleVerses(book, chapIdx) {
    const ch = getBookChapters(book)[chapIdx];
    if (!ch) return [];
    if (Array.isArray(ch)) {
      return ch
        .map((txt, i) => ({ num: i + 1, text: String(txt || "").trim() }))
        .filter(v => v.text.length > 0);
    }
    const rawList = Array.isArray(ch.verses) ? ch.verses : (Array.isArray(ch.v) ? ch.v : null);
    if (rawList) {
      return rawList
        .map((v, i) => typeof v === "string"
          ? { num: i + 1, text: v.trim() }
          : { num: Number(v.n ?? v.num ?? (i + 1)), text: String(v.t ?? v.text ?? "").trim() })
        .filter(v => v.text.length > 0);
    }
    if (ch && typeof ch === "object") {
      return Object.keys(ch)
        .filter(k => /^\d+$/.test(k))
        .map(k => ({ num: Number(k), text: String(ch[k] || "").trim() }))
        .filter(v => v.text.length > 0)
        .sort((a, b) => a.num - b.num);
    }
    return [];
  }

  function extractChapterNumber(book, chapIdx) {
    if (book && Array.isArray(book.cn) && Number(book.cn[chapIdx]) > 0) {
      return Number(book.cn[chapIdx]);
    }
    const ch = getBookChapters(book)[chapIdx];
    if (ch && !Array.isArray(ch)) {
      const n = Number(ch.n ?? ch.c ?? ch.num);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return chapIdx + 1;
  }

  window.searchLyricsBible = rawQ => {
    const box = document.getElementById("lyBibResults");
    const bib = getActiveBibleObj();
    if (!box) return;
    if (!bib || !Array.isArray(bib.books)) {
      box.innerHTML = `<div style="padding:12px;color:#94a3b8;font-size:11.5px;">No se pudo cargar la Biblia seleccionada.</div>`;
      return;
    }
    const q = String(rawQ || "").trim();
    const matches = [];

    if (!q) {
      // Sugerencias populares rápidas para 1 clic
      const quickSamples = [
        ["Salmos", 23, 1], ["Juan", 3, 16], ["Filipenses", 4, 13],
        ["Romanos", 8, 28], ["Jeremías", 29, 11], ["Proverbios", 3, 5]
      ];
      for (const [bName, chNum, vNum] of quickSamples) {
        const nb = normBib(bName);
        const bi = bib.books.findIndex(b => normBib(b.name || b.n).startsWith(nb));
        if (bi < 0) continue;
        const book = bib.books[bi];
        const ci = getBookChapters(book).findIndex((_, idx) => extractChapterNumber(book, idx) === chNum);
        if (ci < 0) continue;
        const vs = extractBibleVerses(book, ci);
        const vi = vs.findIndex(v => v.num === vNum);
        if (vi >= 0) matches.push({ bookIdx: bi, chapIdx: ci, verseIdx: vi, ref: `${book.name || book.n} ${chNum}:${vNum}`, text: vs[vi].text });
      }
    } else {
      // 1. Intentar cita bíblica (ej: "Juan 3:16", "1 Cor 13:4", "Sal 23:1-3")
      const citeMatch = q.match(/^([1-3]?\s*[a-záéíóúüñ.\s]+?)\s+(\d+)(?:[:.,\s]+(\d+)(?:\s*[-–]\s*(\d+))?)?$/i);
      if (citeMatch) {
        const bQuery = normBib(citeMatch[1].replace(/\./g, ""));
        const chTarget = parseInt(citeMatch[2], 10);
        const vStart = citeMatch[3] ? parseInt(citeMatch[3], 10) : 1;
        const vEnd = citeMatch[4] ? parseInt(citeMatch[4], 10) : (citeMatch[3] ? vStart : 999);
        const bi = bib.books.findIndex(b => {
          const bn = normBib(b.name || b.n);
          const ba = normBib(b.abbrev || b.abbr || "");
          return bn === bQuery || bn.startsWith(bQuery) || (ba && ba === bQuery);
        });
        if (bi >= 0) {
          const book = bib.books[bi];
          const ci = getBookChapters(book).findIndex((_, idx) => extractChapterNumber(book, idx) === chTarget);
          if (ci >= 0) {
            const vs = extractBibleVerses(book, ci);
            vs.forEach((v, vi) => {
              if (v.num >= vStart && v.num <= vEnd) {
                matches.push({ bookIdx: bi, chapIdx: ci, verseIdx: vi, ref: `${book.name || book.n} ${chTarget}:${v.num}`, text: v.text });
              }
            });
          }
        }
      }
      // 2. Búsqueda por palabra clave si no hubo cita
      if (!matches.length && q.length >= 2) {
        const nq = normBib(q);
        outer: for (let bi = 0; bi < bib.books.length; bi++) {
          const book = bib.books[bi];
          const bName = book.name || book.n || "";
          const chs = getBookChapters(book);
          for (let ci = 0; ci < chs.length; ci++) {
            const chNum = extractChapterNumber(book, ci);
            const vs = extractBibleVerses(book, ci);
            for (let vi = 0; vi < vs.length; vi++) {
              if (normBib(vs[vi].text).includes(nq)) {
                matches.push({ bookIdx: bi, chapIdx: ci, verseIdx: vi, ref: `${bName} ${chNum}:${vs[vi].num}`, text: vs[vi].text });
                if (matches.length >= 40) break outer;
              }
            }
          }
        }
      }
    }

    lyBibleMatches = matches;
    if (!matches.length) {
      box.innerHTML = `<div style="padding:12px;color:#94a3b8;font-size:11.5px;">Sin resultados para "${esc(q)}". Prueba "Juan 3:16" o una palabra clave.</div>`;
      return;
    }
    const ver = getActiveBibleVersionLabel();
    box.innerHTML = matches.map((m, idx) => {
      const isAct = lyBibleCurrentPos && lyBibleCurrentPos.bookIdx === m.bookIdx && lyBibleCurrentPos.chapIdx === m.chapIdx && lyBibleCurrentPos.verseIdx === m.verseIdx;
      return `<button type="button" class="ly-bib-item ${isAct ? "active" : ""}" onclick="projectLyricsBibleMatch(${idx})">
        <div class="ly-bib-ref">📖 ${esc(m.ref)} · ${esc(ver)}</div>
        <div class="ly-bib-txt">${esc(m.text)}</div>
      </button>`;
    }).join("");
  };

  function projectLyricsBibleAt(bookIdx, chapIdx, verseIdx) {
    const bib = getActiveBibleObj();
    if (!bib || !bib.books || !bib.books[bookIdx]) return;
    const book = bib.books[bookIdx];
    const vs = extractBibleVerses(book, chapIdx);
    if (!vs[verseIdx]) return;
    const chNum = extractChapterNumber(book, chapIdx);
    const ver = getActiveBibleVersionLabel();
    const ref = `${book.name || book.n} ${chNum}:${vs[verseIdx].num} (${ver})`;
    lyBibleCurrentPos = { bookIdx, chapIdx, verseIdx };

    patchState({
      live: true,
      blackout: false,
      clearText: false,
      showLogo: false,
      quickSlide: { active: true, title: ref, text: vs[verseIdx].text }
    });
    const nav = document.getElementById("lyBibNavBar");
    const lbl = document.getElementById("lyBibActiveRef");
    if (nav) nav.style.display = "flex";
    if (lbl) lbl.textContent = "● " + ref;
    searchLyricsBible(document.getElementById("lyBibQuery")?.value || "");
    toast("📖 Proyectando " + ref);
  }

  window.projectLyricsBibleMatch = idx => {
    const m = lyBibleMatches[idx];
    if (m) projectLyricsBibleAt(m.bookIdx, m.chapIdx, m.verseIdx);
  };
  window.projectFirstLyricsBibleMatch = () => {
    if (lyBibleMatches.length) window.projectLyricsBibleMatch(0);
  };
  window.stepLyricsBibleVerse = delta => {
    if (!lyBibleCurrentPos) return;
    const bib = getActiveBibleObj();
    if (!bib || !bib.books) return;
    const book = bib.books[lyBibleCurrentPos.bookIdx];
    const vs = extractBibleVerses(book, lyBibleCurrentPos.chapIdx);
    const nextV = lyBibleCurrentPos.verseIdx + delta;
    if (nextV >= 0 && nextV < vs.length) {
      projectLyricsBibleAt(lyBibleCurrentPos.bookIdx, lyBibleCurrentPos.chapIdx, nextV);
    } else {
      toast(delta > 0 ? "Fin del capítulo" : "Inicio del capítulo");
    }
  };
  window.clearLyricsBibleVerse = () => {
    lyBibleCurrentPos = null;
    const nav = document.getElementById("lyBibNavBar");
    if (nav) nav.style.display = "none";
    patchState({ quickSlide: { active: false, title: "", text: "" } });
    toast("Versículo quitado de pantalla");
  };

  async function importSongFileList(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const added = [];
    for (const file of files) {
      try {
        added.push(...LY.parseImportedSongFile(await file.text(), file.name));
      } catch (_) {
        toast("Error leyendo " + file.name, true);
      }
    }
    const ids = new Set(lib.songs.map(song => song.id));
    for (const song of added) {
      while (!song.id || ids.has(song.id)) {
        song.id = "song-" + Date.now() + "-" + Math.random().toString(36).slice(2);
      }
      ids.add(song.id);
    }
    if (!added.length || !await saveLib([...lib.songs, ...added])) return;
    if (!st.live) patchState({ songId: added[added.length - 1].id, slideIndex: 0 });
    else render();
    toast(`✓ ${added.length} canción(es) importada(s) en lote`);
  }

  window.importFiles = async input => {
    const files = Array.from(input.files || []);
    input.value = "";
    await importSongFileList(files);
  };

  // Arrastrar y soltar en lote sobre la lista de canciones
  (function bindSongsDropZone() {
    const pane = document.getElementById("leftSongsPane");
    if (!pane) return;
    pane.addEventListener("dragover", e => {
      e.preventDefault();
      pane.classList.add("songs-drop-active");
    });
    pane.addEventListener("dragleave", () => pane.classList.remove("songs-drop-active"));
    pane.addEventListener("drop", async e => {
      e.preventDefault();
      pane.classList.remove("songs-drop-active");
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        await importSongFileList(e.dataTransfer.files);
      }
    });
  })();
  window.exportLibrary = () => {
    const blob = new Blob([JSON.stringify({ schemaVersion: 2, songs: lib.songs || [] }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "jvera-cancionero.json";
    a.click();
    URL.revokeObjectURL(a.href);
    toast("💾 Cancionero exportado");
  };

  window.submitPin = async () => {
    pin = (document.getElementById("pinInp").value || "").trim();
    const r = await api("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin })
    }).catch(() => null);
    if (r && r.ok) {
      try { sessionStorage.setItem("jvera_lyrics_pin", pin); } catch (_) {}
      document.getElementById("pinModal").classList.remove("open");
      boot();
    } else {
      document.getElementById("pinErr").textContent = r && r.status === 429 ? "Demasiados intentos. Espera 60s." : "PIN incorrecto.";
    }
  };

  // ATAJOS DE TECLADO EN VIVO
  window.addEventListener("keydown", e => {
    const tag = (e.target && e.target.tagName) || "";
    if (e.key === "Escape") { resolveLyricsConfirm(false); closeEditor(); closeQuickModal(); closeScreensModal(); closeKeysModal(); closeGuideModal(); return; }
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey ||
        document.querySelector(".modal-bg.open") || e.target?.isContentEditable ||
        tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (tag === "BUTTON" && (e.key === "Enter" || e.key === " ")) return;
    if (e.repeat && !e.key.startsWith("Arrow")) { e.preventDefault(); return; }
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); step(-1); }
    else if (e.key === "PageDown") { e.preventDefault(); stepSong(1); }
    else if (e.key === "PageUp") { e.preventDefault(); stepSong(-1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleAir(); }
    else if (e.key === "b" || e.key === "B") { e.preventDefault(); toggleBlackout(); }
    else if (e.key === "c" || e.key === "C") { e.preventDefault(); toggleClear(); }
    else if (e.key === "l" || e.key === "L") { e.preventDefault(); toggleLogo(); }
    else if (/^[1-9]$/.test(e.key)) {
      const s = curSong();
      const idx = Number(e.key) - 1;
      if (s && idx < (s.slides || []).length) { e.preventDefault(); window.__sl(idx, true); }
    }
  });

  function setConnectedUi(online) {
    const bar = document.getElementById("connLostBar");
    if (bar) bar.style.display = online ? "none" : "block";
  }

  async function reloadLibraryFromServer() {
    const request = ++libraryRequest;
    const lr = await api("/api/lyrics/library").then(r => r.ok ? r.json() : null).catch(() => null);
    if (request === libraryRequest && lr && Array.isArray(lr.songs) &&
        !(savingLibrary && lr.libraryRevision < lib.libraryRevision)) {
      libraryReady = true;
      lib = lr;
      render();
    }
  }

  function connectSse(reconnecting = false) {
    clearTimeout(sseReconnectTimer);
    if (activeEventSource) { try { activeEventSource.close(); } catch (_) {} activeEventSource = null; }
    const es = new EventSource(pinQ("/events"));
    activeEventSource = es;
    es.onopen = () => {
      setConnectedUi(true);
      if (reconnecting || !libraryReady) {
        reloadLibraryFromServer();
        refreshMedia();
      }
    };
    es.addEventListener("auth_revoked", () => {
      if (isLocalHost) return;
      pin = "";
      try { sessionStorage.removeItem("jvera_lyrics_pin"); } catch (_) {}
      try { es.close(); } catch (_) {}
      document.getElementById("pinErr").textContent = "Sesión cerrada por seguridad (PIN o Wi-Fi actualizado).";
      document.getElementById("pinModal").classList.add("open");
    });
    es.addEventListener("library", () => {
      reloadLibraryFromServer();
    });
    es.addEventListener("lyrics", ev => {
      setConnectedUi(true);
      if (inFlightSaves > 0 || saveDebounceTimer) return;
      try {
        const prevLibRev = st && st.libraryRevision;
        st = JSON.parse(ev.data);
        if (st.serverNowMs) serverOffsetMs = Number(st.serverNowMs) - Date.now();
        if (prevLibRev && st.libraryRevision && st.libraryRevision !== prevLibRev) {
          reloadLibraryFromServer();
        }
        render();
      } catch (_) {}
    });
    es.onerror = () => {
      setConnectedUi(false);
      es.close();
      if (activeEventSource === es) activeEventSource = null;
      sseReconnectTimer = setTimeout(() => connectSse(true), 3500);
    };
  }

  async function boot() {
    const [lr, sr] = await Promise.all([
      api("/api/lyrics/library").then(r => r.ok ? r.json() : null).catch(() => null),
      api("/api/lyrics/state").then(r => r.ok ? r.json() : null).catch(() => null)
    ]);
    setConnectedUi(Boolean(lr || sr));
    libraryReady = Array.isArray(lr?.songs);
    if (libraryReady) lib = lr;
    if (sr) {
      st = sr;
      if (st.serverNowMs) serverOffsetMs = Number(st.serverNowMs) - Date.now();
    }
    await Promise.all([refreshMedia(), refreshObsAndMonitors(), refreshServerInfoAndModal()]);
    if (!document.body.className.includes("ly-mob-")) {
      document.body.classList.add("ly-mob-slides");
    }
    render();
    tickStudioTimer();
    connectSse();
  }

  loadPin();
  api("/api/auth-check").then(r => {
    if (r.status === 401 || r.status === 429) document.getElementById("pinModal").classList.add("open");
    else boot();
  }).catch(() => boot());
})();
