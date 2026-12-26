/* ==========================================================================
   JVERA Overlays Studio — Motor Biblico Pro 100% Offline (v1.0.0)
   - Soporta 6 formatos estandar de Biblia:
     1) Zefania XML (.xml)
     2) OpenSong XML (.xml)
     3) OSIS XML (.xml)
     4) USFX XML (.xml — eBible.org: VBL, BES, PDT, WEB, RV1909)
     5) Beblia XML (<bible><testament><book><chapter><verse>)
     6) JSON / .fsb / CSV (libro,capitulo,versiculo,texto)
   - Busqueda ultrarrapida por teclado (soporta jn3:16, 1co13:4-7, sal23 1)
   - Seleccion multiple (Shift+Clic), cambio de version al vuelo y navegacion
   ========================================================================== */

(function (global) {
  "use strict";

  // 66 libros canonicos en orden estandar (0..38 AT, 39..65 NT)
  const CANONICAL_ES_NAMES = [
    "Génesis", "Éxodo", "Levítico", "Números", "Deuteronomio", "Josué", "Jueces", "Rut",
    "1 Samuel", "2 Samuel", "1 Reyes", "2 Reyes", "1 Crónicas", "2 Crónicas", "Esdras", "Nehemías", "Ester",
    "Job", "Salmos", "Proverbios", "Eclesiastés", "Cantares", "Isaías", "Jeremías", "Lamentaciones",
    "Ezequiel", "Daniel", "Oseas", "Joel", "Amós", "Abdías", "Jonás", "Miqueas", "Nahúm",
    "Habacuc", "Sofonías", "Hageo", "Zacarías", "Malaquías",
    "Mateo", "Marcos", "Lucas", "Juan", "Hechos", "Romanos", "1 Corintios", "2 Corintios",
    "Gálatas", "Efesios", "Filipenses", "Colosenses", "1 Tesalonicenses", "2 Tesalonicenses",
    "1 Timoteo", "2 Timoteo", "Tito", "Filemón", "Hebreos", "Santiago", "1 Pedro", "2 Pedro",
    "1 Juan", "2 Juan", "3 Juan", "Judas", "Apocalipsis"
  ];

  // Codigos USFM / USFX (3 letras) en orden canonico 0..65
  const USFM_CODES = [
    "GEN","EXO","LEV","NUM","DEU","JOS","JDG","RUT","1SA","2SA","1KI","2KI","1CH","2CH","EZR","NEH","EST",
    "JOB","PSA","PRO","ECC","SNG","ISA","JER","LAM","EZK","DAN","HOS","JOL","AMO","OBA","JON","MIC","NAM",
    "HAB","ZEP","HAG","ZEC","MAL",
    "MAT","MRK","LUK","JHN","ACT","ROM","1CO","2CO","GAL","EPH","PHP","COL","1TH","2TH","1TI","2TI","TIT",
    "PHM","HEB","JAS","1PE","2PE","1JN","2JN","3JN","JUD","REV"
  ];

  // Codigos OSIS estandar -> indice 0..65
  const OSIS_MAP = {
    gen:0, exod:1, lev:2, num:3, deut:4, josh:5, judg:6, ruth:7,
    "1sam":8, "2sam":9, "1kgs":10, "2kgs":11, "1chr":12, "2chr":13, ezra:14, neh:15, esth:16,
    job:17, ps:18, prov:19, eccl:20, song:21, isa:22, jer:23, lam:24, ezek:25, dan:26,
    hos:27, joel:28, amos:29, obad:30, jonah:31, mic:32, nah:33, hab:34, zeph:35, hag:36, zech:37, mal:38,
    matt:39, mark:40, luke:41, john:42, acts:43, rom:44, "1cor":45, "2cor":46, gal:47, eph:48, phil:49, col:50,
    "1thess":51, "2thess":52, "1tim":53, "2tim":54, titus:55, phlm:56, heb:57, jas:58, "1pet":59, "2pet":60,
    "1john":61, "2john":62, "3john":63, jude:64, rev:65
  };

  // Alias canonicos en espanol e ingles (66 libros en orden estandar 0..65)
  const BOOK_ALIASES = [
    ["genesis", "gen", "gn", "ge"],
    ["exodo", "exodus", "exod", "ex", "exo"],
    ["levitico", "leviticus", "lev", "lv", "le"],
    ["numeros", "numbers", "num", "nm", "nu"],
    ["deuteronomio", "deuteronomy", "deut", "dt", "deu"],
    ["josue", "joshua", "josh", "jos"],
    ["jueces", "judges", "judg", "jue", "juec", "jc"],
    ["rut", "rt", "ruth"],
    ["1 samuel", "1samuel", "1sam", "1sa", "1 s", "1s", "1 sam", "i samuel", "primera de samuel"],
    ["2 samuel", "2samuel", "2sam", "2sa", "2 s", "2s", "2 sam", "ii samuel", "segunda de samuel"],
    ["1 reyes", "1reyes", "1 kings", "1kings", "1kgs", "1ki", "1rey", "1re", "1 r", "1r", "1 rey", "i reyes"],
    ["2 reyes", "2reyes", "2 kings", "2kings", "2kgs", "2ki", "2rey", "2re", "2 r", "2r", "2 rey", "ii reyes"],
    ["1 cronicas", "1cronicas", "1 chronicles", "1chr", "1ch", "1cron", "1cr", "1 cro", "1 cr", "i cronicas"],
    ["2 cronicas", "2cronicas", "2 chronicles", "2chr", "2ch", "2cron", "2cr", "2 cro", "2 cr", "ii cronicas"],
    ["esdras", "ezra", "esd", "ezr"],
    ["nehemias", "nehemiah", "neh", "ne"],
    ["ester", "esther", "esth", "est"],
    ["job", "jb"],
    ["salmos", "salmo", "psalms", "psalm", "sal", "sl", "ps", "psa"],
    ["proverbios", "proverbs", "prov", "pr", "pro"],
    ["eclesiastes", "ecclesiastes", "eccl", "ecl", "ec", "ecles"],
    ["cantares", "cantar de los cantares", "song of solomon", "song of songs", "song", "cant", "cnt", "ct", "sng"],
    ["isaias", "isaiah", "isa", "is"],
    ["jeremias", "jeremiah", "jer", "jr"],
    ["lamentaciones", "lamentations", "lam", "lm"],
    ["ezequiel", "ezekiel", "ezek", "ezeq", "eze", "ez"],
    ["daniel", "dan", "dn"],
    ["oseas", "hosea", "hos", "os", "ose"],
    ["joel", "jl", "joe", "jol"],
    ["amos", "am", "amo"],
    ["abdias", "obadiah", "obad", "abd", "ab", "oba"],
    ["jonas", "jonah", "jon"],
    ["miqueas", "micah", "miq", "mi", "mic"],
    ["nahum", "nah", "na", "nam"],
    ["habacuc", "habakkuk", "hab"],
    ["sofonias", "zephaniah", "zeph", "sof", "sf", "zep"],
    ["hageo", "haggai", "hag", "hg"],
    ["zacarias", "zechariah", "zech", "zac", "zc", "zec"],
    ["malaquias", "malachi", "mal", "ml"],
    ["mateo", "matthew", "matt", "mat", "mt"],
    ["marcos", "mark", "mar", "mc", "mr", "mk", "mrk"],
    ["lucas", "luke", "luc", "lc", "lk", "luk"],
    ["juan", "john", "jua", "jn", "jhn"],
    ["hechos", "acts", "hech", "hch", "hec", "act"],
    ["romanos", "romans", "rom", "ro", "rm"],
    ["1 corintios", "1corintios", "1 corinthians", "1cor", "1co", "1 cor", "i corintios"],
    ["2 corintios", "2corintios", "2 corinthians", "2cor", "2co", "2 cor", "ii corintios"],
    ["galatas", "galatians", "gal", "ga"],
    ["efesios", "ephesians", "eph", "ef", "efe"],
    ["filipenses", "philippians", "phil", "php", "fil", "flp", "fp", "filip"],
    ["colosenses", "colossians", "col"],
    ["1 tesalonicenses", "1tesalonicenses", "1 thessalonians", "1thess", "1th", "1tes", "1ts", "1 tes", "i tesalonicenses"],
    ["2 tesalonicenses", "2tesalonicenses", "2 thessalonians", "2thess", "2th", "2tes", "2ts", "2 tes", "ii tesalonicenses"],
    ["1 timoteo", "1timoteo", "1 timothy", "1tim", "1ti", "1 tim", "i timoteo"],
    ["2 timoteo", "2timoteo", "2 timothy", "2tim", "2ti", "2 tim", "ii timoteo"],
    ["tito", "titus", "tit", "tt"],
    ["filemon", "philemon", "phlm", "phm", "flm", "filem"],
    ["hebreos", "hebrews", "heb", "he"],
    ["santiago", "james", "jas", "stg", "sant", "st"],
    ["1 pedro", "1pedro", "1 peter", "1pet", "1ped", "1pe", "1p", "1 pe", "1 ped", "i pedro"],
    ["2 pedro", "2pedro", "2 peter", "2pet", "2ped", "2pe", "2p", "2 pe", "2 ped", "ii pedro"],
    ["1 juan", "1juan", "1 john", "1john", "1jn", "1jua", "1 jn", "1 juan", "i juan"],
    ["2 juan", "2juan", "2 john", "2john", "2jn", "2jua", "2 jn", "2 juan", "ii juan"],
    ["3 juan", "3juan", "3 john", "3john", "3jn", "3jua", "3 jn", "3 juan", "iii juan"],
    ["judas", "jude", "jud"],
    ["apocalipsis", "revelation", "apoc", "ap", "apo", "rev"]
  ];

  function normalizeText(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function findBookIndex(bible, rawBookName) {
    if (!bible || !Array.isArray(bible.books)) return -1;
    const q = normalizeText(rawBookName).replace(/\./g, "");
    const qNoSpace = q.replace(/\s+/g, "");
    if (!q) return -1;

    // 1. Coincidencia exacta con nombres del libro de la Biblia activa
    for (let i = 0; i < bible.books.length; i++) {
      const bn = normalizeText(bible.books[i].n);
      if (bn === q || bn.replace(/\s+/g, "") === qNoSpace) return i;
    }

    // 2. Tabla canonica de alias (espanol + ingles + abreviaturas compactas)
    for (let i = 0; i < Math.min(BOOK_ALIASES.length, bible.books.length); i++) {
      if (BOOK_ALIASES[i].includes(q) || BOOK_ALIASES[i].includes(qNoSpace)) return i;
    }

    // 3. Prefijo sobre nombres reales de libros
    for (let i = 0; i < bible.books.length; i++) {
      const bn = normalizeText(bible.books[i].n);
      if (bn.startsWith(q) || bn.replace(/\s+/g, "").startsWith(qNoSpace)) return i;
    }

    // 4. Prefijo sobre alias (minimo 2 caracteres si lleva numero inicial, si no 3)
    if (qNoSpace.length >= 2) {
      for (let i = 0; i < Math.min(BOOK_ALIASES.length, bible.books.length); i++) {
        if (BOOK_ALIASES[i].some(a => a.startsWith(q) || a.replace(/\s+/g, "").startsWith(qNoSpace))) return i;
      }
    }
    return -1;
  }

  // Busqueda ultrarrapida de citas: acepta "jn3:16", "jn 3 16", "1co13:4-7", "sal23", "Judas 24"
  function parseReference(bible, query) {
    if (!bible || !Array.isArray(bible.books)) return null;
    const cleaned = String(query || "").trim().replace(/[—–]/g, "-");
    if (!cleaned) return null;

    // Soporta cero espacios ("jn3:16", "1co13:4-7", "sal23 1") y rangos en libros de 1 capítulo ("Judas 24-25", "Filemón 4-6")
    const m = cleaned.match(/^((?:[123]|i{1,3})?\s*[a-zA-Z\u00C0-\u017F][a-zA-Z\u00C0-\u017F. ]*?)\s*(\d+)(?:\s*-\s*(\d+)|\s*[:., ]\s*(\d+)(?:\s*-\s*(\d+))?)?$/i);
    if (!m) return null;

    const bookRaw = m[1].trim();
    const bookIdx = findBookIndex(bible, bookRaw);
    if (bookIdx < 0) return null;

    const book = bible.books[bookIdx];
    const chapters = book.c || [];
    if (!chapters.length) return null;

    let chapNum = parseInt(m[2], 10);
    let vStart = m[4] ? parseInt(m[4], 10) : 1;
    let vEnd = m[5] ? parseInt(m[5], 10) : vStart;

    // Libros de 1 solo capitulo (ej. "Judas 24" -> Judas 1:24, "Judas 24-25" -> Judas 1:24-25)
    if (chapters.length === 1 && !m[4] && (chapNum > 1 || m[3])) {
      vStart = chapNum;
      vEnd = m[3] ? parseInt(m[3], 10) : chapNum;
      chapNum = 1;
    } else if (m[3] && chapters.length > 1) {
      return null; // Rango de capítulos sin versículo no soportado directamente
    }

    if (chapNum < 1 || chapNum > chapters.length) return null;
    const verses = chapters[chapNum - 1] || [];
    if (!verses.length) return null;

    // Rechazar versículos inexistentes en lugar de proyectar silenciosamente otro versículo
    if (vStart < 1 || vStart > verses.length || vEnd < vStart || vEnd > verses.length) {
      return null;
    }
    if (vEnd - vStart > 7) vEnd = vStart + 7;

    const textParts = [];
    for (let v = vStart; v <= vEnd; v++) {
      const vt = verses[v - 1];
      if (vt) textParts.push(vStart === vEnd ? vt : `${v} ${vt}`);
    }

    const refLabel = vStart === vEnd
      ? `${book.n} ${chapNum}:${vStart}`
      : `${book.n} ${chapNum}:${vStart}-${vEnd}`;

    return {
      bookIdx,
      bookName: book.n,
      chapter: chapNum,
      verseStart: vStart,
      verseEnd: vEnd,
      hasExplicitVerse: Boolean(m[4] || (chapters.length === 1 && (m[3] || parseInt(m[2], 10) > 1))),
      reference: refLabel,
      version: bible.version || "RV1909",
      text: textParts.join(" ")
    };
  }

  // Construye un pasaje desde una seleccion multiple de versiculos (Shift+Clic / Ctrl+Clic)
  function buildMultiVerseHit(bible, bookIdx, chapter, verseNums) {
    if (!bible || !bible.books || !bible.books[bookIdx]) return null;
    const book = bible.books[bookIdx];
    const verses = (book.c && book.c[chapter - 1]) || [];
    const sorted = Array.from(new Set((verseNums || []).map(Number).filter(n => n >= 1 && n <= verses.length))).sort((a, b) => a - b);
    if (!sorted.length) return null;

    // Formatear rangos compactos: [4,5,6] -> "4-6"; [4,6,7] -> "4, 6-7"
    const ranges = [];
    let start = sorted[0], prev = sorted[0];
    for (let i = 1; i <= sorted.length; i++) {
      const cur = sorted[i];
      if (cur === prev + 1) {
        prev = cur;
      } else {
        ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
        start = prev = cur;
      }
    }

    const text = sorted.length === 1
      ? verses[sorted[0] - 1]
      : sorted.map(v => `${v} ${verses[v - 1]}`).join(" ");

    return {
      bookIdx,
      bookName: book.n,
      chapter,
      verseStart: sorted[0],
      verseEnd: sorted[sorted.length - 1],
      reference: `${book.n} ${chapter}:${ranges.join(", ")}`,
      version: bible.version || "RV1909",
      text
    };
  }

  // Busca exactamente el mismo libro/capitulo/versiculo en otra traduccion instalada
  function lookupSamePassage(targetBible, bookIdx, chapter, vStart, vEnd) {
    if (!targetBible || !targetBible.books || !targetBible.books[bookIdx]) return null;
    const nums = [];
    for (let v = vStart; v <= (vEnd || vStart); v++) nums.push(v);
    return buildMultiVerseHit(targetBible, bookIdx, chapter, nums);
  }

  function stepVerse(bible, currentRef, delta) {
    if (!bible || !Array.isArray(bible.books) || !bible.books.length) return null;
    const parsed = parseReference(bible, currentRef);
    if (!parsed) return null;

    let bi = parsed.bookIdx;
    let ci = parsed.chapter - 1;
    let vi = (delta >= 0 ? parsed.verseEnd : parsed.verseStart) - 1 + (delta >= 0 ? 1 : -1);

    if (delta >= 0) {
      while (bi < bible.books.length) {
        const chs = bible.books[bi].c || [];
        if (ci < chs.length) {
          const vs = chs[ci] || [];
          if (vi < vs.length) break;
          ci++;
          vi = 0;
        } else {
          bi++;
          ci = 0;
          vi = 0;
        }
      }
      if (bi >= bible.books.length) return null;
    } else {
      while (bi >= 0) {
        const chs = bible.books[bi].c || [];
        if (ci >= 0 && vi >= 0) break;
        ci--;
        if (ci >= 0) {
          vi = (chs[ci] || []).length - 1;
        } else {
          bi--;
          if (bi >= 0) {
            const prevChs = bible.books[bi].c || [];
            ci = prevChs.length - 1;
            vi = ci >= 0 ? (prevChs[ci] || []).length - 1 : -1;
          }
        }
      }
      if (bi < 0 || ci < 0 || vi < 0) return null;
    }

    const book = bible.books[bi];
    const verseText = book.c[ci][vi];
    return {
      bookIdx: bi,
      bookName: book.n,
      chapter: ci + 1,
      verseStart: vi + 1,
      verseEnd: vi + 1,
      reference: `${book.n} ${ci + 1}:${vi + 1}`,
      version: bible.version || "RV1909",
      text: verseText
    };
  }

  function ensureNormalizedSearchIndex(bible) {
    if (bible && Array.isArray(bible._normIndex)) return bible._normIndex;
    const flat = [];
    for (let bi = 0; bi < bible.books.length; bi++) {
      const book = bible.books[bi];
      const chs = book.c || [];
      for (let ci = 0; ci < chs.length; ci++) {
        const vs = chs[ci] || [];
        for (let vi = 0; vi < vs.length; vi++) {
          const raw = vs[vi];
          if (raw) {
            flat.push({ bi, ci, vi, raw, norm: normalizeText(raw) });
          }
        }
      }
    }
    try {
      Object.defineProperty(bible, "_normIndex", { value: flat, enumerable: false, configurable: true });
    } catch (_) {}
    return flat;
  }

  function searchText(bible, query, maxResults) {
    if (!bible || !Array.isArray(bible.books)) return [];
    const limit = maxResults || 35;
    const qNorm = normalizeText(query);
    if (qNorm.length < 2) return [];
    const tokens = qNorm.split(" ").filter(t => t.length >= 2);
    if (!tokens.length) return [];

    const idx = ensureNormalizedSearchIndex(bible);
    const results = [];
    for (let i = 0; i < idx.length; i++) {
      const entry = idx[i];
      let allMatch = true;
      for (let k = 0; k < tokens.length; k++) {
        if (!entry.norm.includes(tokens[k])) { allMatch = false; break; }
      }
      if (allMatch) {
        const book = bible.books[entry.bi];
        results.push({
          bookIdx: entry.bi,
          bookName: book.n,
          chapter: entry.ci + 1,
          verseStart: entry.vi + 1,
          verseEnd: entry.vi + 1,
          reference: `${book.n} ${entry.ci + 1}:${entry.vi + 1}`,
          version: bible.version || "RV1909",
          text: entry.raw
        });
        if (results.length >= limit) return results;
      }
    }
    return results;
  }

  function decodeXmlEntities(str) {
    // Decodificar &amp; al FINAL para evitar doble decodificación (&amp;lt; -> <)
    return String(str || "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
        const cp = parseInt(h, 16);
        return (cp > 0 && cp <= 0x10FFFF) ? String.fromCodePoint(cp) : "";
      })
      .replace(/&#(\d+);/g, (_, n) => {
        const cp = Number(n);
        return (cp > 0 && cp <= 0x10FFFF) ? String.fromCodePoint(cp) : "";
      })
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();
  }

  function stripInlineXmlNoise(fragment) {
    return decodeXmlEntities(
      String(fragment || "")
        .replace(/<f\b[^>]*>[\s\S]*?<\/f>/gi, " ")
        .replace(/<x\b[^>]*>[\s\S]*?<\/x>/gi, " ")
        .replace(/<note\b[^>]*>[\s\S]*?<\/note>/gi, " ")
        .replace(/<rq\b[^>]*>[\s\S]*?<\/rq>/gi, " ")
        .replace(/<s\d?\b[^>]*>[\s\S]*?<\/s\d?>/gi, " ")
        .replace(/<[^>]+>/g, " ")
    ).replace(/\s+([,.;:!?»”)\]])/g, "$1")
     .replace(/([¡¿«“(\[])\s+/g, "$1")
     .trim();
  }

  // --------------------------------------------------------------------------
  // PARSER UNIVERSAL DE 6 FORMATOS (Zefania, OpenSong, OSIS, USFX, Beblia, JSON/FSB/CSV)
  // --------------------------------------------------------------------------
  function parseUsfxXml(xml, fallbackVer) {
    const booksByIdx = new Map();
    const bookRe = /<book\b[^>]*?\bid="([A-Z0-9]+)"[^>]*>([\s\S]*?)<\/book>/gi;
    let bm;
    while ((bm = bookRe.exec(xml)) !== null) {
      const code = bm[1].toUpperCase();
      const idx = USFM_CODES.indexOf(code);
      if (idx < 0) continue; // Ignora FRT, GLO, apocrifos no canonicos
      const body = bm[2];
      const tocMatch = body.match(/<toc\b[^>]*level="2"[^>]*>([\s\S]*?)<\/toc>/i) ||
                       body.match(/<h\b[^>]*>([\s\S]*?)<\/h>/i) ||
                       body.match(/<toc\b[^>]*level="1"[^>]*>([\s\S]*?)<\/toc>/i);
      const bookName = tocMatch ? decodeXmlEntities(tocMatch[1].replace(/<[^>]+>/g, "")) : CANONICAL_ES_NAMES[idx];

      // Recorrer marcadores <c id="N" /> y <v id="N" .../> ... <ve />
      const chaptersMap = new Map();
      let curChap = 0;
      const tokenRe = /<c\b[^>]*?\bid="(\d+)"[^>]*\/?>|<v\b[^>]*?\bid="(\d+)(?:-\d+)?"[^>]*\/?>([\s\S]*?)(?=<ve\b[^>]*\/?>|<v\b|<c\b|<\/book>|$)/gi;
      let tm;
      while ((tm = tokenRe.exec(body)) !== null) {
        if (tm[1]) {
          const parsedChap = parseInt(tm[1], 10);
          curChap = (parsedChap >= 1 && parsedChap <= 200) ? parsedChap : 0;
          if (curChap > 0 && !chaptersMap.has(curChap)) chaptersMap.set(curChap, []);
        } else if (tm[2] && curChap > 0) {
          const vNum = parseInt(tm[2], 10);
          if (vNum < 1 || vNum > 250) continue;
          const vText = stripInlineXmlNoise(tm[3]);
          if (vText) {
            const arr = chaptersMap.get(curChap);
            while (arr.length < vNum - 1) arr.push("");
            arr[vNum - 1] = arr[vNum - 1] ? (arr[vNum - 1] + " " + vText) : vText;
          }
        }
      }

      let maxChap = 0;
      for (const k of chaptersMap.keys()) { if (k > maxChap) maxChap = k; }
      const cArr = [];
      for (let c = 1; c <= maxChap; c++) {
        cArr.push(chaptersMap.get(c) || []);
      }
      if (cArr.length) {
        booksByIdx.set(idx, { n: bookName || CANONICAL_ES_NAMES[idx], c: cArr });
      }
    }

    const books = [];
    for (let i = 0; i < 66; i++) {
      if (booksByIdx.has(i)) books.push(booksByIdx.get(i));
    }
    if (!books.length) throw new Error("No se encontraron libros canonicos en el archivo USFX XML.");
    return { version: fallbackVer, title: fallbackVer, license: "Instalada desde USFX XML", books };
  }

  function parseOsisXml(xml, fallbackVer) {
    const booksByIdx = new Map();
    // Soporta tanto <verse osisID="Gen.1.1">texto</verse> como milestone <verse osisID="Gen.1.1" sID="..."/>texto<verse eID="..."/>
    const cleanXml = xml.replace(/<note\b[^>]*>[\s\S]*?<\/note>/gi, " ");

    const containerRe = /<verse\b[^>]*?\bosisID="([^"]+)"[^>]*>([\s\S]*?)<\/verse>/gi;
    const milestoneRe = /<verse\b[^>]*?\bosisID="([^"]+)"[^>]*?\bsID="([^"]+)"[^>]*\/>([\s\S]*?)<verse\b[^>]*?\beID="\2"[^>]*\/>/gi;

    const addVerse = (osisId, rawText) => {
      const firstId = osisId.trim().split(/\s+/)[0];
      const parts = firstId.split(".");
      if (parts.length < 3) return;
      const bKey = parts[0].toLowerCase();
      const idx = OSIS_MAP[bKey];
      if (idx === undefined) return;
      const chap = parseInt(parts[1], 10);
      const vNum = parseInt(parts[2], 10);
      if (!chap || !vNum) return;
      const txt = stripInlineXmlNoise(rawText);
      if (!txt) return;
      if (!booksByIdx.has(idx)) booksByIdx.set(idx, new Map());
      const chMap = booksByIdx.get(idx);
      if (!chMap.has(chap)) chMap.set(chap, []);
      const vArr = chMap.get(chap);
      while (vArr.length < vNum - 1) vArr.push("");
      vArr[vNum - 1] = txt;
    };

    let m;
    while ((m = milestoneRe.exec(cleanXml)) !== null) {
      addVerse(m[1], m[3]);
    }
    if (booksByIdx.size === 0) {
      while ((m = containerRe.exec(cleanXml)) !== null) {
        addVerse(m[1], m[2]);
      }
    }

    const books = [];
    for (let i = 0; i < 66; i++) {
      if (!booksByIdx.has(i)) continue;
      const chMap = booksByIdx.get(i);
      const maxCh = Math.max(0, ...Array.from(chMap.keys()));
      const cArr = [];
      for (let c = 1; c <= maxCh; c++) cArr.push(chMap.get(c) || []);
      books.push({ n: CANONICAL_ES_NAMES[i], c: cArr });
    }
    if (!books.length) throw new Error("No se encontraron versiculos validos en el archivo OSIS XML.");
    return { version: fallbackVer, title: fallbackVer, license: "Instalada desde OSIS XML", books };
  }

  function parseBebliaXml(xml, fallbackVer) {
    const books = [];
    const transMatch = xml.match(/<bible\b[^>]*translation="([^"]+)"/i);
    const bookRe = /<book\b[^>]*?(?:number="(\d+)"|name="([^"]+)")[^>]*>([\s\S]*?)<\/book>/gi;
    const chapRe = /<chapter\b[^>]*>([\s\S]*?)<\/chapter>/gi;
    const verseRe = /<verse\b[^>]*>([\s\S]*?)<\/verse>/gi;
    let bm;
    while ((bm = bookRe.exec(xml)) !== null) {
      const bNum = bm[1] ? parseInt(bm[1], 10) : books.length + 1;
      const bName = bm[2] ? decodeXmlEntities(bm[2]) : (CANONICAL_ES_NAMES[bNum - 1] || `Libro ${bNum}`);
      const cArr = [];
      let cm;
      chapRe.lastIndex = 0;
      while ((cm = chapRe.exec(bm[3])) !== null) {
        const vArr = [];
        let vm;
        verseRe.lastIndex = 0;
        while ((vm = verseRe.exec(cm[1])) !== null) {
          vArr.push(stripInlineXmlNoise(vm[1]));
        }
        if (vArr.length) cArr.push(vArr);
      }
      if (cArr.length) books.push({ n: bName, c: cArr });
    }
    if (!books.length) throw new Error("No se encontraron libros en Beblia XML.");
    const ver = fallbackVer;
    const title = transMatch ? decodeXmlEntities(transMatch[1]) : fallbackVer;
    return { version: ver, title, license: "Instalada desde Beblia XML", books };
  }

  function parseCsvBible(rawText, fallbackVer) {
    const lines = rawText.split(/\r?\n/).filter(l => l.trim().length > 0);
    const booksOrder = [];
    const booksMap = new Map();

    const parseCsvLine = (line) => {
      const out = [];
      let cur = "", inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if ((ch === "," || ch === ";" || ch === "\t") && !inQ) {
          out.push(cur.trim()); cur = "";
        } else {
          cur += ch;
        }
      }
      out.push(cur.trim());
      return out;
    };

    for (const line of lines) {
      const cols = parseCsvLine(line);
      if (cols.length < 4) continue;
      const chap = parseInt(cols[1], 10);
      const vers = parseInt(cols[2], 10);
      if (Number.isNaN(chap) || Number.isNaN(vers) || chap < 1 || vers < 1) continue; // salta cabecera
      const bName = cols[0].replace(/^"|"$/g, "").trim();
      const text = cols.slice(3).join(", ").replace(/^"|"$/g, "").trim();
      if (!bName || !text) continue;
      if (!booksMap.has(bName)) {
        booksMap.set(bName, new Map());
        booksOrder.push(bName);
      }
      const chMap = booksMap.get(bName);
      if (!chMap.has(chap)) chMap.set(chap, []);
      const vArr = chMap.get(chap);
      while (vArr.length < vers - 1) vArr.push("");
      vArr[vers - 1] = text;
    }

    const books = booksOrder.map(name => {
      const chMap = booksMap.get(name);
      const maxCh = Math.max(0, ...Array.from(chMap.keys()));
      const cArr = [];
      for (let c = 1; c <= maxCh; c++) cArr.push(chMap.get(c) || []);
      return { n: name, c: cArr };
    });
    if (!books.length) throw new Error("El archivo CSV no tiene el formato esperado: libro,capitulo,versiculo,texto");
    return { version: fallbackVer, title: fallbackVer, license: "Instalada desde CSV", books };
  }

  function parseImportedBible(rawText, fileName) {
    const fallbackVer = String(fileName || "LOCAL").replace(/\.[^.]+$/, "").toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 16) || "LOCAL";
    const trimmed = String(rawText || "").replace(/^\uFEFF/, "").trim();
    if (!trimmed) throw new Error("El archivo de Biblia esta vacio.");

    // Detectar archivos SQLite binarios para dar una guia humana clara en lugar de error criptico
    if (trimmed.startsWith("SQLite format 3")) {
      throw new Error("Este archivo es una base de datos SQLite binaria (.sqlite/.bblx). Conviertelo primero a Zefania XML, OpenSong XML, OSIS XML o CSV e instalalo aqui.");
    }

    // 1. JSON propio o .fsb
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      const parsed = JSON.parse(trimmed);
      // Esquema JVERA compacto { version, books: [{ n, c }] }
      if (parsed && Array.isArray(parsed.books) && parsed.books.length && parsed.books[0].n && Array.isArray(parsed.books[0].c)) {
        return {
          version: parsed.version || fallbackVer,
          title: parsed.title || parsed.version || fallbackVer,
          license: parsed.license || "Instalada localmente",
          books: parsed.books
        };
      }
      // Esquema JSON/FSB { name, books: [{ name, chapters: [{ number, verses: [{ number, value/text }] }] }] }
      if (parsed && Array.isArray(parsed.books) && parsed.books.length && Array.isArray(parsed.books[0].chapters)) {
        const books = parsed.books.map((b, idx) => {
          const chs = (b.chapters || []).map(ch => {
            if (Array.isArray(ch)) return ch;
            return (ch.verses || []).map(v => typeof v === "string" ? v : String(v.value ?? v.text ?? "").trim());
          });
          return { n: b.name || CANONICAL_ES_NAMES[idx] || `Libro ${idx + 1}`, c: chs };
        });
        return {
          version: parsed.abbreviation || parsed.version || fallbackVer,
          title: parsed.name || parsed.title || fallbackVer,
          license: parsed.copyright || "Instalada desde archivo .fsb/.json",
          books
        };
      }
      // Array JSON generico [{ name/abbrev, chapters: [[...]] }]
      if (Array.isArray(parsed) && parsed.length && Array.isArray(parsed[0].chapters)) {
        return {
          version: fallbackVer,
          title: fallbackVer,
          license: "Instalada localmente",
          books: parsed.map((b, idx) => ({ n: b.name || b.abbrev || CANONICAL_ES_NAMES[idx] || `Libro ${idx + 1}`, c: b.chapters }))
        };
      }
      throw new Error("Formato JSON/.fsb no reconocido.");
    }

    // 2. Formatos XML (USFX, OSIS, Beblia, Zefania, OpenSong)
    if (trimmed.startsWith("<")) {
      if (/<usfx\b/i.test(trimmed)) {
        return parseUsfxXml(trimmed, fallbackVer);
      }
      if (/<osis\b/i.test(trimmed) || /<osisText\b/i.test(trimmed)) {
        return parseOsisXml(trimmed, fallbackVer);
      }
      if (/<testament\b/i.test(trimmed) && /<book\b/i.test(trimmed) && /<verse\b/i.test(trimmed)) {
        return parseBebliaXml(trimmed, fallbackVer);
      }

      const books = [];
      const isZefania = /<BIBLEBOOK\b/i.test(trimmed);
      const bookRe = isZefania
        ? /<BIBLEBOOK\b[^>]*?(?:bname|bsname)="([^"]+)"[^>]*>([\s\S]*?)<\/BIBLEBOOK>/gi
        : /<b\b[^>]*?\bn="([^"]+)"[^>]*>([\s\S]*?)<\/b>/gi;
      const chapRe = isZefania
        ? /<CHAPTER\b[^>]*>([\s\S]*?)<\/CHAPTER>/gi
        : /<c\b[^>]*>([\s\S]*?)<\/c>/gi;
      const verseRe = isZefania
        ? /<VERS\b[^>]*>([\s\S]*?)<\/VERS>/gi
        : /<v\b[^>]*>([\s\S]*?)<\/v>/gi;

      let bm;
      while ((bm = bookRe.exec(trimmed)) !== null) {
        const bName = decodeXmlEntities(bm[1]);
        const bBody = bm[2];
        const chArr = [];
        let cm;
        chapRe.lastIndex = 0;
        while ((cm = chapRe.exec(bBody)) !== null) {
          const vArr = [];
          let vm;
          verseRe.lastIndex = 0;
          while ((vm = verseRe.exec(cm[1])) !== null) {
            vArr.push(stripInlineXmlNoise(vm[1]));
          }
          if (vArr.length) chArr.push(vArr);
        }
        if (chArr.length) books.push({ n: bName, c: chArr });
      }

      if (!books.length) {
        throw new Error("XML no reconocido. Formatos compatibles: Zefania XML, OpenSong XML, OSIS XML, USFX XML y Beblia XML.");
      }
      const zefTitle = trimmed.match(/<XMLBIBLE\b[^>]*biblename="([^"]+)"/i);
      return {
        version: fallbackVer,
        title: zefTitle ? decodeXmlEntities(zefTitle[1]) : fallbackVer,
        license: isZefania ? "Instalada desde Zefania XML" : "Instalada desde OpenSong XML",
        books
      };
    }

    // 3. CSV (libro,capitulo,versiculo,texto)
    if (/,|;|\t/.test(trimmed)) {
      return parseCsvBible(trimmed, fallbackVer);
    }

    throw new Error("Formato no soportado. Usa .xml (Zefania, OpenSong, OSIS, USFX, Beblia), .json, .fsb o .csv.");
  }

  // Gestor de carga lazy con cache en memoria
  const cache = new Map();

  async function loadBibleUrl(url, fetchOpts) {
    if (cache.has(url)) return cache.get(url);
    const resp = await fetch(url, fetchOpts || {});
    if (!resp.ok) throw new Error("No se pudo cargar la Biblia local: " + url);
    const txt = await resp.text();
    const parsed = parseImportedBible(txt, url.split("/").pop());
    cache.set(url, parsed);
    return parsed;
  }

  function clearCacheForUrl(url) {
    if (url) cache.delete(url);
    else cache.clear();
  }

  global.JVERA_BIBLE = {
    CANONICAL_ES_NAMES,
    BOOK_ALIASES,
    normalizeText,
    findBookIndex,
    parseReference,
    buildMultiVerseHit,
    lookupSamePassage,
    stepVerse,
    searchText,
    parseImportedBible,
    loadBibleUrl,
    clearCacheForUrl
  };
})(typeof window !== "undefined" ? window : globalThis);
