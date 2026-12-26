// ============================================================================
// JVERA OBS MultiSuite v1.0.0 — Motor Offline de Letras & Proyección Pro
// Soporta: Texto plano, OpenSong XML, ChordPro (.cho/.pro), JSON, limpieza
// automática de acordes, auto-división inteligente de estrofas, 10 presets
// Stream, 10 fondos animados Motion FX, 12 temas Proyector y búsqueda O(N).
// ============================================================================
(function (global) {
  "use strict";

  const FONTS = Object.freeze([
    { id: "Montserrat",       name: "Montserrat (Moderno Iglesia)" },
    { id: "Inter",            name: "Inter (Limpio Broadcast)" },
    { id: "Outfit",           name: "Outfit (Contemporáneo)" },
    { id: "Playfair Display", name: "Playfair Display (Editorial)" },
    { id: "Oswald",           name: "Oswald (Impacto Alto)" },
    { id: "JetBrains Mono",   name: "JetBrains Mono (Técnico)" }
  ]);

  const STREAM_PRESETS = Object.freeze([
    { id: "worship-bar",    name: "Barra Adoración",    desc: "Tercio inferior elegante con línea de acento" },
    { id: "clean-shadow",   name: "Texto Flotante TV",  desc: "Sin caja, máxima nitidez con sombra broadcast" },
    { id: "cinema-band",    name: "Banda Cinemática",   desc: "Franja de ancho completo con contraste alto" },
    { id: "pill-modern",    name: "Cápsula Moderna",    desc: "Tarjeta redondeada minimalista centrada" },
    { id: "editorial-gold", name: "Editorial Dorada",   desc: "Estilo clásico con doble filete dorado" },
    { id: "top-minimal",    name: "Superior Limpio",    desc: "Subtítulo sutil anclado arriba (cámara baja)" },
    { id: "lower-gradient", name: "Velo Cinematográfico", desc: "Degradado inferior suave a todo ancho (estilo concierto)" },
    { id: "left-ribbon",    name: "Cinta Izquierda Pro", desc: "Alineación lateral moderna con barra luminosa" },
    { id: "luminous-frame", name: "Marco Luminoso",     desc: "Tarjeta oscura con borde dual de alto contraste" },
    { id: "bold-outline",   name: "Contorno Broadcast", desc: "Letras gigantes con borde negro ultra nítido sin caja" }
  ]);

  const MOTION_THEMES = Object.freeze([
    { id: "golden-particles", name: "Polvo de Gloria",    preview: "radial-gradient(circle at 35% 30%, #d97706 0%, #1e3a8a 45%, #050914 100%)" },
    { id: "aurora-worship",   name: "Aurora Adoración",   preview: "linear-gradient(135deg, #06b6d4 0%, #4f46e5 52%, #050b1f 100%)" },
    { id: "celestial-rays",   name: "Rayos Celestiales",  preview: "radial-gradient(ellipse at 50% 0%, #f59e0b 0%, #1e293b 55%, #060812 100%)" },
    { id: "starfield-grace",  name: "Cielo Estrellado",   preview: "radial-gradient(ellipse at 30% 35%, #2563eb 0%, #1e1b4b 50%, #030612 100%)" },
    { id: "crimson-embers",   name: "Fuego y Brasas",     preview: "radial-gradient(ellipse at 50% 90%, #ea580c 0%, #7f1d1d 45%, #080306 100%)" },
    { id: "ocean-waves",      name: "Ondas de Gracia",    preview: "linear-gradient(160deg, #0284c7 0%, #0c4a6e 50%, #04101f 100%)" },
    { id: "purple-nebula",    name: "Nebulosa Púrpura",   preview: "radial-gradient(circle at 35% 35%, #c026d3 0%, #4c1d95 48%, #06030d 100%)" },
    { id: "bokeh-warm",       name: "Bokeh Dorado",       preview: "radial-gradient(circle at 60% 40%, #f59e0b 0%, #78350f 45%, #0d0804 100%)" },
    { id: "emerald-mist",     name: "Bruma Esmeralda",    preview: "radial-gradient(ellipse at 45% 35%, #10b981 0%, #064e3b 50%, #030a0a 100%)" },
    { id: "minimal-pulse",    name: "Pulso Minimalista",  preview: "radial-gradient(circle at 50% 50%, #0284c7 0%, #111827 55%, #090e1a 100%)" }
  ]);

  const STAGE_THEMES = Object.freeze([
    { id: "worship-night", name: "Noche Adoración",   bg: "radial-gradient(ellipse at 50% 25%, #1e3a8a 0%, #0b1120 68%, #04070f 100%)" },
    { id: "royal-blue",    name: "Azul Real",         bg: "linear-gradient(135deg, #0f172a 0%, #1d4ed8 55%, #0c1938 100%)" },
    { id: "warm-gold",     name: "Dorado Cálido",     bg: "radial-gradient(ellipse at 50% 30%, #92400e 0%, #1c1208 68%, #090603 100%)" },
    { id: "grace-purple",  name: "Púrpura Gracia",    bg: "radial-gradient(ellipse at 45% 25%, #5b21b6 0%, #140b29 68%, #070312 100%)" },
    { id: "olive-peace",   name: "Verde Paz",         bg: "radial-gradient(ellipse at 50% 30%, #065f46 0%, #081c18 70%, #030b09 100%)" },
    { id: "crimson-cross", name: "Carmesí Pacto",     bg: "radial-gradient(ellipse at 50% 25%, #881337 0%, #1f0912 68%, #090306 100%)" },
    { id: "deep-teal",     name: "Turquesa Profundo", bg: "linear-gradient(155deg, #042f2e 0%, #0e7490 50%, #082f49 100%)" },
    { id: "sunset-glory",  name: "Atardecer Gloria",  bg: "linear-gradient(160deg, #1e1b4b 0%, #9a3412 58%, #1c1917 100%)" },
    { id: "midnight-slate",name: "Pizarra Moderna",   bg: "linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #020617 100%)" },
    { id: "ivory-classic", name: "Marfil Clásico",    bg: "radial-gradient(ellipse at 50% 35%, #292524 0%, #1c1917 65%, #0c0a09 100%)" },
    { id: "indigo-bloom",  name: "Índigo Vivo",       bg: "radial-gradient(circle at 25% 25%, #4338ca 0%, #1e1b4b 55%, #060818 100%)" },
    { id: "pure-black",    name: "Negro Puro (LED)",  bg: "#000000" }
  ]);

  function normalizeText(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function slugify(str) {
    return normalizeText(str)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 42) || ("song-" + Date.now());
  }

  function isChordOnlyLine(line) {
    const trimmed = String(line || "").trim();
    if (!trimmed) return false;
    const tokens = trimmed.split(/\s+/);
    if (!tokens.length) return false;
    const chordRx = /^[A-G](#|b)?(m|maj|min|dim|aug|sus|add|M)?[0-9]{0,2}(\/[A-G](#|b)?)?$/;
    for (const tk of tokens) {
      if (!chordRx.test(tk)) return false;
    }
    return tokens.length >= 2 || trimmed.length <= 5;
  }

  function stripInlineChords(line) {
    return String(line || "")
      .replace(/\[[A-G](#|b)?(m|maj|min|dim|aug|sus|add|M)?[0-9]{0,2}(\/[A-G](#|b)?)?\]/g, "")
      .replace(/\s{2,}/g, " ")
      .trimEnd();
  }

  function normalizeSectionTag(raw, fallbackIdx) {
    const t = String(raw || "").trim().replace(/^[\[\(]+|[\]\):]+$/g, "").trim();
    if (!t) return "Estrofa " + fallbackIdx;
    const low = normalizeText(t);
    if (/^(v|verso|estrofa|verse)\s*(\d*)$/i.test(low)) {
      const m = low.match(/(\d+)/);
      return "Verso " + (m ? m[1] : fallbackIdx);
    }
    if (/^(c|coro|chorus|estribillo)\s*(\d*)$/i.test(low)) {
      const m = low.match(/(\d+)/);
      return m ? ("Coro " + m[1]) : "Coro";
    }
    if (/^(p|puente|bridge)\s*(\d*)$/i.test(low)) {
      const m = low.match(/(\d+)/);
      return m ? ("Puente " + m[1]) : "Puente";
    }
    if (/^(pre[- ]?coro|pre[- ]?chorus)/i.test(low)) return "Pre-Coro";
    if (/^(intro|final|outro|tag|instrumental)/i.test(low)) return t.charAt(0).toUpperCase() + t.slice(1);
    return t.slice(0, 28);
  }

  function isSectionHeaderLine(line) {
    const trimmed = String(line || "").trim();
    if (/^\[[^\]]{1,30}\]$/.test(trimmed)) return true;
    return /^(verso|estrofa|verse|coro|chorus|estribillo|puente|bridge|pre-?coro|pre-?chorus|intro|final|outro|tag)(\s+\d+)?\s*:?$/i.test(normalizeText(trimmed));
  }

  function parsePlainTextSong(rawText, defaultTitle, defaultAuthor, defaultKey, defaultBpm, defaultNotes) {
    const clean = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const lines = clean.split("\n");
    const slides = [];
    let curTag = "";
    let curLines = [];
    let slideNum = 1;

    function flush() {
      const cleaned = curLines.map(stripInlineChords).map(l => l.trim()).filter(Boolean);
      if (cleaned.length > 0) {
        slides.push({
          id: "sl-" + slideNum + "-" + Math.random().toString(36).slice(2, 6),
          tag: curTag || ("Estrofa " + slideNum),
          lines: cleaned.join("\n")
        });
        slideNum++;
      }
      curLines = [];
      curTag = "";
    }

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) { flush(); continue; }
      if (isSectionHeaderLine(trimmed)) { flush(); curTag = normalizeSectionTag(trimmed, slideNum); continue; }
      if (isChordOnlyLine(trimmed)) continue;
      curLines.push(rawLine);
    }
    flush();

    const title = String(defaultTitle || "").trim() || (slides[0] ? slides[0].lines.split("\n")[0].slice(0, 46) : "Nueva Canción");
    return {
      id: "song-" + slugify(title) + "-" + Math.random().toString(36).slice(2, 5),
      title,
      author: String(defaultAuthor || "").trim(),
      key: String(defaultKey || "").trim().slice(0, 8),
      bpm: String(defaultBpm || "").trim().slice(0, 6),
      notes: String(defaultNotes || "").trim().slice(0, 140),
      slides
    };
  }

  function autoSplitSlides(slides, maxLines) {
    const limit = Math.max(1, Math.min(8, Number(maxLines) || 2));
    const out = [];
    let n = 1;
    for (const sl of (slides || [])) {
      const rows = String(sl.lines || "").split("\n").map(l => l.trim()).filter(Boolean);
      if (rows.length <= limit) {
        out.push({ id: sl.id || ("sl-" + n), tag: sl.tag || ("Estrofa " + n), lines: rows.join("\n") });
        n++;
        continue;
      }
      const chunks = Math.ceil(rows.length / limit);
      for (let i = 0; i < chunks; i++) {
        const slice = rows.slice(i * limit, (i + 1) * limit);
        const tag = chunks > 1 ? `${sl.tag || ("Estrofa " + n)} (${i + 1}/${chunks})` : (sl.tag || ("Estrofa " + n));
        out.push({
          id: "sl-" + n + "-" + Math.random().toString(36).slice(2, 5),
          tag,
          lines: slice.join("\n")
        });
        n++;
      }
    }
    return out;
  }

  function parseChordProSong(rawText, fileName) {
    const lines = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    let title = "", author = "", key = "", bpm = "";
    const outLines = [];

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      const dir = trimmed.match(/^\{([^:}]+)(?::\s*(.*))?\}$/);
      if (dir) {
        const cmd = dir[1].trim().toLowerCase();
        const val = (dir[2] || "").trim();
        if (cmd === "title" || cmd === "t") title = val;
        else if (cmd === "artist" || cmd === "subtitle" || cmd === "st" || cmd === "author") author = val;
        else if (cmd === "key") key = val;
        else if (cmd === "tempo" || cmd === "bpm") bpm = val;
        else if (cmd === "start_of_chorus" || cmd === "soc") { outLines.push(""); outLines.push("[Coro]"); }
        else if (cmd === "end_of_chorus" || cmd === "eoc") { outLines.push(""); }
        else if (cmd === "start_of_verse" || cmd === "sov") { outLines.push(""); outLines.push("[" + (val || "Verso") + "]"); }
        else if (cmd === "end_of_verse" || cmd === "eov") { outLines.push(""); }
        else if (cmd === "start_of_bridge" || cmd === "sob") { outLines.push(""); outLines.push("[Puente]"); }
        else if (cmd === "end_of_bridge" || cmd === "eob") { outLines.push(""); }
        else if ((cmd === "comment" || cmd === "c") && val && val.length <= 28) { outLines.push(""); outLines.push("[" + val + "]"); }
        continue;
      }
      if (trimmed.startsWith("#")) continue;
      outLines.push(rawLine);
    }

    const fallbackTitle = String(fileName || "").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
    return parsePlainTextSong(outLines.join("\n"), title || fallbackTitle, author, key, bpm, "");
  }

  function parseOpenSongXml(rawXml, fileName) {
    const pick = (tag) => {
      const m = rawXml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
      return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
                     .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
                     .replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim() : "";
    };
    const title = pick("title") || String(fileName || "").replace(/\.[^.]+$/, "");
    const author = pick("author");
    const key = pick("key");
    const bpm = pick("tempo");
    const lines = pick("lyrics").replace(/\r\n/g, "\n").split("\n");
    const normalized = [];

    for (const line of lines) {
      if (line.startsWith(".") || line.startsWith(";")) continue;
      if (/^\[[^\]]+\]$/.test(line.trim())) { normalized.push(""); normalized.push(line.trim()); continue; }
      normalized.push(line.replace(/^ /, "").replace(/\|\|/g, "\n\n").replace(/\|/g, "\n"));
    }
    return parsePlainTextSong(normalized.join("\n"), title, author, key, bpm, "");
  }

  function parseImportedSongFile(rawText, fileName) {
    // Limpiar UTF-8 BOM (\uFEFF) común en archivos guardados desde Bloc de Notas / Windows
    const content = String(rawText || "").replace(/^\uFEFF/, "").trim();
    if (!content) throw new Error("El archivo está vacío.");
    const lowerName = String(fileName || "").toLowerCase();

    if (content.startsWith("<") && /<song[\s>]/i.test(content)) {
      const song = parseOpenSongXml(content, fileName);
      if (!song.slides.length) throw new Error("No se encontraron estrofas en el archivo OpenSong XML.");
      return [song];
    }
    if (/\.(cho|pro|chopro|crd)$/i.test(lowerName) || /^\{(title|t|artist|subtitle|key|soc|start_of_chorus|sov|start_of_verse)\b/im.test(content)) {
      const song = parseChordProSong(content, fileName);
      if (!song.slides.length) throw new Error("No se encontraron estrofas en el archivo ChordPro.");
      return [song];
    }
    if (lowerName.endsWith(".json") || ((content.startsWith("{") || content.startsWith("[")) && /^\s*[\{\[]\s*"/.test(content))) {
      const parsed = JSON.parse(content);
      const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.songs) ? parsed.songs : [parsed]);
      const songs = arr.filter(s => s && s.title && Array.isArray(s.slides)).map(s => ({
        id: s.id || ("song-" + slugify(s.title) + "-" + Math.random().toString(36).slice(2, 5)),
        title: String(s.title).trim(),
        author: String(s.author || "").trim(),
        key: String(s.key || "").trim(),
        bpm: String(s.bpm || "").trim(),
        notes: String(s.notes || "").trim(),
        slides: s.slides.map((sl, idx) => ({
          id: sl.id || ("sl-" + (idx + 1)),
          tag: String(sl.tag || ("Estrofa " + (idx + 1))).trim(),
          lines: String(sl.lines || "").trim()
        })).filter(sl => sl.lines)
      })).filter(s => s.slides.length > 0);
      if (!songs.length) throw new Error("El archivo JSON no contiene canciones válidas.");
      return songs;
    }

    const fallbackTitle = String(fileName || "Nueva Canción").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
    const song = parsePlainTextSong(content, fallbackTitle, "", "", "", "");
    if (!song.slides.length) throw new Error("No se encontraron estrofas de letra válidas.");
    return [song];
  }

  function songToPlainText(song) {
    if (!song || !Array.isArray(song.slides)) return "";
    return song.slides.map(sl => `[${sl.tag || "Estrofa"}]\n${sl.lines || ""}`).join("\n\n");
  }

  function getSongSearchHay(song) {
    if (song && typeof song._searchHay === "string") return song._searchHay;
    const hay = normalizeText(
      (song.title || "") + " " + (song.author || "") + " " + (song.key || "") + " " +
      (song.slides || []).map(s => s.lines || "").join(" ")
    );
    try {
      Object.defineProperty(song, "_searchHay", { value: hay, writable: true, enumerable: false, configurable: true });
    } catch (_) {}
    return hay;
  }

  function invalidateSongIndex(song) {
    if (song && "_searchHay" in song) {
      try { delete song._searchHay; } catch (_) {}
    }
  }

  function searchSongs(songs, query) {
    const q = normalizeText(query).trim();
    if (!q) return Array.isArray(songs) ? songs : [];
    const words = q.split(/\s+/).filter(Boolean);
    return (songs || []).filter(song => {
      const hay = getSongSearchHay(song);
      return words.every(w => hay.includes(w));
    });
  }

  function formatTimerMMSS(totalSec) {
    const s = Math.max(0, Math.floor(Number(totalSec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  // Auto-Fit tipográfico inteligente: evita palabras huérfanas en líneas largas o estrofas densas
  function computeAutoFitScale(text) {
    const lines = String(text || "").split("\n").map(l => l.trim()).filter(Boolean);
    if (!lines.length) return 1.0;
    const maxLen = lines.reduce((m, l) => Math.max(m, l.length), 0);
    let scale = 1.0;
    if (maxLen > 34) {
      scale = Math.min(scale, 34 / maxLen);
    }
    if (lines.length > 4) {
      scale = Math.min(scale, 4 / lines.length);
    }
    return Math.max(0.58, Math.min(1.0, scale));
  }

  global.JVERA_LYRICS = {
    FONTS,
    STREAM_PRESETS,
    MOTION_THEMES,
    STAGE_THEMES,
    normalizeText,
    stripInlineChords,
    isChordOnlyLine,
    parsePlainTextSong,
    autoSplitSlides,
    parseChordProSong,
    parseOpenSongXml,
    parseImportedSongFile,
    songToPlainText,
    invalidateSongIndex,
    searchSongs,
    formatTimerMMSS,
    computeAutoFitScale
  };
})(typeof window !== "undefined" ? window : globalThis);
