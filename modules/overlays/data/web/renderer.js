/* ==========================================================================
   JVERA Overlays Studio — Motor de Renderizado Compartido (v1.0.0 Pro)
   - Fidelidad 1:1 entre /stage (OBS), /studio (lienzo) y galeria de 180 plantillas
   - Sanitizacion estricta de customCss (0% riesgo XSS / inyeccion HTML)
   - Motor de diffing por item (computeItemRenderKey) + patchLiveNodes sin
     parpadeos ni reinicio del Ticker en cada segundo o evento SSE
   ========================================================================== */

(function (global) {
  "use strict";

  const SURFACES = [
    { id: "satin-grad",      name: "Satinado Broadcast (Recomendado)" },
    { id: "matte",           name: "Mate Estudio" },
    { id: "frosted-grain",   name: "Acrílico Texturizado (Frosted)" },
    { id: "luminous-edge",   name: "Borde Luminoso (Adoración)" },
    { id: "solid-tv",        name: "Sólido TV (Alto Contraste)" },
    { id: "outline-minimal", name: "Contorno Minimalista" }
  ];

  function hexToRgba(hex, opacityPct) {
    const clean = String(hex || "#0F172A").replace("#", "").trim();
    let r = 15, g = 23, b = 42;
    if (clean.length === 3) {
      r = parseInt(clean[0] + clean[0], 16);
      g = parseInt(clean[1] + clean[1], 16);
      b = parseInt(clean[2] + clean[2], 16);
    } else if (clean.length === 6) {
      r = parseInt(clean.slice(0, 2), 16);
      g = parseInt(clean.slice(2, 4), 16);
      b = parseInt(clean.slice(4, 6), 16);
    }
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) { r = 15; g = 23; b = 42; }
    const a = Math.max(0, Math.min(1, Number(opacityPct ?? 92) / 100));
    return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
  }

  function escHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeCssColor(val, fallback) {
    const s = String(val || "").trim();
    if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
    if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*(0|1|0?\.\d+))?\s*\)$/.test(s)) return s;
    return fallback;
  }

  function sanitizeFontName(val) {
    return String(val || "Inter").replace(/[^a-zA-Z0-9 _\-]/g, "").trim() || "Inter";
  }

  function activeLanPin() {
    try {
      if (typeof window !== "undefined" && window.location && window.location.search) {
        const qp = new URLSearchParams(window.location.search).get("pin");
        if (qp) return qp.trim();
      }
      if (typeof sessionStorage !== "undefined") {
        return (sessionStorage.getItem("jvera_lan_pin") || "").trim();
      }
    } catch (_) {}
    return "";
  }

  function sanitizeAssetUrl(url) {
    const s = String(url || "").trim();
    if (!s || /["'()<>\r\n\\]/.test(s)) return "";
    if (/^\/assets\/[a-zA-Z0-9._-]+(\?pin=[0-9A-Za-z._-]+)?$/.test(s)) {
      if (!s.includes("pin=")) {
        const p = activeLanPin();
        if (p && /^[0-9A-Za-z._-]+$/.test(p)) return s + "?pin=" + encodeURIComponent(p);
      }
      return s;
    }
    if (s === "./favicon.png" || /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(s)) {
      return s;
    }
    return "";
  }

  // Sanitiza declaraciones CSS personalizadas de forma estricta (anti-XSS y anti-exfiltración)
  function sanitizeCustomCss(rawCss) {
    if (!rawCss || typeof rawCss !== "string") return "";
    const cleaned = rawCss
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/[<>"{}]/g, "");

    const safeDecls = [];
    const parts = cleaned.split(";");
    for (const part of parts) {
      const idx = part.indexOf(":");
      if (idx <= 0) continue;
      const prop = part.slice(0, idx).trim().toLowerCase();
      const val = part.slice(idx + 1).trim();
      if (!/^[a-z-]{2,40}$/.test(prop)) continue;
      if (!val || val.length > 160) continue;
      if (/backdrop-filter|behavior|-moz-binding/i.test(prop)) continue;
      // Rechazar la declaración entera si contiene escapes (\), esquemas externos, url(), image-set(), expression() o @
      if (/[\\@]|https?:|data:|javascript:|url\s*\(|image-set\s*\(|expression\s*\(|onerror|onload/i.test(val)) continue;
      // Si usa funciones CSS "(", permitir solo funciones visuales seguras (rgb/rgba/hsl/gradient/calc/drop-shadow/var)
      const fnMatches = val.match(/[a-z0-9_-]+\s*\(/gi);
      if (fnMatches) {
        const allowedFns = /^(rgb|rgba|hsl|hsla|linear-gradient|radial-gradient|calc|drop-shadow|var)\s*\($/i;
        if (!fnMatches.every(fn => allowedFns.test(fn))) continue;
      }
      safeDecls.push(`${prop}: ${val}`);
    }
    return safeDecls.join("; ");
  }

  function syncScopedCustomCss(items, styleElementId) {
    if (typeof document === "undefined") return;
    const id = styleElementId || "jvera-scoped-custom-css";
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement("style");
      el.id = id;
      document.head.appendChild(el);
    }
    const rules = [];
    for (const it of (items || [])) {
      const safe = sanitizeCustomCss(it && it.style && it.style.customCss);
      if (safe && it.id) {
        const safeId = String(it.id).replace(/[^a-zA-Z0-9_-]/g, "");
        if (safeId) {
          rules.push(`[data-jv-id="${safeId}"] .jv-card { ${safe}; }`);
        }
      }
    }
    const cssText = rules.join("\n");
    if (el.textContent !== cssText) {
      el.textContent = cssText;
    }
  }

  function resolveSurfaceClass(st) {
    const valid = SURFACES.map(s => s.id);
    if (st && st.surface && valid.includes(st.surface)) {
      return "surf-" + st.surface;
    }
    // Migracion automatica de estados v0.2-prototipo con blur
    if (st && Number(st.blur || 0) >= 18) return "surf-frosted-grain";
    if (st && Number(st.blur || 0) === 0) return "surf-solid-tv";
    return "surf-satin-grad";
  }

  let serverClockOffsetMs = 0;

  function setServerClockOffsetMs(offsetMs) {
    if (typeof offsetMs === "number" && Number.isFinite(offsetMs)) {
      serverClockOffsetMs = offsetMs;
    }
  }

  function syncedNowMs() {
    return Date.now() + serverClockOffsetMs;
  }

  function computeRemainingSec(content) {
    const c = content || {};
    if (c.countdownMode === "targetTime" && c.targetTimeHHMM) {
      const m = String(c.targetTimeHHMM).trim().match(/^(\d{1,2}):(\d{2})$/);
      if (m) {
        const hh = Math.max(0, Math.min(23, parseInt(m[1], 10)));
        const mm = Math.max(0, Math.min(59, parseInt(m[2], 10)));
        const now = new Date(syncedNowMs());
        const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
        // Soporte vigilias de medianoche (ej. 23:55 contando hacia 00:00)
        if (target.getTime() <= now.getTime() && (now.getTime() - target.getTime()) > 6 * 3600 * 1000) {
          target.setDate(target.getDate() + 1);
        }
        return Math.max(0, Math.ceil((target.getTime() - now.getTime()) / 1000));
      }
    }
    const dur = Math.max(1, Number(c.durationSec ?? 300));
    if (c.running && Number(c.targetEpochMs) > 0) {
      return Math.max(0, Math.ceil((Number(c.targetEpochMs) - syncedNowMs()) / 1000));
    }
    if (typeof c.pausedRemainingSec === "number") {
      return Math.max(0, Math.min(dur * 2, Math.floor(c.pausedRemainingSec)));
    }
    return dur;
  }

  function formatMMSS(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = n => String(n).padStart(2, "0");
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function formatCurrentClock(clockFormat, showSeconds) {
    const d = new Date(syncedNowMs());
    const pad = n => String(n).padStart(2, "0");
    const mins = pad(d.getMinutes());
    const secs = showSeconds ? `:${pad(d.getSeconds())}` : "";
    if (clockFormat === "12h") {
      const h24 = d.getHours();
      const suffix = h24 >= 12 ? "PM" : "AM";
      const h12 = (h24 % 12) || 12;
      return `${h12}:${mins}${secs} ${suffix}`;
    }
    return `${pad(d.getHours())}:${mins}${secs}`;
  }

  // Divide versículos largos o rangos multiversículo en páginas legibles en móvil (>=28px)
  function splitVersePages(verseText, maxChars) {
    const text = String(verseText || "").trim();
    const limit = Math.max(90, Number(maxChars || 185));
    if (!text || text.length <= limit) return [text];

    const pages = [];
    let rest = text;
    while (rest.length > limit) {
      let cut = -1;
      // Preferir cortes naturales: salto de linea, punto, punto y coma, dos puntos, coma, espacio
      const windowStr = rest.slice(0, limit + 1);
      for (const sep of ["\n", ". ", "; ", ": ", "! ", "? ", ", "]) {
        const idx = windowStr.lastIndexOf(sep);
        if (idx >= Math.floor(limit * 0.45)) {
          cut = idx + sep.length;
          break;
        }
      }
      if (cut < 0) {
        const sp = windowStr.lastIndexOf(" ");
        cut = sp >= Math.floor(limit * 0.4) ? sp + 1 : limit;
      }
      pages.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) pages.push(rest);
    return pages.length ? pages : [text];
  }

  function resolveVerseDisplay(content) {
    const c = content || {};
    const rawVerse = String(c.verse || "");
    if (c.paginateLong) {
      const pages = splitVersePages(rawVerse, c.maxCharsPerPage || 185);
      const totalPages = pages.length;
      const idx = Math.max(0, Math.min(totalPages - 1, Number(c.pageIndex || 0)));
      return { text: pages[idx], pageIndex: idx, totalPages };
    }
    return { text: rawVerse, pageIndex: 0, totalPages: 1 };
  }

  function computeTickerDurationSec(lines, content) {
    const c = content || {};
    const pxPerSec = Number(c.speedPxPerSec || 0);
    if (pxPerSec > 0) {
      const chars = lines.reduce((acc, s) => acc + s.length + 5, 0);
      const estWidthPx = Math.max(700, chars * 14.5);
      return Math.max(6, Math.min(180, Math.round(estWidthPx / Math.max(30, Math.min(200, pxPerSec)))));
    }
    return Math.max(8, Number(c.speedSec ?? 28));
  }

  // Calcula la coordenada X (%) exacta para centrar horizontalmente en 1920px segun maxWidth y escala
  function computeCenteredX(item) {
    const tr = (item && item.transform) || {};
    const mw = Math.max(160, Math.min(1920, Number(tr.maxWidth || 820)));
    const sc = Math.max(0.2, Math.min(2.5, Number(tr.scale ?? 100) / 100));
    const wPct = ((mw * sc) / 1920) * 100;
    return Number(Math.max(0, (100 - wPct) / 2).toFixed(2));
  }

  // Auto-Fit tipografico inteligente: evita que versiculos largos (ej. Ester 8:9 o rangos) se salgan de 1080p
  function computeAutoFitVerseScale(verseText) {
    const len = String(verseText || "").trim().length;
    if (len <= 165) return 1.0;
    if (len <= 245) return 0.86;
    if (len <= 340) return 0.74;
    if (len <= 470) return 0.64;
    return 0.55;
  }

  // Construye variables CSS seguras (NUNCA inyecta customCss sin sanitizar aqui)
  function buildCardCssVars(item) {
    const st = item.style || {};
    const tr = item.transform || {};
    const anim = item.animation || {};
    const tShadow = st.textShadow ? "0 3px 14px rgba(0,0,0,0.68)" : "none";
    const maxw = tr.maxWidth ? `${Math.max(160, Math.min(1920, Number(tr.maxWidth)))}px` : "auto";
    const align = ["left", "center", "right"].includes(st.align) ? st.align : "left";
    const autoFit = item.service === "scripture"
      ? computeAutoFitVerseScale(resolveVerseDisplay(item.content).text)
      : 1.0;

    const vars = [
      `--jv-primary:${sanitizeCssColor(st.primary, "#2563EB")}`,
      `--jv-accent:${sanitizeCssColor(st.accent, "#F59E0B")}`,
      `--jv-bg-rgba:${hexToRgba(st.bg || "#0F172A", st.bgOpacity ?? 92)}`,
      `--jv-text:${sanitizeCssColor(st.text, "#F8FAFC")}`,
      `--jv-muted:${sanitizeCssColor(st.textMuted, "#CBD5E1")}`,
      `--jv-border:${sanitizeCssColor(st.borderColor, "#3B82F6")}`,
      `--jv-bw:${Math.max(0, Math.min(12, Number(st.borderWidth ?? 1)))}px`,
      `--jv-radius:${Math.max(0, Math.min(999, Number(st.radius ?? 14)))}px`,
      `--jv-shadow:${(Math.max(0, Math.min(100, Number(st.shadow ?? 65))) / 100).toFixed(2)}`,
      `--jv-pad:${Math.max(4, Math.min(64, Number(st.padding ?? 20)))}px`,
      `--jv-align:${align}`,
      `--jv-font:'${sanitizeFontName(st.fontFamily)}'`,
      `--jv-tsize:${Math.max(14, Math.min(180, Number(st.titleSize ?? 36)))}px`,
      `--jv-ssize:${Math.max(12, Math.min(72, Number(st.subtitleSize ?? 22)))}px`,
      `--jv-fw:${Math.max(300, Math.min(900, Number(st.fontWeight ?? 800)))}`,
      `--jv-ls:${Math.max(-2, Math.min(14, Number(st.letterSpacing ?? 0)))}px`,
      `--jv-lh:${Math.max(0.9, Math.min(2.2, Number(st.lineHeight ?? 1.25)))}`,
      `--jv-uc:${st.uppercase ? "uppercase" : "none"}`,
      `--jv-tshadow:${tShadow}`,
      `--jv-maxw:${maxw}`,
      `--jv-autofit:${autoFit.toFixed(2)}`,
      `--jv-dur:${Math.max(150, Math.min(2000, Number(anim.durationMs ?? 520)))}ms`
    ];
    if (item.service === "countdown") {
      const cc = item.content || {};
      const logoSz = Math.max(48, Math.min(260, Number(cc.logoSize ?? 120)));
      const bgImgOp = (Math.max(5, Math.min(90, Number(cc.bgImageOpacity ?? 35))) / 100).toFixed(2);
      vars.push(
        `--jv-cd-logo-size:${logoSz}px`,
        `--jv-cd-bgimg-op:${bgImgOp}`
      );
    }
    if (item.service === "giving") {
      const gc = item.content || {};
      const qrSize = Math.max(110, Math.min(420, Number(gc.qrSize ?? 220)));
      const qrPad = Math.max(6, Math.min(28, Number(gc.qrPadding ?? 12)));
      const qrRad = Math.max(0, Math.min(28, Number(gc.qrRadius ?? 14)));
      const qrBg = sanitizeCssColor(gc.qrBgColor, "#FFFFFF");
      vars.push(
        `--jv-qr-size:${qrSize}px`,
        `--jv-qr-pad:${qrPad}px`,
        `--jv-qr-radius:${qrRad}px`,
        `--jv-qr-bg:${qrBg}`
      );
    }
    return vars.join(";").replace(/"/g, "'");
  }

  function isFullscreenCountdownItem(item, userTemplates) {
    if (!item || item.service !== "countdown") return false;
    const tpl = global.JVERA_CATALOG.getTemplateById(item.templateId, item.service, userTemplates);
    return Boolean(tpl && String(tpl.variant || "").startsWith("cd-fs-"));
  }

  // Llave determinista para diffing real: si no cambia, NO reconstruimos el DOM
  function computeItemRenderKey(item, brand, userTemplates) {
    const tr = item.transform || {};
    const st = Object.assign({}, item.style || {});
    delete st.customCss; // customCss va en <style> scoped
    const tpl = global.JVERA_CATALOG.getTemplateById(item.templateId, item.service, userTemplates);
    return JSON.stringify({
      s: item.service,
      t: item.templateId,
      v: tpl ? tpl.variant : "",
      m: tpl ? tpl.motif : "",
      c: item.content || {},
      st,
      mw: tr.maxWidth || 0,
      dur: (item.animation && item.animation.durationMs) || 520,
      logo: (brand && brand.logoUrl) || "",
      church: (brand && brand.churchName) || ""
    });
  }

  function sanitizeCssToken(val, fallback) {
    const s = String(val || "").trim().toLowerCase();
    return /^[a-z0-9-]+$/.test(s) ? s : (fallback || "");
  }

  function renderInnerCardHtml(item, brand, rotateIdx, userTemplates) {
    const tpl = global.JVERA_CATALOG.getTemplateById(item.templateId, item.service, userTemplates);
    const variant = sanitizeCssToken(tpl ? tpl.variant : "", "");
    const motif = sanitizeCssToken(tpl ? tpl.motif : "accent-bar", "accent-bar");
    const c = item.content || {};
    const st = item.style || {};
    const alignClass = `align-${["left", "center", "right"].includes(st.align) ? st.align : "left"}`;
    const surfClass = resolveSurfaceClass(st);
    const cls = escHtml(`jv-card ${surfClass} var-${variant} motif-${motif} ${alignClass}`);
    const styleAttr = buildCardCssVars(item);
    const logoSrc = sanitizeAssetUrl(c.imageUrl || c.logoUrl || (brand && brand.logoUrl) || "");

    // ========================================================================
    // 1. LOWER THIRD (12 geometrias reales)
    // ========================================================================
    if (item.service === "lower_third") {
      if (variant === "lt-news-split") {
        return `<div class="${cls}" style="${styleAttr}">
          ${c.kicker ? `<div class="jv-lt-kbar jv-layer-anchor">${escHtml(c.kicker)}</div>` : ""}
          <div class="jv-lt-inner">
            <div class="jv-title jv-layer-title">${escHtml(c.title || "Nombre del Predicador")}</div>
            ${c.subtitle ? `<div class="jv-sub jv-layer-sub">${escHtml(c.subtitle)}</div>` : ""}
          </div>
        </div>`;
      }
      if (variant === "lt-double-ribbon") {
        return `<div class="${cls}" style="${styleAttr}">
          <div><div class="jv-r1 jv-layer-anchor"><div class="jv-title jv-layer-title">${escHtml(c.title || "Nombre")}</div></div></div>
          ${c.subtitle ? `<div><div class="jv-r2 jv-layer-sub"><div class="jv-sub" style="margin:0;">${escHtml(c.subtitle)}</div></div></div>` : ""}
        </div>`;
      }
      if (variant === "lt-monogram-badge") {
        const initials = String(c.title || "JV").split(/\s+/).filter(Boolean).map(w => w[0]).join("").slice(0, 2).toUpperCase();
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-lt-row">
            <div class="jv-lt-avatar jv-layer-anchor">${logoSrc ? `<img src="${escHtml(logoSrc)}" alt="">` : escHtml(initials)}</div>
            <div class="jv-lt-body">
              ${c.kicker ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.kicker)}</div>` : ""}
              <div class="jv-title jv-layer-title">${escHtml(c.title || "Predicador")}</div>
              ${c.subtitle ? `<div class="jv-sub jv-layer-sub">${escHtml(c.subtitle)}</div>` : ""}
            </div>
          </div>
        </div>`;
      }
      if (variant === "lt-stacked-arch") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-lt-row">
            <div class="jv-lt-block jv-layer-anchor"></div>
            <div class="jv-lt-sep"></div>
            <div class="jv-lt-body">
              ${c.kicker ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.kicker)}</div>` : ""}
              <div class="jv-title jv-layer-title">${escHtml(c.title || "Predicador")}</div>
              ${c.subtitle ? `<div class="jv-sub jv-layer-sub">${escHtml(c.subtitle)}</div>` : ""}
            </div>
          </div>
        </div>`;
      }
      if (variant === "lt-floating-pill") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-lt-row">
            <div class="jv-dot-ind jv-layer-anchor"></div>
            <div class="jv-lt-body">
              <div class="jv-title jv-layer-title">${escHtml(c.title || "Predicador")}</div>
              ${c.subtitle ? `<div class="jv-sub jv-layer-sub">${escHtml(c.subtitle)}</div>` : ""}
            </div>
          </div>
        </div>`;
      }
      if (variant === "lt-editorial-serif") {
        return `<div class="${cls}" style="${styleAttr}">
          ${c.kicker ? `<div class="jv-ed-krow jv-layer-kicker"><span class="jv-ed-line"></span><span class="jv-kicker" style="margin:0;">${escHtml(c.kicker)}</span></div>` : ""}
          <div class="jv-title jv-layer-title">${escHtml(c.title || "Nombre del Predicador")}</div>
          <div class="jv-ed-rule jv-layer-anchor"></div>
          ${c.subtitle ? `<div class="jv-sub jv-layer-sub" style="margin:0;">${escHtml(c.subtitle)}</div>` : ""}
        </div>`;
      }
      if (variant === "lt-corner-brackets") {
        return `<div class="${cls}" style="${styleAttr}">
          <span class="jv-cb-tl"></span><span class="jv-cb-tr"></span><span class="jv-cb-bl"></span><span class="jv-cb-br"></span>
          ${c.kicker ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.kicker)}</div>` : ""}
          <div class="jv-title jv-layer-title">${escHtml(c.title || "Predicador")}</div>
          ${c.subtitle ? `<div class="jv-sub jv-layer-sub">${escHtml(c.subtitle)}</div>` : ""}
        </div>`;
      }
      if (variant === "lt-top-bar") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-tb-head">
            ${c.kicker ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.kicker)}</div>` : ""}
            <div class="jv-title jv-layer-title">${escHtml(c.title || "Predicador")}</div>
          </div>
          ${c.subtitle ? `<div class="jv-tb-foot jv-layer-sub"><div class="jv-sub" style="margin:0;">${escHtml(c.subtitle)}</div></div>` : ""}
        </div>`;
      }
      if (variant === "lt-cinema-wide") {
        return `<div class="${cls}" style="${styleAttr}">
          ${c.kicker ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.kicker)}</div>` : ""}
          <div class="jv-title jv-layer-title">${escHtml(c.title || "Predicador")}</div>
          <div class="jv-cw-divider jv-layer-anchor"></div>
          ${c.subtitle ? `<div class="jv-sub jv-layer-sub" style="margin:0;">${escHtml(c.subtitle)}</div>` : ""}
        </div>`;
      }
      if (variant === "lt-split-tag") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-st-flex">
            <div class="jv-st-left jv-layer-anchor">${escHtml(c.kicker || "MENSAJE")}</div>
            <div class="jv-st-right">
              <div class="jv-title jv-layer-title">${escHtml(c.title || "Predicador")}</div>
              ${c.subtitle ? `<div class="jv-sub jv-layer-sub">${escHtml(c.subtitle)}</div>` : ""}
            </div>
          </div>
        </div>`;
      }
      return `<div class="${cls}" style="${styleAttr}">
        ${c.kicker ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.kicker)}</div>` : ""}
        <div class="jv-title jv-layer-title">${escHtml(c.title || "Nombre del Predicador")}</div>
        ${c.subtitle ? `<div class="jv-sub jv-layer-sub">${escHtml(c.subtitle)}</div>` : ""}
      </div>`;
    }

    // ========================================================================
    // 2. SCRIPTURE / VERSICULOS (10 geometrias reales)
    // ========================================================================
    if (item.service === "scripture") {
      const disp = resolveVerseDisplay(c);
      const pagePill = disp.totalPages > 1 ? `<span class="jv-sc-page">${disp.pageIndex + 1}/${disp.totalPages}</span>` : "";
      const refHtml = `<div class="jv-sc-ref jv-layer-kicker">${escHtml(c.reference || "Salmos 23:1")}${c.version ? `<span class="jv-sc-ver">${escHtml(c.version)}</span>` : ""}${pagePill}</div>`;
      const verseHtml = `<div class="jv-sc-verse jv-layer-title">${escHtml(disp.text)}</div>`;

      if (variant === "sc-bottom-wide") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-sc-orn jv-layer-kicker">
            <span class="jv-sc-orn-line"></span>
            ${refHtml}
            <span class="jv-sc-orn-line r"></span>
          </div>
          ${verseHtml}
        </div>`;
      }
      if (variant === "sc-center-card") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-sc-diamond jv-layer-anchor"></div>
          ${verseHtml}
          <div class="jv-sc-foot-pill jv-layer-sub">
            <span class="jv-sc-ref" style="margin:0;">${escHtml(c.reference || "Salmos 23:1")}${c.version ? `<span class="jv-sc-ver">${escHtml(c.version)}</span>` : ""}${pagePill}</span>
          </div>
        </div>`;
      }
      if (variant === "sc-side-ref" || variant === "sc-split-vertical") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-sc-flex">
            <div class="jv-sc-refbox jv-layer-anchor">
              <div style="font-size:var(--jv-ssize,23px);font-weight:800;line-height:1.15;">${escHtml(c.reference || "Salmos 23:1")}</div>
              ${c.version ? `<div style="font-size:15px;opacity:0.88;margin-top:6px;letter-spacing:1.2px;font-weight:700;">${escHtml(c.version)}${disp.totalPages > 1 ? ` · ${disp.pageIndex + 1}/${disp.totalPages}` : ""}</div>` : ""}
            </div>
            <div class="jv-sc-verse jv-layer-title" style="margin:0;">${escHtml(disp.text)}</div>
          </div>
        </div>`;
      }
      if (variant === "sc-ribbon-hdr") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-sc-hdrbar jv-layer-anchor">
            <strong>📖 ${escHtml(c.reference || "Salmos 23:1")}</strong>
            <span style="display:inline-flex;align-items:center;gap:6px;">
              ${c.version ? `<span class="jv-sc-ver" style="background:rgba(255,255,255,0.2);border-color:rgba(255,255,255,0.4);color:#fff;">${escHtml(c.version)}</span>` : ""}
              ${pagePill}
            </span>
          </div>
          <div class="jv-sc-body"><div class="jv-sc-verse jv-layer-title" style="margin:0;">${escHtml(disp.text)}</div></div>
        </div>`;
      }
      if (variant === "sc-editorial-quote") {
        return `<div class="${cls}" style="${styleAttr}">
          <span class="jv-qmark jv-layer-anchor">“</span>
          ${verseHtml}
          <div class="jv-sc-sig jv-layer-sub"><span class="jv-sc-sig-dash"></span>${refHtml}</div>
        </div>`;
      }
      if (variant === "sc-parchment") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-sc-parch-head jv-layer-kicker">
            <span class="jv-sc-parch-rule"></span>
            ${refHtml}
            <span class="jv-sc-parch-rule"></span>
          </div>
          ${verseHtml}
        </div>`;
      }
      if (variant === "sc-fullscreen-focus") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-sc-fs-rule jv-layer-anchor"></div>
          ${verseHtml}
          <div class="jv-sc-fs-rule jv-layer-anchor"></div>
          <div style="margin-top:8px;">${refHtml}</div>
        </div>`;
      }
      return `<div class="${cls}" style="${styleAttr}">
        ${refHtml}
        ${verseHtml}
      </div>`;
    }

    // ========================================================================
    // 3. COUNTDOWN / CUENTA REGRESIVA (15 compactas + 15 Pantalla Completa 1920x1080)
    // ========================================================================
    if (item.service === "countdown") {
      const rem = computeRemainingSec(c);
      const total = Math.max(1, Number(c.durationSec ?? 300));
      const pct = Math.max(0, Math.min(100, (rem / total) * 100));
      const finished = rem <= 0;
      const timeStr = finished ? (c.finishText || "¡YA COMENZAMOS!") : formatMMSS(rem);
      const mins = String(Math.floor(rem / 60)).padStart(2, "0");
      const secs = String(rem % 60).padStart(2, "0");
      const showCdLogo = c.showLogo !== false;
      const cdLogoSrc = showCdLogo ? sanitizeAssetUrl(c.logoUrl || (brand && brand.logoUrl) || "") : "";
      const churchTitle = (brand && brand.churchName) ? String(brand.churchName).trim() : "";
      const cdBgImg = sanitizeAssetUrl(c.bgImageUrl || "");
      const cdMiniLogoHtml = cdLogoSrc
        ? `<div class="jv-cd-mini-logo-wrap jv-layer-anchor"><img class="jv-cd-mini-logo" src="${escHtml(cdLogoSrc)}" alt="Logo"></div>`
        : "";

      // --- 7 GEOMETRIAS PANTALLA COMPLETA 1920x1080 (cd-fs-*) ---
      if (variant.startsWith("cd-fs-")) {
        const fsCls = `${cls} jv-cd-fs`;
        const bgLayer = cdBgImg
          ? `<div class="jv-cd-fs-bgimg" style="background-image:url('${escHtml(cdBgImg)}');"></div><div class="jv-cd-fs-scrim"></div>`
          : `<div class="jv-cd-fs-glow"></div>`;
        const fsLogoHtml = showCdLogo
          ? (cdLogoSrc
              ? `<div class="jv-cd-fs-brand jv-layer-anchor"><img class="jv-cd-logo" src="${escHtml(cdLogoSrc)}" alt="Logo Iglesia">${churchTitle ? `<span class="jv-cd-fs-church">${escHtml(churchTitle)}</span>` : ""}</div>`
              : (churchTitle ? `<div class="jv-cd-fs-brand jv-layer-anchor"><span class="jv-cd-fs-church-pill">${escHtml(churchTitle)}</span></div>` : ""))
          : "";

        if (variant === "cd-fs-ring") {
          const radius = 166;
          const circ = 2 * Math.PI * radius;
          const dashOff = circ * (1 - pct / 100);
          return `<div class="${fsCls}" style="${styleAttr}" data-jv-circ="${circ.toFixed(2)}">
            ${bgLayer}
            <div class="jv-cd-fs-inner">
              ${fsLogoHtml}
              ${c.heading ? `<div class="jv-kicker jv-cd-fs-kicker jv-layer-kicker">${escHtml(c.heading)}</div>` : ""}
              <div class="jv-cd-ring-wrap jv-cd-fs-ring-wrap jv-layer-title">
                <svg viewBox="0 0 380 380" width="380" height="380">
                  <circle cx="190" cy="190" r="${radius}" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="14"></circle>
                  <circle data-jv-live="cd-ring" cx="190" cy="190" r="${radius}" fill="none" stroke="var(--jv-primary)" stroke-width="14" stroke-linecap="round"
                    stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${dashOff.toFixed(2)}"></circle>
                </svg>
                <div class="jv-cd-ring-val jv-cd-fs-ring-val" data-jv-live="cd-time">${finished ? "EN VIVO" : formatMMSS(rem)}</div>
              </div>
              ${c.subheading ? `<div class="jv-sub jv-cd-fs-sub jv-layer-sub">${escHtml(c.subheading)}</div>` : ""}
            </div>
          </div>`;
        }

        if (variant === "cd-fs-flip") {
          return `<div class="${fsCls}" style="${styleAttr}" data-jv-finished="${finished ? "1" : "0"}">
            ${bgLayer}
            <div class="jv-cd-fs-inner">
              ${fsLogoHtml}
              ${c.heading ? `<div class="jv-kicker jv-cd-fs-kicker jv-layer-kicker">${escHtml(c.heading)}</div>` : ""}
              <div class="jv-layer-title">
                <div class="jv-cd-flip-row jv-cd-fs-flip-row" data-jv-live="cd-flip-row" style="${finished ? "display:none;" : ""}">
                  <div class="jv-cd-box jv-cd-fs-box"><div class="jv-cd-digits" data-jv-live="cd-min" style="font-size:calc(var(--jv-tsize,132px)*0.9);">${mins}</div><div class="jv-cd-box-lbl">MINUTOS</div></div>
                  <span class="jv-cd-colon">:</span>
                  <div class="jv-cd-box jv-cd-fs-box"><div class="jv-cd-digits" data-jv-live="cd-sec" style="font-size:calc(var(--jv-tsize,132px)*0.9);">${secs}</div><div class="jv-cd-box-lbl">SEGUNDOS</div></div>
                </div>
                <div class="jv-cd-digits" data-jv-live="cd-finish-msg" style="font-size:calc(var(--jv-tsize,132px)*0.52);${finished ? "" : "display:none;"}">${escHtml(c.finishText || "¡YA COMENZAMOS!")}</div>
              </div>
              ${c.subheading ? `<div class="jv-sub jv-cd-fs-sub jv-layer-sub">${escHtml(c.subheading)}</div>` : ""}
              <div class="jv-cd-progress-track jv-cd-fs-track"><div class="jv-cd-progress-fill" data-jv-live="cd-bar" style="width:${pct.toFixed(1)}%;"></div></div>
            </div>
          </div>`;
        }

        if (variant === "cd-fs-split") {
          return `<div class="${fsCls}" style="${styleAttr}">
            ${bgLayer}
            <div class="jv-cd-fs-inner jv-cd-fs-split-grid">
              <div class="jv-cd-fs-split-left">
                ${fsLogoHtml}
                ${c.heading ? `<div class="jv-kicker jv-cd-fs-kicker jv-layer-kicker">${escHtml(c.heading)}</div>` : ""}
                <div class="jv-cd-fs-accent-line"></div>
                ${c.subheading ? `<div class="jv-sub jv-cd-fs-sub jv-layer-sub">${escHtml(c.subheading)}</div>` : ""}
              </div>
              <div class="jv-cd-fs-split-right">
                <div class="jv-cd-digits jv-cd-fs-digits jv-layer-title" data-jv-live="cd-time" style="${finished ? "font-size:calc(var(--jv-tsize,144px)*0.48);" : ""}">${escHtml(timeStr)}</div>
                <div class="jv-cd-progress-track jv-cd-fs-track"><div class="jv-cd-progress-fill" data-jv-live="cd-bar" style="width:${pct.toFixed(1)}%;"></div></div>
              </div>
            </div>
          </div>`;
        }

        if (variant === "cd-fs-cathedral") {
          return `<div class="${fsCls}" style="${styleAttr}">
            ${bgLayer}
            <div class="jv-cd-fs-frame"></div>
            <div class="jv-cd-fs-inner">
              ${fsLogoHtml}
              ${c.heading ? `<div class="jv-cd-orn jv-layer-kicker"><span class="jv-cd-orn-bar"></span><span class="jv-kicker jv-cd-fs-kicker" style="margin:0;">${escHtml(c.heading)}</span><span class="jv-cd-orn-bar"></span></div>` : ""}
              <div class="jv-cd-digits jv-cd-fs-digits jv-layer-title" data-jv-live="cd-time" style="${finished ? "font-size:calc(var(--jv-tsize,148px)*0.48);" : ""}">${escHtml(timeStr)}</div>
              <div class="jv-cd-fs-orn-rule"></div>
              ${c.subheading ? `<div class="jv-sub jv-cd-fs-sub jv-layer-sub">${escHtml(c.subheading)}</div>` : ""}
            </div>
          </div>`;
        }

        if (variant === "cd-fs-neon") {
          return `<div class="${fsCls}" style="${styleAttr}">
            ${bgLayer}
            <div class="jv-cd-fs-inner">
              ${fsLogoHtml}
              ${c.heading ? `<div class="jv-cd-fs-pill jv-layer-kicker">${escHtml(c.heading)}</div>` : ""}
              <div class="jv-cd-neon-bar jv-cd-fs-neon-bar jv-layer-anchor"></div>
              <div class="jv-cd-digits jv-cd-fs-digits jv-layer-title" data-jv-live="cd-time" style="${finished ? "font-size:calc(var(--jv-tsize,156px)*0.48);" : ""}">${escHtml(timeStr)}</div>
              <div class="jv-cd-neon-bar jv-cd-fs-neon-bar jv-layer-anchor"></div>
              ${c.subheading ? `<div class="jv-sub jv-cd-fs-sub jv-layer-sub">${escHtml(c.subheading)}</div>` : ""}
              <div class="jv-cd-progress-track jv-cd-fs-track"><div class="jv-cd-progress-fill" data-jv-live="cd-bar" style="width:${pct.toFixed(1)}%;"></div></div>
            </div>
          </div>`;
        }

        if (variant === "cd-fs-editorial") {
          return `<div class="${fsCls}" style="${styleAttr}">
            ${bgLayer}
            <span class="jv-cd-fs-corner tl"></span><span class="jv-cd-fs-corner tr"></span>
            <span class="jv-cd-fs-corner bl"></span><span class="jv-cd-fs-corner br"></span>
            <div class="jv-cd-fs-inner jv-cd-fs-editorial-inner">
              <div class="jv-cd-fs-ed-top">
                ${fsLogoHtml}
                ${c.heading ? `<div class="jv-kicker jv-cd-fs-kicker jv-layer-kicker" style="margin:0;">${escHtml(c.heading)}</div>` : ""}
              </div>
              <div class="jv-cd-digits jv-cd-fs-digits jv-layer-title" data-jv-live="cd-time" style="${finished ? "font-size:calc(var(--jv-tsize,154px)*0.48);" : ""}">${escHtml(timeStr)}</div>
              <div class="jv-cd-fs-ed-foot">
                <div class="jv-cd-progress-track jv-cd-fs-track" style="margin:0 0 18px 0;"><div class="jv-cd-progress-fill" data-jv-live="cd-bar" style="width:${pct.toFixed(1)}%;"></div></div>
                ${c.subheading ? `<div class="jv-sub jv-cd-fs-sub jv-layer-sub" style="margin:0;">${escHtml(c.subheading)}</div>` : ""}
              </div>
            </div>
          </div>`;
        }

        // cd-fs-worship (default fullscreen spotlight)
        return `<div class="${fsCls}" style="${styleAttr}">
          ${bgLayer}
          <div class="jv-cd-fs-inner">
            ${fsLogoHtml}
            ${c.heading ? `<div class="jv-cd-fs-pill jv-layer-kicker">${escHtml(c.heading)}</div>` : ""}
            <div class="jv-cd-digits jv-cd-fs-digits jv-layer-title" data-jv-live="cd-time" style="${finished ? "font-size:calc(var(--jv-tsize,152px)*0.48);" : ""}">${escHtml(timeStr)}</div>
            ${c.subheading ? `<div class="jv-sub jv-cd-fs-sub jv-layer-sub">${escHtml(c.subheading)}</div>` : ""}
            <div class="jv-cd-progress-track jv-cd-fs-track"><div class="jv-cd-progress-fill" data-jv-live="cd-bar" style="width:${pct.toFixed(1)}%;"></div></div>
          </div>
        </div>`;
      }

      if (variant === "cd-flip-cards" || variant === "cd-stacked-labels") {
        return `<div class="${cls}" style="${styleAttr}" data-jv-finished="${finished ? "1" : "0"}">
          ${cdMiniLogoHtml}
          ${c.heading ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.heading)}</div>` : ""}
          <div class="jv-layer-title">
            <div class="jv-cd-flip-row" data-jv-live="cd-flip-row" style="${finished ? "display:none;" : ""}">
              <div class="jv-cd-box"><div class="jv-cd-digits" data-jv-live="cd-min" style="font-size:calc(var(--jv-tsize,84px)*0.82);">${mins}</div><div class="jv-cd-box-lbl">MINUTOS</div></div>
              <span class="jv-cd-colon">:</span>
              <div class="jv-cd-box"><div class="jv-cd-digits" data-jv-live="cd-sec" style="font-size:calc(var(--jv-tsize,84px)*0.82);">${secs}</div><div class="jv-cd-box-lbl">SEGUNDOS</div></div>
            </div>
            <div class="jv-cd-digits" data-jv-live="cd-finish-msg" style="font-size:calc(var(--jv-tsize,84px)*0.56);${finished ? "" : "display:none;"}">${escHtml(c.finishText || "¡YA COMENZAMOS!")}</div>
          </div>
          ${c.subheading ? `<div class="jv-sub jv-layer-sub">${escHtml(c.subheading)}</div>` : ""}
        </div>`;
      }
      if (variant === "cd-progress-ring") {
        const radius = 112;
        const circ = 2 * Math.PI * radius;
        const dashOff = circ * (1 - pct / 100);
        return `<div class="${cls}" style="${styleAttr}" data-jv-circ="${circ.toFixed(2)}">
          ${cdMiniLogoHtml}
          ${c.heading ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.heading)}</div>` : ""}
          <div class="jv-cd-ring-wrap jv-layer-title">
            <svg viewBox="0 0 260 260" width="260" height="260">
              <circle cx="130" cy="130" r="${radius}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="12"></circle>
              <circle data-jv-live="cd-ring" cx="130" cy="130" r="${radius}" fill="none" stroke="var(--jv-primary)" stroke-width="12" stroke-linecap="round"
                stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${dashOff.toFixed(2)}"></circle>
            </svg>
            <div class="jv-cd-ring-val" data-jv-live="cd-time">${finished ? "EN VIVO" : formatMMSS(rem)}</div>
          </div>
          ${c.subheading ? `<div class="jv-sub jv-layer-sub">${escHtml(c.subheading)}</div>` : ""}
        </div>`;
      }
      if (variant === "cd-corner-pill") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-cd-bar-row">
            ${cdLogoSrc ? `<img class="jv-cd-inline-logo jv-layer-anchor" src="${escHtml(cdLogoSrc)}" alt="Logo">` : ""}
            <div class="jv-layer-kicker" style="flex:1;min-width:0;">
              ${c.heading ? `<div class="jv-kicker" style="margin-bottom:2px;">${escHtml(c.heading)}</div>` : ""}
              ${c.subheading ? `<div class="jv-sub" style="margin:0;">${escHtml(c.subheading)}</div>` : ""}
            </div>
            <div class="jv-cd-pill-badge jv-layer-title" data-jv-live="cd-time">${escHtml(timeStr)}</div>
          </div>
        </div>`;
      }
      if (variant === "cd-broadcast-bar") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-cd-bar-row">
            ${cdLogoSrc ? `<img class="jv-cd-inline-logo jv-layer-anchor" src="${escHtml(cdLogoSrc)}" alt="Logo">` : ""}
            <div class="jv-layer-kicker" style="flex:1;min-width:0;">
              ${c.heading ? `<div class="jv-kicker" style="margin-bottom:3px;">${escHtml(c.heading)}</div>` : ""}
              ${c.subheading ? `<div class="jv-sub" style="margin:0;">${escHtml(c.subheading)}</div>` : ""}
            </div>
            <div class="jv-cd-digits jv-layer-title" data-jv-live="cd-time">${escHtml(timeStr)}</div>
          </div>
          <div class="jv-cd-progress-track"><div class="jv-cd-progress-fill" data-jv-live="cd-bar" style="width:${pct.toFixed(1)}%;"></div></div>
        </div>`;
      }
      if (variant === "cd-split-logo") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-cd-split">
            <div class="jv-cd-logo-col jv-layer-anchor">
              ${cdLogoSrc ? `<img class="jv-cd-mini-logo" style="margin-bottom:10px;" src="${escHtml(cdLogoSrc)}" alt="Logo">` : ""}
              ${c.heading ? `<div class="jv-kicker">${escHtml(c.heading)}</div>` : ""}
              ${c.subheading ? `<div class="jv-sub" style="margin-top:4px;">${escHtml(c.subheading)}</div>` : ""}
            </div>
            <div class="jv-cd-clock-col jv-layer-title">
              <div class="jv-cd-digits" data-jv-live="cd-time">${escHtml(timeStr)}</div>
            </div>
          </div>
        </div>`;
      }
      if (variant === "cd-neon-digital") {
        return `<div class="${cls}" style="${styleAttr}">
          ${cdMiniLogoHtml}
          ${c.heading ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.heading)}</div>` : ""}
          <div class="jv-cd-neon-bar jv-layer-anchor"></div>
          <div class="jv-cd-digits jv-layer-title" data-jv-live="cd-time" style="${finished ? "font-size:calc(var(--jv-tsize,90px)*0.55);" : ""}">${escHtml(timeStr)}</div>
          <div class="jv-cd-neon-bar jv-layer-anchor"></div>
          ${c.subheading ? `<div class="jv-sub jv-layer-sub">${escHtml(c.subheading)}</div>` : ""}
          <div class="jv-cd-progress-track"><div class="jv-cd-progress-fill" data-jv-live="cd-bar" style="width:${pct.toFixed(1)}%;"></div></div>
        </div>`;
      }
      if (variant === "cd-editorial-serif") {
        return `<div class="${cls}" style="${styleAttr}">
          ${cdMiniLogoHtml}
          ${c.heading ? `<div class="jv-cd-orn jv-layer-kicker"><span class="jv-cd-orn-bar"></span><span class="jv-kicker" style="margin:0;">${escHtml(c.heading)}</span><span class="jv-cd-orn-bar"></span></div>` : ""}
          <div class="jv-cd-digits jv-layer-title" data-jv-live="cd-time" style="${finished ? "font-size:calc(var(--jv-tsize,90px)*0.55);" : ""}">${escHtml(timeStr)}</div>
          ${c.subheading ? `<div class="jv-sub jv-layer-sub">${escHtml(c.subheading)}</div>` : ""}
        </div>`;
      }
      return `<div class="${cls}" style="${styleAttr}">
        ${cdMiniLogoHtml}
        ${c.heading ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.heading)}</div>` : ""}
        <div class="jv-cd-digits jv-layer-title" data-jv-live="cd-time" style="${finished ? "font-size:calc(var(--jv-tsize,90px)*0.55);" : ""}">${escHtml(timeStr)}</div>
        ${c.subheading ? `<div class="jv-sub jv-layer-sub">${escHtml(c.subheading)}</div>` : ""}
        <div class="jv-cd-progress-track"><div class="jv-cd-progress-fill" data-jv-live="cd-bar" style="width:${pct.toFixed(1)}%;"></div></div>
      </div>`;
    }

    // ========================================================================
    // 4. TICKER / CINTILLO (9 geometrias reales)
    // ========================================================================
    if (item.service === "ticker") {
      const lines = String(c.messages || "Bienvenidos a nuestra transmisión en vivo")
        .split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      const sep = escHtml(c.separator || "✦");
      const speed = computeTickerDurationSec(lines, c);
      const mode = c.tickerMode || "scroll";
      const rotInterval = Math.max(2, Math.min(30, Number(c.rotateSec || 5)));
      const effectiveRotIdx = Math.floor(syncedNowMs() / (rotInterval * 1000));

      let bodyHtml = "";
      if (mode === "rotate") {
        const msg = lines.length ? lines[(rotateIdx !== undefined ? effectiveRotIdx : 0) % lines.length] : "";
        bodyHtml = `<div class="jv-tk-rotate" data-jv-live="tk-rotate">${escHtml(msg)}</div>`;
      } else {
        const joined = lines.map(m => `<span>${escHtml(m)}</span><span class="jv-tk-sep">${sep}</span>`).join("");
        bodyHtml = `<div class="jv-tk-track" style="--jv-tk-speed:${speed}s;"><span class="jv-tk-half">${joined}</span><span class="jv-tk-half" aria-hidden="true">${joined}</span></div>`;
      }

      if (variant === "tk-split-badge") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-tk-wrap">
            ${c.badge ? `<div class="jv-tk-badge jv-layer-anchor">${escHtml(c.badge)}</div>` : ""}
            <div class="jv-tk-strip jv-layer-title"><div class="jv-tk-viewport">${bodyHtml}</div></div>
          </div>
        </div>`;
      }
      if (variant === "tk-elevated-cap") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-tk-topband jv-layer-anchor">${escHtml(c.badge || "ANUNCIOS DE LA SEMANA")}</div>
          <div class="jv-tk-body jv-layer-title"><div class="jv-tk-viewport">${bodyHtml}</div></div>
        </div>`;
      }
      if (variant === "tk-youth-diagonal") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-tk-wrap">
            ${c.badge ? `<div class="jv-tk-badge jv-layer-anchor"><span>${escHtml(c.badge)}</span></div>` : ""}
            <div class="jv-tk-viewport jv-layer-title">${bodyHtml}</div>
          </div>
        </div>`;
      }
      if (variant === "tk-top-line") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-tk-wrap">
            <span class="jv-tk-dot jv-layer-anchor"></span>
            ${c.badge ? `<strong class="jv-layer-kicker" style="font-size:max(16px,calc(var(--jv-tsize,23px)*0.82));color:var(--jv-accent);letter-spacing:1.5px;text-transform:uppercase;flex-shrink:0;">${escHtml(c.badge)}</strong>` : ""}
            <div class="jv-tk-viewport jv-layer-title">${bodyHtml}</div>
          </div>
        </div>`;
      }
      if (variant === "tk-boxed-tag") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-tk-wrap">
            ${c.badge ? `<div class="jv-tk-badge jv-layer-anchor">${escHtml(c.badge)}</div>` : ""}
            <span class="jv-tk-vrule"></span>
            <div class="jv-tk-viewport jv-layer-title">${bodyHtml}</div>
          </div>
        </div>`;
      }
      return `<div class="${cls}" style="${styleAttr}">
        <div class="jv-tk-wrap">
          ${c.badge ? `<div class="jv-tk-badge jv-layer-anchor">${escHtml(c.badge)}</div>` : ""}
          <div class="jv-tk-viewport jv-layer-title">${bodyHtml}</div>
        </div>
      </div>`;
    }

    // ========================================================================
    // 5. BUG / MOSCA EN VIVO + RELOJ (9 geometrias reales)
    // ========================================================================
    if (item.service === "bug") {
      const dotCls = c.showPulse === false ? "jv-bug-dot" : "jv-bug-dot pulsing";
      const nowClock = formatCurrentClock(c.clockFormat, Boolean(c.showSeconds));
      const clockHtml = c.showClock ? `<span class="jv-bug-clock" data-jv-live="clock">${nowClock}</span>` : "";
      const logoHtml = logoSrc ? `<img class="jv-bug-logo jv-layer-anchor" src="${escHtml(logoSrc)}" alt="">` : "";

      if (variant === "bg-live-clock" || variant === "bg-broadcast-bug") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-bug-cells">
            <span class="jv-bc-live jv-layer-anchor"><span class="${dotCls}" style="background:#fff;box-shadow:none;width:9px;height:9px;"></span>${escHtml(c.label || "EN VIVO")}</span>
            ${c.sublabel ? `<span class="jv-bc-sub jv-layer-title">${logoHtml}${escHtml(c.sublabel)}</span>` : ""}
            ${c.showClock ? `<span class="jv-bc-time jv-layer-sub" data-jv-live="clock">${nowClock}</span>` : ""}
          </div>
        </div>`;
      }
      if (variant === "bg-dual-cap") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-bug-row" style="gap:10px;">
            <span class="jv-dc-pill1 jv-layer-anchor"><span class="${dotCls}" style="background:#fff;box-shadow:none;width:9px;height:9px;"></span>${escHtml(c.label || "EN VIVO")}</span>
            ${(c.sublabel || c.showClock) ? `<span class="jv-dc-pill2 jv-layer-title">${logoHtml}${c.sublabel ? `<span>${escHtml(c.sublabel)}</span>` : ""}${clockHtml}</span>` : ""}
          </div>
        </div>`;
      }
      if (variant === "bg-stacked-badge") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-sb-top jv-layer-anchor">
            <span class="${dotCls}" style="background:#fff;box-shadow:none;width:9px;height:9px;"></span>
            <span>${escHtml(c.label || "EN VIVO")}</span>
          </div>
          <div class="jv-sb-mid">
            ${c.sublabel ? `<div class="jv-sub jv-layer-title" style="margin:0;color:var(--jv-text);font-weight:700;">${escHtml(c.sublabel)}</div>` : ""}
            ${c.showClock ? `<div class="jv-sub jv-layer-sub" data-jv-live="clock" style="margin-top:3px;font-variant-numeric:tabular-nums;">${nowClock}</div>` : ""}
          </div>
        </div>`;
      }
      if (variant === "bg-logo-live" || variant === "bg-circular-emblem") {
        return `<div class="${cls}" style="${styleAttr}">
          <div class="jv-bug-row">
            ${logoHtml || `<span class="jv-bug-logo jv-layer-anchor" style="display:inline-flex;align-items:center;justify-content:center;font-weight:900;background:var(--jv-primary);color:#fff;">✚</span>`}
            <div style="display:flex;flex-direction:column;gap:2px;">
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="${dotCls}"></span>
                <span class="jv-title jv-layer-title" style="font-size:var(--jv-tsize,19px);">${escHtml(c.label || "EN VIVO")}</span>
              </div>
              <div style="display:flex;align-items:center;gap:8px;font-size:var(--jv-ssize,16px);color:var(--jv-muted);">
                ${c.sublabel ? `<span>${escHtml(c.sublabel)}</span>` : ""}
                ${c.showClock ? `<span data-jv-live="clock" style="font-variant-numeric:tabular-nums;font-weight:700;color:var(--jv-accent);">${nowClock}</span>` : ""}
              </div>
            </div>
          </div>
        </div>`;
      }
      return `<div class="${cls}" style="${styleAttr}">
        <div class="jv-bug-row">
          ${logoHtml}
          <span class="${dotCls} jv-layer-anchor"></span>
          <span class="jv-title jv-layer-title" style="font-size:var(--jv-tsize,19px);">${escHtml(c.label || "EN VIVO")}</span>
          ${c.sublabel ? `<span class="jv-layer-sub" style="font-size:var(--jv-ssize,17px);color:var(--jv-muted);">• ${escHtml(c.sublabel)}</span>` : ""}
          ${clockHtml}
        </div>
      </div>`;
    }

    // ========================================================================
    // 6. GIVING / OFRENDAS / QR / REDES (9 geometrias + control broadcast de QR)
    // ========================================================================
    const safeQr = sanitizeAssetUrl(c.qrImageUrl);
    const qrLayout = ["auto", "left", "right", "top", "qr-only", "hide"].includes(c.qrLayout) ? c.qrLayout : "auto";
    const offlineQrSvg = (!safeQr && c.qrText && global.JVERA_QR)
      ? global.JVERA_QR.generateSvg(c.qrText, {
          fg: c.qrFgColor || "#0F172A",
          bg: c.qrBgColor || "#FFFFFF",
          quiet: 4
        })
      : "";
    const qrCapText = String(c.qrCaption || "").trim();
    const qrZoom = Math.max(50, Math.min(350, Number(c.qrImgZoom ?? 100))) / 100;
    const qrOffX = Math.max(-60, Math.min(60, Number(c.qrImgOffsetX ?? 0)));
    const qrOffY = Math.max(-60, Math.min(60, Number(c.qrImgOffsetY ?? 0)));
    const qrRot = [0, 90, 180, 270].includes(Number(c.qrImgRotate)) ? Number(c.qrImgRotate) : 0;
    const qrImgStyle = (qrZoom !== 1 || qrOffX !== 0 || qrOffY !== 0 || qrRot !== 0)
      ? ` style="transform:translate(${qrOffX.toFixed(1)}%,${qrOffY.toFixed(1)}%) scale(${qrZoom.toFixed(3)}) rotate(${qrRot}deg);"`
      : "";
    const qrHtml = qrLayout === "hide" ? "" : `<div class="jv-gv-qrwrap jv-layer-anchor">
      <div class="jv-gv-qrbox">${
        safeQr
          ? `<div class="jv-gv-qrimg-clip"><img src="${escHtml(safeQr)}" alt="QR"${qrImgStyle}></div>`
          : (offlineQrSvg || `<div class="jv-gv-qrplaceholder">PEGA URL O<br>SUBE TU QR</div>`)
      }</div>
      ${qrCapText ? `<div class="jv-gv-qrcap">${escHtml(qrCapText)}</div>` : ""}
    </div>`;

    if (qrLayout === "qr-only") {
      return `<div class="${cls}" style="${styleAttr}">
        <div class="jv-gv-col jv-gv-qronly">
          ${c.kicker ? `<div class="jv-kicker jv-layer-kicker" style="margin:0;">${escHtml(c.kicker)}</div>` : ""}
          ${qrHtml}
          ${c.title ? `<div class="jv-title jv-layer-title">${escHtml(c.title)}</div>` : ""}
          ${c.handle ? `<div class="jv-gv-handle jv-layer-sub">${escHtml(c.handle)}</div>` : ""}
        </div>
      </div>`;
    }
    if (qrLayout === "top") {
      return `<div class="${cls}" style="${styleAttr}">
        <div class="jv-gv-col">
          ${c.kicker ? `<div class="jv-kicker jv-layer-kicker" style="margin:0;">${escHtml(c.kicker)}</div>` : ""}
          ${qrHtml}
          <div class="jv-title jv-layer-title">${escHtml(c.title || "Ofrendas")}</div>
          ${c.details ? `<div class="jv-sub jv-layer-sub" style="margin:0;">${escHtml(c.details)}</div>` : ""}
          ${c.handle ? `<div class="jv-gv-handle jv-layer-sub">${escHtml(c.handle)}</div>` : ""}
        </div>
      </div>`;
    }
    if (qrLayout === "left" || qrLayout === "right") {
      return `<div class="${cls}" style="${styleAttr}">
        <div class="jv-gv-row ${qrLayout === "right" ? "qr-right" : ""}">
          ${qrHtml}
          <div style="flex:1;min-width:0;">
            ${c.kicker ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.kicker)}</div>` : ""}
            <div class="jv-title jv-layer-title">${escHtml(c.title || "Siembra con alegría")}</div>
            ${c.details ? `<div class="jv-sub jv-layer-sub">${escHtml(c.details)}</div>` : ""}
            ${c.handle ? `<div class="jv-gv-handle jv-layer-sub">${escHtml(c.handle)}</div>` : ""}
          </div>
        </div>
      </div>`;
    }

    if (variant === "gv-compact-qr" || variant === "gv-vertical-side") {
      return `<div class="${cls}" style="${styleAttr}">
        <div class="jv-gv-col">
          ${c.kicker ? `<div class="jv-kicker jv-layer-kicker" style="margin:0;">${escHtml(c.kicker)}</div>` : ""}
          ${qrHtml}
          <div class="jv-title jv-layer-title">${escHtml(c.title || "Ofrendas")}</div>
          ${c.details ? `<div class="jv-sub jv-layer-sub" style="margin:0;">${escHtml(c.details)}</div>` : ""}
          ${c.handle ? `<div class="jv-gv-handle jv-layer-sub">${escHtml(c.handle)}</div>` : ""}
        </div>
      </div>`;
    }
    if (variant === "gv-split-color") {
      return `<div class="${cls}" style="${styleAttr}">
        <div class="jv-gv-split">
          ${qrHtml ? `<div class="jv-gv-sc-left">${qrHtml}</div>` : ""}
          <div class="jv-gv-sc-right">
            ${c.kicker ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.kicker)}</div>` : ""}
            <div class="jv-title jv-layer-title">${escHtml(c.title || "Siembra con alegría")}</div>
            ${c.details ? `<div class="jv-sub jv-layer-sub">${escHtml(c.details)}</div>` : ""}
            ${c.handle ? `<div class="jv-gv-handle jv-layer-sub">${escHtml(c.handle)}</div>` : ""}
          </div>
        </div>
      </div>`;
    }
    if (variant === "gv-header-band") {
      return `<div class="${cls}" style="${styleAttr}">
        <div class="jv-gv-hb-top jv-layer-anchor">
          <strong style="font-size:var(--jv-tsize,25px);">${escHtml(c.title || "Siembra con alegría")}</strong>
          ${c.kicker ? `<span style="font-size:15px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;opacity:0.9;">${escHtml(c.kicker)}</span>` : ""}
        </div>
        <div class="jv-gv-hb-body">
          <div class="jv-gv-row">
            ${qrHtml}
            <div style="flex:1;min-width:0;">
              ${c.details ? `<div class="jv-sub jv-layer-title" style="margin:0;">${escHtml(c.details)}</div>` : ""}
              ${c.handle ? `<div class="jv-gv-handle jv-layer-sub">${escHtml(c.handle)}</div>` : ""}
            </div>
          </div>
        </div>
      </div>`;
    }
    if (variant === "gv-banner-bottom") {
      return `<div class="${cls}" style="${styleAttr}">
        <div class="jv-gv-bn-row">
          ${qrHtml}
          <div style="flex:1;min-width:0;">
            ${c.kicker ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.kicker)}</div>` : ""}
            <div class="jv-title jv-layer-title">${escHtml(c.title || "Siembra con alegría")}</div>
            ${c.details ? `<div class="jv-sub jv-layer-sub">${escHtml(c.details)}</div>` : ""}
          </div>
          ${c.handle ? `<div class="jv-gv-cta jv-layer-sub">${escHtml(c.handle)}</div>` : ""}
        </div>
      </div>`;
    }
    if (variant === "gv-social-stack") {
      return `<div class="${cls}" style="${styleAttr}">
        <div class="jv-gv-row">
          <div class="jv-gv-iconbox jv-layer-anchor">♥</div>
          <div style="flex:1;min-width:0;">
            ${c.kicker ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.kicker)}</div>` : ""}
            <div class="jv-title jv-layer-title">${escHtml(c.title || "Conecta con nuestra iglesia")}</div>
            ${c.details ? `<div class="jv-sub jv-layer-sub">${escHtml(c.details)}</div>` : ""}
            ${c.handle ? `<div class="jv-gv-handle jv-layer-sub">${escHtml(c.handle)}</div>` : ""}
          </div>
        </div>
      </div>`;
    }
    if (variant === "gv-handle-bar") {
      return `<div class="${cls}" style="${styleAttr}">
        <div class="jv-gv-hbar">
          <div style="min-width:0;">
            ${c.kicker ? `<div class="jv-kicker jv-layer-kicker" style="margin-bottom:2px;">${escHtml(c.kicker)}</div>` : ""}
            <div class="jv-title jv-layer-title">${escHtml(c.title || "Síguenos en redes")}</div>
            ${c.details ? `<div class="jv-sub jv-layer-sub" style="margin-top:3px;">${escHtml(c.details)}</div>` : ""}
          </div>
          ${c.handle ? `<div class="jv-gv-handle jv-layer-anchor" style="margin:0;white-space:nowrap;">${escHtml(c.handle)}</div>` : ""}
        </div>
      </div>`;
    }

    const isRight = (variant === "gv-qr-right");
    return `<div class="${cls}" style="${styleAttr}">
      <div class="jv-gv-row ${isRight ? "qr-right" : ""}">
        ${qrHtml}
        <div style="flex:1;min-width:0;">
          ${c.kicker ? `<div class="jv-kicker jv-layer-kicker">${escHtml(c.kicker)}</div>` : ""}
          <div class="jv-title jv-layer-title">${escHtml(c.title || "Siembra con alegría")}</div>
          ${c.details ? `<div class="jv-sub jv-layer-sub">${escHtml(c.details)}</div>` : ""}
          ${c.handle ? `<div class="jv-gv-handle jv-layer-sub">${escHtml(c.handle)}</div>` : ""}
        </div>
      </div>
    </div>`;
  }

  // Actualiza nodos en vivo (reloj, cuenta regresiva, ticker rotativo) SIN reconstruir el DOM
  function patchLiveNodes(containerEl, item, rotateIdx) {
    if (!containerEl || !item) return;
    const c = item.content || {};

    if (item.service === "countdown") {
      const rem = computeRemainingSec(c);
      const total = Math.max(1, Number(c.durationSec ?? 300));
      const pct = Math.max(0, Math.min(100, (rem / total) * 100));
      const finished = rem <= 0;

      const timeEl = containerEl.querySelector('[data-jv-live="cd-time"]');
      if (timeEl) {
        const isRing = timeEl.classList.contains("jv-cd-ring-val");
        const nextTxt = finished ? (isRing ? "EN VIVO" : (c.finishText || "¡YA COMENZAMOS!")) : formatMMSS(rem);
        if (timeEl.textContent !== nextTxt) timeEl.textContent = nextTxt;
        if (!isRing) {
          timeEl.style.fontSize = finished ? "calc(var(--jv-tsize, 90px) * 0.55)" : "";
        }
      }

      const flipRow = containerEl.querySelector('[data-jv-live="cd-flip-row"]');
      const finMsg = containerEl.querySelector('[data-jv-live="cd-finish-msg"]');
      if (flipRow && finMsg) {
        flipRow.style.display = finished ? "none" : "";
        finMsg.style.display = finished ? "" : "none";
        if (!finished) {
          const minEl = containerEl.querySelector('[data-jv-live="cd-min"]');
          const secEl = containerEl.querySelector('[data-jv-live="cd-sec"]');
          const m = String(Math.floor(rem / 60)).padStart(2, "0");
          const s = String(rem % 60).padStart(2, "0");
          if (minEl && minEl.textContent !== m) minEl.textContent = m;
          if (secEl && secEl.textContent !== s) secEl.textContent = s;
        }
      }

      const barEl = containerEl.querySelector('[data-jv-live="cd-bar"]');
      if (barEl) barEl.style.width = `${pct.toFixed(1)}%`;

      const ringEl = containerEl.querySelector('[data-jv-live="cd-ring"]');
      if (ringEl) {
        const card = containerEl.querySelector("[data-jv-circ]");
        const circ = Number(card && card.getAttribute("data-jv-circ")) || (2 * Math.PI * 112);
        ringEl.setAttribute("stroke-dashoffset", (circ * (1 - pct / 100)).toFixed(2));
      }
      return;
    }

    if (item.service === "bug" && c.showClock) {
      const clockEl = containerEl.querySelector('[data-jv-live="clock"]');
      const nowStr = formatCurrentClock(c.clockFormat, Boolean(c.showSeconds));
      if (clockEl && clockEl.textContent !== nowStr) clockEl.textContent = nowStr;
      return;
    }

    if (item.service === "ticker" && c.tickerMode === "rotate") {
      const rotEl = containerEl.querySelector('[data-jv-live="tk-rotate"]');
      if (rotEl) {
        const lines = String(c.messages || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
        const rotInterval = Math.max(2, Math.min(30, Number(c.rotateSec || 5)));
        const idx = Math.floor(syncedNowMs() / (rotInterval * 1000));
        const nextMsg = lines.length ? lines[idx % lines.length] : "";
        if (rotEl.textContent !== nextMsg) {
          rotEl.textContent = nextMsg;
          rotEl.style.animation = "none";
          void rotEl.offsetWidth;
          rotEl.style.animation = "";
        }
      }
    }
  }

  function injectCustomFonts(assets) {
    if (typeof document === "undefined") return;
    let styleEl = document.getElementById("jvera-custom-fonts-css");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "jvera-custom-fonts-css";
      document.head.appendChild(styleEl);
    }
    const fontAssets = (assets || []).filter(a => a.kind === "font");
    styleEl.textContent = fontAssets.map(a => {
      const fam = sanitizeFontName(a.family);
      const url = sanitizeAssetUrl(a.url);
      if (!url) return "";
      return `@font-face { font-family: "${fam}"; src: url("${url}"); font-display: swap; }`;
    }).filter(Boolean).join("\n");
  }

  function applySlotTransform(slotEl, item, userTemplates) {
    const tr = item.transform || {};
    const sc = Number(tr.scale ?? 100) / 100;
    const rot = Number(tr.rotation ?? 0);
    const op = Math.max(0, Math.min(1, Number(tr.opacity ?? 100) / 100));
    const isFs = isFullscreenCountdownItem(item, userTemplates);
    slotEl.classList.toggle("jv-slot-fullscreen", isFs);
    if (isFs) {
      slotEl.style.left = "0px";
      slotEl.style.top = "0px";
      slotEl.style.width = "1920px";
      slotEl.style.height = "1080px";
      slotEl.style.opacity = String(op);
      slotEl.style.transformOrigin = "center center";
      slotEl.style.transform = (Math.abs(sc - 1) < 0.001 && rot === 0) ? "none" : `scale(${sc.toFixed(3)}) rotate(${rot}deg)`;
      return;
    }
    const x = Number(tr.x ?? 5);
    const y = Number(tr.y ?? 75);
    slotEl.style.width = "";
    slotEl.style.height = "";
    slotEl.style.left = `${x}%`;
    slotEl.style.top = `${y}%`;
    slotEl.style.opacity = String(op);
    slotEl.style.transformOrigin = "top left";
    slotEl.style.transform = `scale(${sc.toFixed(3)}) rotate(${rot}deg)`;
  }

  function normalizeItem(raw, userTemplates) {
    const svc = (raw && raw.service) || "lower_third";
    const def = global.JVERA_CATALOG.createNewOverlayItem(svc, raw && raw.templateId);
    const mergedStyle = Object.assign({}, def.style, (raw && raw.style) || {});
    if (!mergedStyle.surface) {
      mergedStyle.surface = resolveSurfaceClass(mergedStyle).replace(/^surf-/, "");
    }
    let customLabel = def.customLabel || "";
    if (raw && typeof raw.customLabel === "string") {
      customLabel = raw.customLabel;
    } else if (raw && typeof raw.name === "string") {
      const sepIdx = raw.name.indexOf(" — ");
      if (sepIdx >= 0) customLabel = raw.name.slice(sepIdx + 3).trim();
    }
    return {
      id: (raw && raw.id) || def.id,
      service: svc,
      name: (raw && raw.name) || def.name,
      customLabel,
      templateId: (raw && raw.templateId) || def.templateId,
      visible: Boolean(raw && raw.visible),
      locked: Boolean(raw && raw.locked),
      content: Object.assign({}, def.content, (raw && raw.content) || {}),
      transform: Object.assign({}, def.transform, (raw && raw.transform) || {}),
      style: mergedStyle,
      animation: Object.assign({}, def.animation, (raw && raw.animation) || {})
    };
  }

  global.JVERA_RENDERER = {
    SURFACES,
    setServerClockOffsetMs,
    syncedNowMs,
    computeCenteredX,
    computeAutoFitVerseScale,
    splitVersePages,
    resolveVerseDisplay,
    computeTickerDurationSec,
    formatCurrentClock,
    normalizeItem,
    buildCardCssVars,
    computeItemRenderKey,
    renderInnerCardHtml,
    isFullscreenCountdownItem,
    patchLiveNodes,
    applySlotTransform,
    injectCustomFonts,
    sanitizeCustomCss,
    syncScopedCustomCss,
    computeRemainingSec,
    formatMMSS,
    hexToRgba
  };
})(typeof window !== "undefined" ? window : globalThis);
