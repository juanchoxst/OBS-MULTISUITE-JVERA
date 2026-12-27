/* ==========================================================================
   JVERA Overlays Studio — Motor Biblico Pro 100% Offline (v1.0.1)
   - Deteccion y decodificacion nativa (sin dependencias):
     UTF-8, UTF-8 BOM, UTF-16 LE/BE, Windows-1252 e ISO-8859-1,
     respetando declaraciones XML <?xml ... encoding="..."?> y correccion manual
   - Parser XML de flujo con soporte real de CDATA, comentarios, entidades
     XML/HTML/numericas (incl. CP1252), etiquetas anidadas y saltos de linea
   - Formatos soportados:
     1) Zefania XML (<XMLBIBLE><BIBLEBOOK><CHAPTER><VERS>)
     2) OpenSong XML (<bible><b><c><v>)
     3) OSIS XML (<osis>/<osisText>, contenedor y milestone)
     4) USFX XML (<usfx>, eBible.org)
     5) Beblia / XML generico (<bible>[<testament>]<book><chapter><verse>)
     6) JSON / .fsb (JVERA, FSB, arreglo de libros, arreglo plano de versiculos)
     7) CSV / TSV (RFC 4180 con delimitador unico y celdas multilinea)
   - Fidelidad absoluta: preserva numeracion explicita de libros, capitulos
     y versiculos sin inventar, completar ni desplazar pasajes ausentes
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

  // Alias canonicos en espanol, ingles y portugues (66 libros en orden estandar 0..65)
  const BOOK_ALIASES = [
    ["genesis", "gen", "gn", "ge"],
    ["exodo", "exodus", "exod", "ex", "exo"],
    ["levitico", "leviticus", "lev", "lv", "le"],
    ["numeros", "numbers", "num", "nm", "nu"],
    ["deuteronomio", "deuteronomy", "deut", "dt", "deu"],
    ["josue", "joshua", "josh", "jos", "js"],
    ["jueces", "juizes", "judges", "judg", "jue", "juec", "jc", "jz"],
    ["rut", "rute", "rt", "ruth"],
    ["1 samuel", "1samuel", "1sam", "1sa", "1 s", "1s", "1 sam", "i samuel", "primera de samuel", "1 de samuel", "1sm"],
    ["2 samuel", "2samuel", "2sam", "2sa", "2 s", "2s", "2 sam", "ii samuel", "segunda de samuel", "2 de samuel", "2sm"],
    ["1 reyes", "1reyes", "1 reis", "1reis", "1 kings", "1kings", "1kgs", "1ki", "1rey", "1re", "1 r", "1r", "1 rey", "i reyes", "1rs"],
    ["2 reyes", "2reyes", "2 reis", "2reis", "2 kings", "2kings", "2kgs", "2ki", "2rey", "2re", "2 r", "2r", "2 rey", "ii reyes", "2rs"],
    ["1 cronicas", "1cronicas", "1 chronicles", "1chr", "1ch", "1cron", "1cr", "1 cro", "1 cr", "i cronicas"],
    ["2 cronicas", "2cronicas", "2 chronicles", "2chr", "2ch", "2cron", "2cr", "2 cro", "2 cr", "ii cronicas"],
    ["esdras", "ezra", "esd", "ezr", "ed"],
    ["nehemias", "neemias", "nehemiah", "neh", "ne"],
    ["ester", "esther", "esth", "est", "et"],
    ["job", "jo", "jb"],
    ["salmos", "salmo", "psalms", "psalm", "sal", "sl", "ps", "psa"],
    ["proverbios", "proverbs", "prov", "pr", "pro", "pv"],
    ["eclesiastes", "ecclesiastes", "eccl", "ecl", "ec", "ecles"],
    ["cantares", "cantar de los cantares", "canticos", "cantico dos canticos", "song of solomon", "song of songs", "song", "cant", "cnt", "ct", "sng"],
    ["isaias", "isaiah", "isa", "is"],
    ["jeremias", "jeremiah", "jer", "jr"],
    ["lamentaciones", "lamentacoes", "lamentations", "lam", "lm"],
    ["ezequiel", "ezekiel", "ezek", "ezeq", "eze", "ez"],
    ["daniel", "dan", "dn"],
    ["oseas", "oseias", "hosea", "hos", "os", "ose"],
    ["joel", "jl", "joe", "jol"],
    ["amos", "am", "amo"],
    ["abdias", "obadias", "obadiah", "obad", "abd", "ab", "oba", "ob"],
    ["jonas", "jonah", "jon", "jn"],
    ["miqueas", "miqueias", "micah", "miq", "mi", "mic", "mq"],
    ["nahum", "naum", "nah", "na", "nam"],
    ["habacuc", "habacuque", "habakkuk", "hab", "hc"],
    ["sofonias", "zephaniah", "zeph", "sof", "sf", "zep"],
    ["hageo", "ageu", "haggai", "hag", "hg", "ag"],
    ["zacarias", "zechariah", "zech", "zac", "zc", "zec"],
    ["malaquias", "malachi", "mal", "ml"],
    ["mateo", "mateus", "matthew", "matt", "mat", "mt"],
    ["marcos", "mark", "mar", "mc", "mr", "mk", "mrk"],
    ["lucas", "luke", "luc", "lc", "lk", "luk"],
    ["juan", "joao", "john", "jua", "jn", "jhn"],
    ["hechos", "atos", "atos dos apostolos", "hechos de los apostolos", "acts", "hech", "hch", "hec", "act", "at"],
    ["romanos", "romans", "rom", "ro", "rm"],
    ["1 corintios", "1corintios", "1 corinthians", "1cor", "1co", "1 cor", "i corintios"],
    ["2 corintios", "2corintios", "2 corinthians", "2cor", "2co", "2 cor", "ii corintios"],
    ["galatas", "galatians", "gal", "ga", "gl"],
    ["efesios", "ephesians", "eph", "ef", "efe"],
    ["filipenses", "philippians", "phil", "php", "fil", "flp", "fp", "filip"],
    ["colosenses", "colossenses", "colossians", "col", "cl"],
    ["1 tesalonicenses", "1tesalonicenses", "1 tessalonicenses", "1tessalonicenses", "1 thessalonians", "1thess", "1th", "1tes", "1ts", "1 tes", "i tesalonicenses"],
    ["2 tesalonicenses", "2tesalonicenses", "2 tessalonicenses", "2tessalonicenses", "2 thessalonians", "2thess", "2th", "2tes", "2ts", "2 tes", "ii tesalonicenses"],
    ["1 timoteo", "1timoteo", "1 timothy", "1tim", "1ti", "1 tim", "i timoteo", "1tm"],
    ["2 timoteo", "2timoteo", "2 timothy", "2tim", "2ti", "2 tim", "ii timoteo", "2tm"],
    ["tito", "titus", "tit", "tt"],
    ["filemon", "filemom", "philemon", "phlm", "phm", "flm", "filem", "fm"],
    ["hebreos", "hebreus", "hebrews", "heb", "he", "hb"],
    ["santiago", "tiago", "james", "jas", "stg", "sant", "st", "tg"],
    ["1 pedro", "1pedro", "1 peter", "1pet", "1ped", "1pe", "1p", "1 pe", "1 ped", "i pedro"],
    ["2 pedro", "2pedro", "2 peter", "2pet", "2ped", "2pe", "2p", "2 pe", "2 ped", "ii pedro"],
    ["1 juan", "1juan", "1 joao", "1joao", "1 john", "1john", "1jn", "1jua", "1 jn", "1 juan", "i juan"],
    ["2 juan", "2juan", "2 joao", "2joao", "2 john", "2john", "2jn", "2jua", "2 jn", "2 juan", "ii juan"],
    ["3 juan", "3juan", "3 joao", "3joao", "3 john", "3john", "3jn", "3jua", "3 jn", "3 juan", "iii juan"],
    ["judas", "jude", "jud", "jd"],
    ["apocalipsis", "apocalipse", "revelation", "apoc", "ap", "apo", "rev"]
  ];
  // Corregir ambiguedad: "jn" pertenece a Juan (42), no a Jonas (31)
  BOOK_ALIASES[31] = ["jonas", "jonah", "jon"];

  const SUPPORTED_ENCODINGS = [
    { id: "auto", label: "Automática (recomendada)" },
    { id: "utf-8", label: "UTF-8" },
    { id: "utf-16le", label: "UTF-16 LE" },
    { id: "utf-16be", label: "UTF-16 BE" },
    { id: "windows-1252", label: "Windows-1252 (ANSI)" },
    { id: "iso-8859-1", label: "ISO-8859-1 (Latin-1)" }
  ];

  // Tabla exacta Windows-1252 para rango 0x80..0x9F (ISO-8859-1 es identidad 1:1)
  const CP1252_80_9F = [
    0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021,
    0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x008D, 0x017D, 0x008F,
    0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014,
    0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x009D, 0x017E, 0x0178
  ];

  const CP1252_PRINTABLE_BYTES = new Set([
    0x80, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8A, 0x8B, 0x8C, 0x8E,
    0x91, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9A, 0x9B, 0x9C, 0x9E, 0x9F
  ]);

  // Entidades HTML/XML frecuentes en Biblias en espanol, portugues, ingles y lenguas latinas
  const HTML_NAMED_ENTITIES = {
    lt: "<", gt: ">", amp: "&", quot: '"', apos: "'",
    nbsp: " ", thinsp: " ", ensp: " ", emsp: " ",
    iexcl: "¡", iquest: "¿", laquo: "«", raquo: "»",
    lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
    sbquo: "‚", bdquo: "„", lsaquo: "‹", rsaquo: "›",
    ndash: "–", mdash: "—", hellip: "…", bull: "•", middot: "·",
    copy: "©", reg: "®", trade: "™", deg: "°", ordm: "º", ordf: "ª",
    sect: "§", para: "¶", dagger: "†", Dagger: "‡", prime: "′", Prime: "″",
    shy: "", zwj: "\u200D", zwnj: "\u200C",
    aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", yacute: "ý",
    Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Yacute: "Ý",
    agrave: "à", egrave: "è", igrave: "ì", ograve: "ò", ugrave: "ù",
    Agrave: "À", Egrave: "È", Igrave: "Ì", Ograve: "Ò", Ugrave: "Ù",
    acirc: "â", ecirc: "ê", icirc: "î", ocirc: "ô", ucirc: "û",
    Acirc: "Â", Ecirc: "Ê", Icirc: "Î", Ocirc: "Ô", Ucirc: "Û",
    atilde: "ã", ntilde: "ñ", otilde: "õ",
    Atilde: "Ã", Ntilde: "Ñ", Otilde: "Õ",
    auml: "ä", euml: "ë", iuml: "ï", ouml: "ö", uuml: "ü", yuml: "ÿ",
    Auml: "Ä", Euml: "Ë", Iuml: "Ï", Ouml: "Ö", Uuml: "Ü", Yuml: "Ÿ",
    ccedil: "ç", Ccedil: "Ç", aelig: "æ", AElig: "Æ", oelig: "œ", OElig: "Œ",
    szlig: "ß", aring: "å", Aring: "Å", oslash: "ø", Oslash: "Ø"
  };

  function hasVerseText(v) {
    return typeof v === "string" && v.trim().length > 0;
  }

  function normalizeText(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[ªº]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function formatEncodingLabel(enc) {
    switch (enc) {
      case "utf-8": return "UTF-8";
      case "utf-8-bom": return "UTF-8 (BOM)";
      case "utf-16le": return "UTF-16 LE";
      case "utf-16be": return "UTF-16 BE";
      case "windows-1252": return "Windows-1252";
      case "iso-8859-1": return "ISO-8859-1";
      default: return String(enc || "UTF-8").toUpperCase();
    }
  }

  function normalizeEncodingName(rawName, utf16Fallback) {
    const k = String(rawName || "").trim().toLowerCase().replace(/[_\s]+/g, "-");
    if (!k) return null;
    if (k === "utf-8" || k === "utf8") return "utf-8";
    if (k === "utf-8-bom" || k === "utf8-bom") return "utf-8-bom";
    if (k === "utf-16le" || k === "utf16le" || k === "ucs-2le") return "utf-16le";
    if (k === "utf-16be" || k === "utf16be" || k === "ucs-2be") return "utf-16be";
    if (k === "utf-16" || k === "utf16" || k === "ucs-2" || k === "ucs2") return utf16Fallback || "utf-16le";
    if (k === "windows-1252" || k === "cp1252" || k === "win-1252" || k === "win1252" || k === "ansi" || k === "x-cp1252" || k === "ms-ansi") {
      return "windows-1252";
    }
    if (k === "iso-8859-1" || k === "iso8859-1" || k === "latin1" || k === "latin-1" || k === "l1" || k === "csisolatin1" || k === "iso-8859-15" || k === "latin9") {
      return "iso-8859-1";
    }
    return null;
  }

  // --------------------------------------------------------------------------
  // DECODIFICADORES DE BYTES PUROS EN JS (0 DEPENDENCIAS, 100% DETERMINISTAS)
  // --------------------------------------------------------------------------
  function decodeUtf8Bytes(bytes, startOffset, strict) {
    const len = bytes.length;
    const chunks = [];
    let out = "";
    let hasNonAscii = false;
    let invalidCount = 0;

    for (let i = startOffset || 0; i < len; ) {
      const b0 = bytes[i];
      if (b0 < 0x80) {
        out += String.fromCharCode(b0);
        i++;
      } else if (b0 >= 0xC2 && b0 <= 0xDF) {
        if (i + 1 >= len) {
          if (strict) return { ok: false };
          invalidCount++; out += "\uFFFD"; i++;
        } else {
          const b1 = bytes[i + 1];
          if ((b1 & 0xC0) !== 0x80) {
            if (strict) return { ok: false };
            invalidCount++; out += "\uFFFD"; i++;
          } else {
            hasNonAscii = true;
            out += String.fromCharCode(((b0 & 0x1F) << 6) | (b1 & 0x3F));
            i += 2;
          }
        }
      } else if (b0 >= 0xE0 && b0 <= 0xEF) {
        if (i + 2 >= len) {
          if (strict) return { ok: false };
          invalidCount++; out += "\uFFFD"; i++;
        } else {
          const b1 = bytes[i + 1], b2 = bytes[i + 2];
          const validSecond = (b0 === 0xE0) ? (b1 >= 0xA0 && b1 <= 0xBF)
            : (b0 === 0xED) ? (b1 >= 0x80 && b1 <= 0x9F)
            : ((b1 & 0xC0) === 0x80);
          if (!validSecond || (b2 & 0xC0) !== 0x80) {
            if (strict) return { ok: false };
            invalidCount++; out += "\uFFFD"; i++;
          } else {
            hasNonAscii = true;
            out += String.fromCharCode(((b0 & 0x0F) << 12) | ((b1 & 0x3F) << 6) | (b2 & 0x3F));
            i += 3;
          }
        }
      } else if (b0 >= 0xF0 && b0 <= 0xF4) {
        if (i + 3 >= len) {
          if (strict) return { ok: false };
          invalidCount++; out += "\uFFFD"; i++;
        } else {
          const b1 = bytes[i + 1], b2 = bytes[i + 2], b3 = bytes[i + 3];
          const validSecond = (b0 === 0xF0) ? (b1 >= 0x90 && b1 <= 0xBF)
            : (b0 === 0xF4) ? (b1 >= 0x80 && b1 <= 0x8F)
            : ((b1 & 0xC0) === 0x80);
          if (!validSecond || (b2 & 0xC0) !== 0x80 || (b3 & 0xC0) !== 0x80) {
            if (strict) return { ok: false };
            invalidCount++; out += "\uFFFD"; i++;
          } else {
            hasNonAscii = true;
            const cp = ((b0 & 0x07) << 18) | ((b1 & 0x3F) << 12) | ((b2 & 0x3F) << 6) | (b3 & 0x3F);
            const adj = cp - 0x10000;
            out += String.fromCharCode(0xD800 + (adj >> 10), 0xDC00 + (adj & 0x3FF));
            i += 4;
          }
        }
      } else {
        if (strict) return { ok: false };
        invalidCount++; out += "\uFFFD"; i++;
      }

      if (out.length >= 16384) {
        chunks.push(out);
        out = "";
      }
    }
    if (out) chunks.push(out);
    return { ok: true, text: chunks.join(""), hasNonAscii, invalidCount };
  }

  function decodeUtf16Bytes(bytes, startOffset, littleEndian) {
    const start = startOffset || 0;
    const len = bytes.length;
    const chunks = [];
    let out = "";
    const oddTrailing = ((len - start) % 2) !== 0;
    const end = oddTrailing ? len - 1 : len;

    for (let i = start; i < end; i += 2) {
      const codeUnit = littleEndian
        ? (bytes[i] | (bytes[i + 1] << 8))
        : ((bytes[i] << 8) | bytes[i + 1]);
      out += String.fromCharCode(codeUnit);
      if (out.length >= 16384) {
        chunks.push(out);
        out = "";
      }
    }
    if (out) chunks.push(out);
    return { text: chunks.join(""), oddTrailing };
  }

  function decodeSingleByte(bytes, startOffset, isWindows1252) {
    const chunks = [];
    let out = "";
    for (let i = startOffset || 0; i < bytes.length; i++) {
      const b = bytes[i];
      const cp = (isWindows1252 && b >= 0x80 && b <= 0x9F) ? CP1252_80_9F[b - 0x80] : b;
      out += String.fromCharCode(cp);
      if (out.length >= 16384) {
        chunks.push(out);
        out = "";
      }
    }
    if (out) chunks.push(out);
    return chunks.join("");
  }

  function detectNullUtf16Heuristic(bytes) {
    const sampleLen = Math.min(bytes.length, 1024);
    if (sampleLen < 8) return null;
    let evenZeros = 0, oddZeros = 0, pairs = Math.floor(sampleLen / 2);
    for (let i = 0; i < pairs * 2; i += 2) {
      if (bytes[i] === 0) evenZeros++;
      if (bytes[i + 1] === 0) oddZeros++;
    }
    const evenRatio = evenZeros / pairs;
    const oddRatio = oddZeros / pairs;
    if (oddRatio >= 0.30 && evenRatio <= 0.05) return "utf-16le";
    if (evenRatio >= 0.30 && oddRatio <= 0.05) return "utf-16be";
    return null;
  }

  function extractXmlDeclaredEncoding(headerText) {
    const m = String(headerText || "").match(/^\s*<\?xml\b[^>]*?\bencoding\s*=\s*["']([^"']+)["'][^>]*\?>/i);
    return m ? m[1].trim() : null;
  }

  function hasStrongMojibake(text) {
    // Secuencias tipicas de UTF-8 decodificado por error como ISO-8859-1 / Windows-1252
    const sample = String(text || "").slice(0, 120000);
    const matches = sample.match(/(?:Ã[\xA0-\xBF¡¢£¤¥¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿\u0080-\u009F]|Â[¡¿«»°ºª]|â€[“”‘’—–…])/g);
    return Boolean(matches && matches.length >= 2);
  }

  function checkBinarySignatures(bytes) {
    if (bytes.length >= 16) {
      // "SQLite format 3\0"
      const sig = [0x53,0x51,0x4C,0x69,0x74,0x65,0x20,0x66,0x6F,0x72,0x6D,0x61,0x74,0x20,0x33,0x00];
      let isSqlite = true;
      for (let i = 0; i < sig.length; i++) {
        if (bytes[i] !== sig[i]) { isSqlite = false; break; }
      }
      if (isSqlite) {
        throw new Error("Este archivo es una base de datos SQLite binaria (.sqlite/.bblx). Conviértelo primero a Zefania XML, OpenSong XML, OSIS XML, JSON o CSV e instálalo aquí.");
      }
    }
    if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4B && (bytes[2] === 0x03 || bytes[2] === 0x05)) {
      throw new Error("Este archivo está comprimido en formato ZIP. Descomprímelo primero para importar el archivo .xml, .json o .csv interno.");
    }
  }

  function decodeBibleBytes(input, encodingOverride) {
    const warnings = [];
    const overrideNorm = (encodingOverride && encodingOverride !== "auto")
      ? normalizeEncodingName(encodingOverride, "utf-16le")
      : null;

    if (typeof input === "string") {
      if (input.startsWith("SQLite format 3")) {
        throw new Error("Este archivo es una base de datos SQLite binaria (.sqlite/.bblx). Conviértelo primero a Zefania XML, OpenSong XML, OSIS XML, JSON o CSV e instálalo aquí.");
      }
      const hadBom = input.charCodeAt(0) === 0xFEFF;
      const cleanStr = hadBom ? input.slice(1) : input;
      const rawDecl = extractXmlDeclaredEncoding(cleanStr.slice(0, 512));
      const xmlDeclaredEncoding = rawDecl ? normalizeEncodingName(rawDecl, "utf-16le") : null;
      let ambiguous = false;
      if (cleanStr.includes("\uFFFD")) {
        ambiguous = true;
        warnings.push("El texto contiene caracteres de reemplazo (); la codificación original podría ser incorrecta.");
      }
      if (hasStrongMojibake(cleanStr)) {
        ambiguous = true;
        warnings.push("Se detectaron posibles caracteres acentuados corruptos (mojibake). Verifica la codificación del archivo.");
      }
      return {
        text: cleanStr,
        encoding: hadBom ? "utf-8-bom" : "utf-8",
        encodingLabel: formatEncodingLabel(hadBom ? "utf-8-bom" : "utf-8"),
        encodingSource: hadBom ? "bom" : "string",
        xmlDeclaredEncoding,
        ambiguous,
        warnings
      };
    }

    const bytes = input instanceof Uint8Array
      ? input
      : (input instanceof ArrayBuffer ? new Uint8Array(input)
      : (ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : null));

    if (!bytes) {
      throw new Error("Entrada de archivo de Biblia no válida.");
    }
    if (!bytes.length) {
      throw new Error("El archivo de Biblia está vacío.");
    }

    checkBinarySignatures(bytes);

    // 1. Detectar BOM
    let bomEnc = null;
    let bomOffset = 0;
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
      bomEnc = "utf-8-bom"; bomOffset = 3;
    } else if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
      bomEnc = "utf-16le"; bomOffset = 2;
    } else if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
      bomEnc = "utf-16be"; bomOffset = 2;
    }

    // 2. Detectar UTF-16 sin BOM mediante patron de bytes nulos
    const nullUtf16 = bomEnc ? null : detectNullUtf16Heuristic(bytes);

    // 2b. Detectar archivos binarios/cifrados propietarios (p. ej. .bib cifrados) cuando no son UTF-16
    if (!bomEnc && !nullUtf16) {
      const sampleLen = Math.min(bytes.length, 2048);
      let controlBytes = 0;
      for (let i = 0; i < sampleLen; i++) {
        const b = bytes[i];
        if ((b < 0x20 && b !== 0x09 && b !== 0x0A && b !== 0x0D && b !== 0x0C) || b === 0x7F) {
          controlBytes++;
        }
      }
      if (sampleLen >= 32 && (controlBytes / sampleLen) >= 0.03) {
        throw new Error("Este archivo parece ser un módulo binario o cifrado propietario (no contiene texto bíblico legible). Usa un archivo en formato estándar abierto (.xml Zefania/OpenSong/OSIS/USFX/Beblia, .json, .fsb o .csv/.tsv).");
      }
    }

    // 3. Inspeccionar declaracion XML <?xml ... encoding="..."?>
    const probeLen = Math.min(bytes.length, 512);
    const probeSlice = bytes.subarray(bomOffset, Math.min(bytes.length, bomOffset + probeLen));
    let probeHeader = "";
    if (bomEnc === "utf-16le" || nullUtf16 === "utf-16le") {
      probeHeader = decodeUtf16Bytes(probeSlice, 0, true).text;
    } else if (bomEnc === "utf-16be" || nullUtf16 === "utf-16be") {
      probeHeader = decodeUtf16Bytes(probeSlice, 0, false).text;
    } else {
      probeHeader = decodeSingleByte(probeSlice, 0, false);
    }
    const rawXmlDecl = extractXmlDeclaredEncoding(probeHeader);
    const xmlDeclaredEncoding = rawXmlDecl
      ? normalizeEncodingName(rawXmlDecl, (bomEnc === "utf-16be" || nullUtf16 === "utf-16be") ? "utf-16be" : "utf-16le")
      : null;

    // Contar bytes de control/CP1252 y bytes altos (>= 0x80)
    let hasHighBytes = false;
    let hasCp1252Range = false;
    for (let i = bomOffset; i < bytes.length; i++) {
      const b = bytes[i];
      if (b >= 0x80) {
        hasHighBytes = true;
        if (CP1252_PRINTABLE_BYTES.has(b)) hasCp1252Range = true;
      }
    }

    let chosenEnc = "utf-8";
    let encodingSource = "heuristic";
    let ambiguous = false;
    let decodedText = "";

    const decodeWith = (enc, useBomOffset) => {
      const off = useBomOffset ? bomOffset : 0;
      if (enc === "utf-8" || enc === "utf-8-bom") {
        const res = decodeUtf8Bytes(bytes, off, false);
        if (res.invalidCount > 0) {
          ambiguous = true;
          warnings.push(`Se encontraron ${res.invalidCount} secuencia(s) de bytes inválidas para UTF-8; prueba Windows-1252 o ISO-8859-1 si notas símbolos rotos.`);
        }
        return res.text;
      }
      if (enc === "utf-16le" || enc === "utf-16be") {
        const res = decodeUtf16Bytes(bytes, off, enc === "utf-16le");
        if (res.oddTrailing) {
          warnings.push("El archivo UTF-16 tiene una longitud impar de bytes; se omitió el último byte incompleto.");
        }
        return res.text;
      }
      if (enc === "windows-1252") {
        return decodeSingleByte(bytes, off, true);
      }
      return decodeSingleByte(bytes, off, false);
    };

    if (overrideNorm) {
      // Correccion manual elegida por el usuario
      chosenEnc = (overrideNorm === "utf-8" && bomEnc === "utf-8-bom") ? "utf-8-bom" : overrideNorm;
      encodingSource = "manual";
      const stripBom = (bomEnc === "utf-8-bom" && (chosenEnc === "utf-8" || chosenEnc === "utf-8-bom")) ||
                       (bomEnc === "utf-16le" && chosenEnc === "utf-16le") ||
                       (bomEnc === "utf-16be" && chosenEnc === "utf-16be");
      decodedText = decodeWith(chosenEnc, stripBom);
      if (decodedText.charCodeAt(0) === 0xFEFF) decodedText = decodedText.slice(1);
    } else if (bomEnc) {
      chosenEnc = bomEnc;
      encodingSource = "bom";
      if (bomEnc === "utf-8-bom") {
        const strictUtf8 = decodeUtf8Bytes(bytes, bomOffset, true);
        if (strictUtf8.ok) {
          decodedText = strictUtf8.text;
        } else {
          // BOM UTF-8 pero bytes no UTF-8 -> fallback seguro con aviso
          chosenEnc = hasCp1252Range ? "windows-1252" : "iso-8859-1";
          ambiguous = true;
          warnings.push(`El archivo tiene BOM UTF-8 pero contiene bytes inválidos para UTF-8; se aplicó ${formatEncodingLabel(chosenEnc)}. Verifica la muestra o cambia la codificación manualmente.`);
          decodedText = decodeWith(chosenEnc, true);
        }
      } else {
        decodedText = decodeWith(bomEnc, true);
      }
      if (xmlDeclaredEncoding && xmlDeclaredEncoding !== chosenEnc && !(xmlDeclaredEncoding === "utf-8" && chosenEnc === "utf-8-bom")) {
        ambiguous = true;
        warnings.push(`El BOM indica ${formatEncodingLabel(chosenEnc)}, pero la declaración XML indica "${rawXmlDecl}". Puedes cambiar la codificación manualmente si los acentos no coinciden.`);
      }
    } else if (nullUtf16) {
      chosenEnc = nullUtf16;
      encodingSource = (xmlDeclaredEncoding === "utf-16le" || xmlDeclaredEncoding === "utf-16be") ? "xml-declaration" : "heuristic";
      decodedText = decodeWith(chosenEnc, false);
      if (decodedText.charCodeAt(0) === 0xFEFF) decodedText = decodedText.slice(1);
    } else if (xmlDeclaredEncoding) {
      encodingSource = "xml-declaration";
      if (xmlDeclaredEncoding === "utf-8") {
        const strictUtf8 = decodeUtf8Bytes(bytes, 0, true);
        if (strictUtf8.ok) {
          chosenEnc = "utf-8";
          decodedText = strictUtf8.text;
        } else {
          chosenEnc = hasCp1252Range ? "windows-1252" : "iso-8859-1";
          ambiguous = true;
          warnings.push(`La declaración XML indica UTF-8, pero los bytes no son UTF-8 válidos; se detectó ${formatEncodingLabel(chosenEnc)}. Verifica los acentos en la muestra.`);
          decodedText = decodeWith(chosenEnc, false);
        }
      } else if (xmlDeclaredEncoding === "utf-16le" || xmlDeclaredEncoding === "utf-16be") {
        chosenEnc = xmlDeclaredEncoding;
        decodedText = decodeWith(chosenEnc, false);
      } else {
        chosenEnc = xmlDeclaredEncoding; // windows-1252 o iso-8859-1
        decodedText = decodeWith(chosenEnc, false);
        if (chosenEnc === "iso-8859-1" && hasCp1252Range) {
          ambiguous = true;
          warnings.push("La declaración XML indica ISO-8859-1, pero existen bytes del rango Windows-1252 (comillas tipográficas o guiones). Si ves caracteres extraños, selecciona Windows-1252.");
        }
        // Verificar si realmente esta en UTF-8 aunque la cabecera XML diga ISO-8859-1 / Windows-1252
        if (hasHighBytes && hasStrongMojibake(decodedText)) {
          const strictUtf8 = decodeUtf8Bytes(bytes, 0, true);
          if (strictUtf8.ok && strictUtf8.hasNonAscii) {
            ambiguous = true;
            warnings.push(`La declaración XML indica "${rawXmlDecl}", pero el texto parece codificado realmente en UTF-8 (acentos alterados). Cambia la codificación a UTF-8 para corregirlo.`);
          }
        }
      }
    } else {
      // Sin BOM ni declaracion XML: validar UTF-8 estricto primero
      const strictUtf8 = decodeUtf8Bytes(bytes, 0, true);
      if (strictUtf8.ok) {
        chosenEnc = "utf-8";
        encodingSource = "heuristic";
        decodedText = strictUtf8.text;
      } else if (hasCp1252Range) {
        chosenEnc = "windows-1252";
        encodingSource = "heuristic";
        ambiguous = true;
        decodedText = decodeWith("windows-1252", false);
        warnings.push("Archivo sin declaración de codificación detectado automáticamente como Windows-1252. Revisa los acentos y signos en la muestra.");
      } else {
        chosenEnc = "iso-8859-1";
        encodingSource = "heuristic";
        ambiguous = true;
        decodedText = decodeWith("iso-8859-1", false);
        warnings.push("Archivo sin declaración de codificación detectado como ISO-8859-1 (Latin-1). Si ves símbolos extraños, cambia a Windows-1252 manualmente.");
      }
    }

    if (!overrideNorm && rawXmlDecl && !xmlDeclaredEncoding) {
      ambiguous = true;
      warnings.push(`Declaración de codificación XML poco común ("${rawXmlDecl}"). Se decodificó como ${formatEncodingLabel(chosenEnc)}; revisa la muestra.`);
    }
    if (decodedText.includes("\uFFFD")) {
      ambiguous = true;
      if (!warnings.some(w => w.includes("reemplazo") || w.includes("inválidas"))) {
        warnings.push("Se detectaron caracteres de reemplazo (). Prueba seleccionar otra codificación manualmente.");
      }
    }

    return {
      text: decodedText,
      encoding: chosenEnc,
      encodingLabel: formatEncodingLabel(chosenEnc),
      encodingSource,
      xmlDeclaredEncoding,
      ambiguous,
      warnings
    };
  }

  // --------------------------------------------------------------------------
  // DECODIFICADOR SINGLE-PASS DE ENTIDADES XML / HTML / NUMERICAS (INCL. CP1252)
  // --------------------------------------------------------------------------
  function decodeXmlEntities(str) {
    return String(str || "").replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|([a-zA-Z][a-zA-Z0-9]+));/g, (full, hex, dec, name) => {
      if (hex !== undefined) {
        const cp = parseInt(hex, 16);
        if (cp >= 0x80 && cp <= 0x9F) return String.fromCharCode(CP1252_80_9F[cp - 0x80]);
        if (cp > 0 && cp <= 0x10FFFF && !(cp >= 0xD800 && cp <= 0xDFFF)) return String.fromCodePoint(cp);
        return "";
      }
      if (dec !== undefined) {
        const cp = parseInt(dec, 10);
        if (cp >= 0x80 && cp <= 0x9F) return String.fromCharCode(CP1252_80_9F[cp - 0x80]);
        if (cp > 0 && cp <= 0x10FFFF && !(cp >= 0xD800 && cp <= 0xDFFF)) return String.fromCodePoint(cp);
        return "";
      }
      if (Object.prototype.hasOwnProperty.call(HTML_NAMED_ENTITIES, name)) {
        return HTML_NAMED_ENTITIES[name];
      }
      const lower = name.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(HTML_NAMED_ENTITIES, lower)) {
        return HTML_NAMED_ENTITIES[lower];
      }
      return full;
    });
  }

  // Normaliza texto de versiculo preservando fidelidad, acentos, puntuacion y saltos de linea
  function finalizeVerseText(raw, preserveLineBreaks) {
    let s = String(raw || "").replace(/\r\n?/g, "\n").replace(/\u00A0/g, " ");
    if (!preserveLineBreaks) {
      return s.replace(/[ \t\n]+/g, " ").trim();
    }
    const lines = s.split("\n").map(line => line.replace(/[ \t]+/g, " ").trim());
    while (lines.length && lines[0] === "") lines.shift();
    while (lines.length && lines[lines.length - 1] === "") lines.pop();
    const compact = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i] === "" && compact.length && compact[compact.length - 1] === "") continue;
      compact.push(lines[i]);
    }
    return compact.join("\n");
  }

  // --------------------------------------------------------------------------
  // PARSER XML DE FLUJO PURO EN JS (CDATA, COMENTARIOS, ATRIBUTOS, ANIDACION)
  // --------------------------------------------------------------------------
  function parseXmlAttributes(attrStr) {
    const attrs = {};
    const len = attrStr.length;
    let i = 0;
    while (i < len) {
      while (i < len && /[\s/]/.test(attrStr[i])) i++;
      if (i >= len) break;
      const nameStart = i;
      while (i < len && !/[\s=/>]/.test(attrStr[i])) i++;
      const rawKey = attrStr.slice(nameStart, i);
      if (!rawKey) { i++; continue; }
      const colonIdx = rawKey.indexOf(":");
      const key = (colonIdx >= 0 ? rawKey.slice(colonIdx + 1) : rawKey).toLowerCase();
      while (i < len && /\s/.test(attrStr[i])) i++;
      if (attrStr[i] === "=") {
        i++;
        while (i < len && /\s/.test(attrStr[i])) i++;
        let val = "";
        if (attrStr[i] === '"' || attrStr[i] === "'") {
          const q = attrStr[i++];
          const valStart = i;
          while (i < len && attrStr[i] !== q) i++;
          val = attrStr.slice(valStart, i);
          if (i < len && attrStr[i] === q) i++;
        } else {
          const valStart = i;
          while (i < len && !/[\s/>]/.test(attrStr[i])) i++;
          val = attrStr.slice(valStart, i);
        }
        attrs[key] = decodeXmlEntities(val);
      } else {
        attrs[key] = "";
      }
    }
    return attrs;
  }

  function scanXml(xml, handlers) {
    const len = xml.length;
    let i = 0;
    let malformedCount = 0;

    while (i < len) {
      const lt = xml.indexOf("<", i);
      if (lt < 0) {
        if (i < len && handlers.onText) handlers.onText(decodeXmlEntities(xml.slice(i)));
        break;
      }
      if (lt > i && handlers.onText) {
        handlers.onText(decodeXmlEntities(xml.slice(i, lt)));
      }

      // Comentario XML <!-- ... -->
      if (xml.startsWith("<!--", lt)) {
        const end = xml.indexOf("-->", lt + 4);
        if (end < 0) { malformedCount++; break; }
        i = end + 3;
        continue;
      }

      // Seccion CDATA <![CDATA[ ... ]]>
      if (xml.startsWith("<![CDATA[", lt)) {
        const end = xml.indexOf("]]>", lt + 9);
        if (end < 0) {
          malformedCount++;
          if (handlers.onCdata) handlers.onCdata(xml.slice(lt + 9));
          break;
        }
        if (handlers.onCdata) handlers.onCdata(xml.slice(lt + 9, end));
        i = end + 3;
        continue;
      }

      // Instruccion de procesamiento <?...?>
      if (xml.startsWith("<?", lt)) {
        const end = xml.indexOf("?>", lt + 2);
        if (end < 0) { malformedCount++; break; }
        i = end + 2;
        continue;
      }

      // DOCTYPE u otras declaraciones <!...>
      if (xml.startsWith("<!", lt)) {
        let p = lt + 2;
        let bracketDepth = 0;
        let quote = null;
        while (p < len) {
          const ch = xml[p];
          if (quote) {
            if (ch === quote) quote = null;
          } else if (ch === '"' || ch === "'") {
            quote = ch;
          } else if (ch === "[") {
            bracketDepth++;
          } else if (ch === "]" && bracketDepth > 0) {
            bracketDepth--;
          } else if (ch === ">" && bracketDepth === 0) {
            break;
          }
          p++;
        }
        i = p < len ? p + 1 : len;
        continue;
      }

      // Etiqueta de cierre </tag>
      if (xml.startsWith("</", lt)) {
        const gt = xml.indexOf(">", lt + 2);
        if (gt < 0) { malformedCount++; break; }
        const rawName = xml.slice(lt + 2, gt).trim();
        const colonIdx = rawName.indexOf(":");
        const tag = (colonIdx >= 0 ? rawName.slice(colonIdx + 1) : rawName).toLowerCase();
        if (tag && handlers.onClose) handlers.onClose(tag);
        i = gt + 1;
        continue;
      }

      // Etiqueta de apertura <tag ...> o autocierre <tag .../>
      // Si el caracter siguiente no inicia nombre de etiqueta, tratar "<" como texto literal
      if (lt + 1 >= len || !/[a-zA-Z_]/.test(xml[lt + 1])) {
        if (handlers.onText) handlers.onText("<");
        i = lt + 1;
        continue;
      }

      let p = lt + 1;
      let quote = null;
      while (p < len) {
        const ch = xml[p];
        if (quote) {
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === ">") {
          break;
        }
        p++;
      }
      if (p >= len) { malformedCount++; break; }

      const inside = xml.slice(lt + 1, p);
      const selfClosing = inside.trimEnd().endsWith("/");
      const body = selfClosing ? inside.trimEnd().slice(0, -1) : inside;
      let nameEnd = 0;
      while (nameEnd < body.length && !/[\s/]/.test(body[nameEnd])) nameEnd++;
      const rawTag = body.slice(0, nameEnd);
      const colonIdx = rawTag.indexOf(":");
      const tag = (colonIdx >= 0 ? rawTag.slice(colonIdx + 1) : rawTag).toLowerCase();
      const attrPart = body.slice(nameEnd);
      const attrs = attrPart.trim() ? parseXmlAttributes(attrPart) : {};

      if (handlers.onOpen) handlers.onOpen(tag, attrs, selfClosing);
      if (selfClosing && handlers.onClose) handlers.onClose(tag, true);
      i = p + 1;
    }

    return { malformedCount };
  }

  // --------------------------------------------------------------------------
  // RESOLUCION CANONICA DE LIBROS Y BUSQUEDA DE REFERENCIAS
  // --------------------------------------------------------------------------
  function resolveCanonicalBookNumber(rawName) {
    const q = normalizeText(rawName).replace(/\./g, "");
    const qNoSpace = q.replace(/\s+/g, "");
    if (!q) return 0;

    // 1. Coincidencia exacta con nombres canonicos o alias
    for (let i = 0; i < BOOK_ALIASES.length; i++) {
      if (BOOK_ALIASES[i].includes(q) || BOOK_ALIASES[i].includes(qNoSpace)) return i + 1;
    }
    // 2. Codigo USFM / OSIS
    const upper = qNoSpace.toUpperCase();
    const usfmIdx = USFM_CODES.indexOf(upper);
    if (usfmIdx >= 0) return usfmIdx + 1;
    if (Object.prototype.hasOwnProperty.call(OSIS_MAP, qNoSpace)) return OSIS_MAP[qNoSpace] + 1;

    return 0;
  }

  function findBookIndex(bible, rawBookName) {
    if (!bible || !Array.isArray(bible.books) || !bible.books.length) return -1;
    const q = normalizeText(rawBookName).replace(/\./g, "");
    const qNoSpace = q.replace(/\s+/g, "");
    if (!q) return -1;

    const books = bible.books;

    // 1. Coincidencia exacta con nombres reales de la Biblia activa
    for (let i = 0; i < books.length; i++) {
      const bn = normalizeText(books[i].n).replace(/\./g, "");
      if (bn === q || bn.replace(/\s+/g, "") === qNoSpace) return i;
    }

    // Helper: dado un indice canonico 0..65, hallar el libro correspondiente en bible.books
    const locateCanonical = (canonIdx) => {
      const canonNum = canonIdx + 1;
      for (let i = 0; i < books.length; i++) {
        if (Number(books[i].num) === canonNum) return i;
      }
      const aliases = BOOK_ALIASES[canonIdx] || [];
      for (let i = 0; i < books.length; i++) {
        const bn = normalizeText(books[i].n).replace(/\./g, "");
        if (aliases.includes(bn) || aliases.includes(bn.replace(/\s+/g, ""))) return i;
      }
      if (books.length === 66 && !books[canonIdx].num) return canonIdx;
      return -1;
    };

    // 2. Coincidencia exacta en tabla canonica de alias (espanol + ingles + portugues)
    for (let ci = 0; ci < BOOK_ALIASES.length; ci++) {
      if (BOOK_ALIASES[ci].includes(q) || BOOK_ALIASES[ci].includes(qNoSpace)) {
        const found = locateCanonical(ci);
        if (found >= 0) return found;
      }
    }

    // 3. Prefijo sobre nombres reales de libros
    for (let i = 0; i < books.length; i++) {
      const bn = normalizeText(books[i].n).replace(/\./g, "");
      if (bn.startsWith(q) || bn.replace(/\s+/g, "").startsWith(qNoSpace)) return i;
    }

    // 4. Prefijo sobre alias canonicos (minimo 2 caracteres)
    if (qNoSpace.length >= 2) {
      for (let ci = 0; ci < BOOK_ALIASES.length; ci++) {
        if (BOOK_ALIASES[ci].some(a => a.startsWith(q) || a.replace(/\s+/g, "").startsWith(qNoSpace))) {
          const found = locateCanonical(ci);
          if (found >= 0) return found;
        }
      }
    }
    return -1;
  }

  function getBookChapters(book) {
    if (!book || !Array.isArray(book.c)) return [];
    const out = [];
    for (let ci = 0; ci < book.c.length; ci++) {
      const vs = book.c[ci];
      if (Array.isArray(vs) && vs.some(hasVerseText)) {
        out.push({ chapter: ci + 1, verses: vs });
      }
    }
    return out;
  }

  function getChapterVerses(book, chapterNum) {
    if (!book || !Array.isArray(book.c)) return [];
    const vs = book.c[chapterNum - 1];
    if (!Array.isArray(vs)) return [];
    const out = [];
    for (let vi = 0; vi < vs.length; vi++) {
      if (hasVerseText(vs[vi])) {
        out.push({ verse: vi + 1, text: vs[vi] });
      }
    }
    return out;
  }

  function formatCompactVerseRanges(sortedNums) {
    const ranges = [];
    let start = sortedNums[0], prev = sortedNums[0];
    for (let i = 1; i <= sortedNums.length; i++) {
      const cur = sortedNums[i];
      if (cur === prev + 1) {
        prev = cur;
      } else {
        ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
        start = prev = cur;
      }
    }
    return ranges.join(", ");
  }

  function expandVerseSpecList(specStr, maxVerse) {
    const limit = (typeof maxVerse === "number" && maxVerse > 0) ? maxVerse : 300;
    const raw = String(specStr || "").trim();
    if (!raw) return null;
    const parts = raw.split(",").map(s => s.trim()).filter(Boolean);
    if (!parts.length) return null;
    const out = [];
    for (const part of parts) {
      const rm = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!rm) return null;
      const a = parseInt(rm[1], 10);
      const b = rm[2] !== undefined ? parseInt(rm[2], 10) : a;
      if (Number.isNaN(a) || Number.isNaN(b) || a < 1 || b < a || b > limit) return null;
      for (let v = a; v <= b; v++) {
        out.push(v);
      }
    }
    const unique = Array.from(new Set(out)).sort((a, b) => a - b);
    return unique.length ? unique : null;
  }

  // Construye un pasaje con TODOS los versiculos reales de un capitulo completo (ej. Salmo 119:1-176)
  function buildChapterHit(bible, bookIdx, chapter) {
    if (!bible || !Array.isArray(bible.books) || !bible.books[bookIdx]) return null;
    const realVerses = getChapterVerses(bible.books[bookIdx], chapter);
    if (!realVerses.length) return null;
    return buildMultiVerseHit(bible, bookIdx, chapter, realVerses.map(v => v.verse));
  }

  // Busqueda ultrarrapida de citas: acepta "jn3:16", "jn 3 16", "1co13:4-7", "Juan 3:1-10", "Salmos 119:1-176", "Juan 3:16, 18", "sal23", "Judas 24", "1ª Corintios 13:4"
  function parseReference(bible, query) {
    if (!bible || !Array.isArray(bible.books)) return null;
    const cleaned = String(query || "").trim().replace(/[—–]/g, "-");
    if (!cleaned) return null;

    const m = cleaned.match(/^((?:[123]|i{1,3})?[ªº]?\s*[a-zA-Z\u00C0-\u017F][a-zA-Z\u00C0-\u017Fªº.'’\- ]*?)\s*(\d+)(?:\s*-\s*(\d+)|\s*[:., ]\s*(\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*))?$/i);
    if (!m) return null;

    const bookRaw = m[1].trim();
    const bookIdx = findBookIndex(bible, bookRaw);
    if (bookIdx < 0) return null;

    const book = bible.books[bookIdx];
    const chapters = book.c || [];
    const realChapters = getBookChapters(book);
    if (!realChapters.length) return null;

    const isSingleChapterBook = (chapters.length === 1 && realChapters.length === 1 && realChapters[0].chapter === 1);
    let chapNum = parseInt(m[2], 10);
    let hasExplicitVerse = Boolean(m[4]);
    let rawVerseSpec = m[4] || "";

    if (!m[4] && isSingleChapterBook && (chapNum > 1 || m[3])) {
      // Libros de 1 solo capitulo (ej. "Judas 24" -> Judas 1:24, "Judas 24-25" -> Judas 1:24-25)
      const vStart = chapNum;
      const vEnd = m[3] ? parseInt(m[3], 10) : chapNum;
      if (vEnd < vStart) return null;
      rawVerseSpec = `${vStart}-${vEnd}`;
      chapNum = 1;
      hasExplicitVerse = true;
    } else if (m[3] && !isSingleChapterBook) {
      return null; // Rango de capitulos sin versiculo no soportado directamente
    }

    if (chapNum < 1 || chapNum > chapters.length) return null;
    const verses = chapters[chapNum - 1];
    if (!Array.isArray(verses) || !verses.some(hasVerseText)) return null;

    let requestedVerses = null;
    if (hasExplicitVerse) {
      // Validar estrictamente contra el limite real del capitulo (sin truncamiento silencioso)
      requestedVerses = expandVerseSpecList(rawVerseSpec, verses.length);
      if (!requestedVerses) return null;
    } else {
      // Si el usuario solo escribio "Sal 23" (sin versiculo), tomar el primer versiculo real disponible
      const firstReal = verses.findIndex(hasVerseText);
      if (firstReal < 0) return null;
      requestedVerses = [firstReal + 1];
    }

    // Recopilar solo versiculos realmente presentes (sin inventar ni desplazar ausentes)
    const presentNums = [];
    const textParts = [];
    const singleRequested = requestedVerses.length === 1;
    for (const v of requestedVerses) {
      const vt = verses[v - 1];
      if (hasVerseText(vt)) {
        presentNums.push(v);
        textParts.push(singleRequested ? vt : `${v} ${vt}`);
      }
    }
    if (!presentNums.length) return null;

    const finalText = presentNums.length === 1
      ? verses[presentNums[0] - 1]
      : textParts.join(" ");

    const refLabel = `${book.n} ${chapNum}:${formatCompactVerseRanges(presentNums)}`;

    return {
      bookIdx,
      bookNum: book.num || (bible.books.length === 66 ? (bookIdx + 1) : resolveCanonicalBookNumber(book.n)),
      bookName: book.n,
      chapter: chapNum,
      verseStart: presentNums[0],
      verseEnd: presentNums[presentNums.length - 1],
      verseNums: presentNums,
      hasExplicitVerse,
      reference: refLabel,
      version: bible.version || "RV1909",
      text: finalText
    };
  }

  // Construye un pasaje desde una seleccion multiple de versiculos (Shift+Clic / Ctrl+Clic)
  function buildMultiVerseHit(bible, bookIdx, chapter, verseNums) {
    if (!bible || !bible.books || !bible.books[bookIdx]) return null;
    const book = bible.books[bookIdx];
    const verses = (book.c && book.c[chapter - 1]) || [];
    const sorted = Array.from(new Set(
      (verseNums || []).map(Number).filter(n => n >= 1 && n <= verses.length && hasVerseText(verses[n - 1]))
    )).sort((a, b) => a - b);
    if (!sorted.length) return null;

    const text = sorted.length === 1
      ? verses[sorted[0] - 1]
      : sorted.map(v => `${v} ${verses[v - 1]}`).join(" ");

    return {
      bookIdx,
      bookNum: book.num || (bible.books.length === 66 ? (bookIdx + 1) : resolveCanonicalBookNumber(book.n)),
      bookName: book.n,
      chapter,
      verseStart: sorted[0],
      verseEnd: sorted[sorted.length - 1],
      verseNums: sorted,
      reference: `${book.n} ${chapter}:${formatCompactVerseRanges(sorted)}`,
      version: bible.version || "RV1909",
      text
    };
  }

  // Busca exactamente el mismo libro/capitulo/versiculo(s) en otra traduccion instalada.
  // Si sourceBook esta definido y no existe en targetBible, devuelve null (NUNCA recurre al indice posicional de otro libro).
  function lookupSamePassage(targetBible, bookIdx, chapter, vStartOrNums, vEnd, sourceBook) {
    if (!targetBible || !Array.isArray(targetBible.books) || !targetBible.books.length) return null;
    let targetBookIdx = -1;

    const hasSourceBook = (sourceBook !== undefined && sourceBook !== null);

    if (hasSourceBook) {
      const srcNum = typeof sourceBook === "object" ? Number(sourceBook.num || sourceBook.bookNum || 0) : 0;
      const srcName = typeof sourceBook === "string" ? sourceBook.trim() : String(sourceBook.n || sourceBook.bookName || "").trim();

      if (srcNum > 0) {
        targetBookIdx = targetBible.books.findIndex(b => Number(b.num) === srcNum);
        if (targetBookIdx < 0 && srcNum >= 1 && srcNum <= CANONICAL_ES_NAMES.length) {
          targetBookIdx = findBookIndex(targetBible, CANONICAL_ES_NAMES[srcNum - 1]);
        }
      }
      if (targetBookIdx < 0 && srcName) {
        targetBookIdx = findBookIndex(targetBible, srcName);
      }
      // Si sourceBook fue especificado y no existe en targetBible, devolver null sin caer al indice posicional
      if (targetBookIdx < 0) return null;
    } else if (typeof bookIdx === "number" && bookIdx >= 0 && targetBible.books[bookIdx]) {
      targetBookIdx = bookIdx;
    }

    if (targetBookIdx < 0 || !targetBible.books[targetBookIdx]) return null;

    let nums;
    if (Array.isArray(vStartOrNums)) {
      nums = vStartOrNums.map(Number).filter(n => Number.isInteger(n) && n >= 1);
    } else {
      const s = Number(vStartOrNums);
      const e = (vEnd !== undefined && vEnd !== null) ? Number(vEnd) : s;
      if (!Number.isInteger(s) || !Number.isInteger(e) || s < 1 || e < s) return null;
      nums = [];
      for (let v = s; v <= e; v++) nums.push(v);
    }
    if (!nums.length) return null;

    return buildMultiVerseHit(targetBible, targetBookIdx, chapter, nums);
  }

  // Resuelve una referencia o metadato de pasaje (incl. seleccion discontinua como "Juan 3:16, 18")
  // en una Biblia destino, informando si faltan versiculos.
  function resolvePassageInBible(targetBible, spec) {
    if (!targetBible || !Array.isArray(targetBible.books) || !spec) {
      return { hit: null, requestedVerses: [], missingVerses: [], complete: false };
    }

    if (typeof spec === "object" && Array.isArray(spec.verseNums) && spec.verseNums.length &&
        spec.chapter && (spec.bookName || spec.bookNum)) {
      const requestedVerses = Array.from(new Set(spec.verseNums.map(Number).filter(n => Number.isInteger(n) && n >= 1))).sort((a, b) => a - b);
      const hit = lookupSamePassage(
        targetBible, -1, Number(spec.chapter), requestedVerses, null,
        { n: spec.bookName || "", num: Number(spec.bookNum || 0) }
      );
      if (!hit) {
        return { hit: null, requestedVerses, missingVerses: requestedVerses.slice(), complete: false };
      }
      const presentSet = new Set(hit.verseNums || []);
      const missingVerses = requestedVerses.filter(v => !presentSet.has(v));
      return { hit, requestedVerses, missingVerses, complete: missingVerses.length === 0 };
    }

    const refStr = typeof spec === "string" ? spec : String(spec.reference || "").trim();
    if (!refStr) return { hit: null, requestedVerses: [], missingVerses: [], complete: false };

    const cleaned = refStr.replace(/[—–]/g, "-");
    const m = cleaned.match(/^((?:[123]|i{1,3})?[ªº]?\s*[a-zA-Z\u00C0-\u017F][a-zA-Z\u00C0-\u017Fªº.'’\- ]*?)\s*(\d+)(?:\s*-\s*(\d+)|\s*[:., ]\s*(\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*))?$/i);
    let requestedVerses = [];
    if (m && m[4]) {
      requestedVerses = expandVerseSpecList(m[4], 300) || [];
    } else if (m && m[3]) {
      requestedVerses = expandVerseSpecList(`${m[2]}-${m[3]}`, 300) || [];
    }

    const hit = parseReference(targetBible, refStr);
    if (!hit) {
      return { hit: null, requestedVerses, missingVerses: requestedVerses.slice(), complete: false };
    }
    if (!requestedVerses.length) requestedVerses = (hit.verseNums || []).slice();
    const presentSet = new Set(hit.verseNums || []);
    const missingVerses = requestedVerses.filter(v => !presentSet.has(v));
    return { hit, requestedVerses, missingVerses, complete: missingVerses.length === 0 };
  }

  function stepVerse(bible, currentRefOrHit, delta) {
    if (!bible || !Array.isArray(bible.books) || !bible.books.length) return null;
    const parsed = (currentRefOrHit && typeof currentRefOrHit === "object")
      ? currentRefOrHit
      : parseReference(bible, currentRefOrHit);
    if (!parsed || typeof parsed.bookIdx !== "number") return null;

    let bi = parsed.bookIdx;
    let ci = (parsed.chapter || 1) - 1;
    let vi = (delta >= 0 ? (parsed.verseEnd || parsed.verseStart || 1) : (parsed.verseStart || 1)) - 1 + (delta >= 0 ? 1 : -1);

    if (delta >= 0) {
      while (bi < bible.books.length) {
        const chs = bible.books[bi].c || [];
        if (ci < chs.length) {
          const vs = chs[ci] || [];
          while (vi < vs.length && !hasVerseText(vs[vi])) vi++;
          if (vi < vs.length && hasVerseText(vs[vi])) break;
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
        if (ci >= 0 && ci < chs.length) {
          const vs = chs[ci] || [];
          if (vi >= vs.length) vi = vs.length - 1;
          while (vi >= 0 && !hasVerseText(vs[vi])) vi--;
          if (vi >= 0 && hasVerseText(vs[vi])) break;
        }
        ci--;
        if (ci >= 0 && ci < chs.length) {
          vi = (chs[ci] || []).length - 1;
        } else if (ci < 0) {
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
    if (!hasVerseText(verseText)) return null;
    return {
      bookIdx: bi,
      bookNum: book.num || (bi + 1),
      bookName: book.n,
      chapter: ci + 1,
      verseStart: vi + 1,
      verseEnd: vi + 1,
      verseNums: [vi + 1],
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
          if (hasVerseText(raw)) {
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
          bookNum: book.num || (entry.bi + 1),
          bookName: book.n,
          chapter: entry.ci + 1,
          verseStart: entry.vi + 1,
          verseEnd: entry.vi + 1,
          verseNums: [entry.vi + 1],
          reference: `${book.n} ${entry.ci + 1}:${entry.vi + 1}`,
          version: bible.version || "RV1909",
          text: entry.raw
        });
        if (results.length >= limit) return results;
      }
    }
    return results;
  }

  // --------------------------------------------------------------------------
  // ACUMULADOR DE IMPORTACION CON PRESERVACION DE NUMERACION Y DIAGNOSTICO
  // --------------------------------------------------------------------------
  function createImportBuilder(opts) {
    const options = opts || {};
    const mergeDuplicateVerses = Boolean(options.mergeDuplicateVerses);
    const bookRecords = [];
    const warnings = [];
    const statsTracker = {
      emptyVersesSkipped: 0,
      verseZeroCount: 0,
      mergedVerseRanges: 0,
      duplicateVerseCount: 0,
      duplicateVerseSamples: [],
      unnumberedChapters: 0,
      unnumberedVerses: 0,
      inferredBookNames: 0
    };

    function addBook(name, explicitNum) {
      const cleanName = String(name || "").trim();
      const numVal = parseInt(explicitNum, 10);
      const hasNum = !Number.isNaN(numVal) && numVal >= 1 && numVal <= 200;
      const inferredNum = hasNum ? numVal : resolveCanonicalBookNumber(cleanName);
      let finalName = cleanName;
      if (!finalName && inferredNum >= 1) {
        finalName = CANONICAL_ES_NAMES[inferredNum - 1] || `Libro ${inferredNum}`;
        statsTracker.inferredBookNames++;
      }
      if (!finalName) {
        finalName = `Libro ${bookRecords.length + 1}`;
        statsTracker.inferredBookNames++;
      }

      // Buscar si ya existe el mismo libro (por numero explicito o nombre normalizado)
      let existing = null;
      if (hasNum) {
        existing = bookRecords.find(r => r.explicitNum === numVal);
      }
      if (!existing && cleanName) {
        const norm = normalizeText(finalName);
        existing = bookRecords.find(r => normalizeText(r.name) === norm);
      }
      if (existing) {
        if (!existing.explicitNum && hasNum) existing.explicitNum = numVal;
        if (!existing.canonicalNum && inferredNum) existing.canonicalNum = inferredNum;
        return existing;
      }

      const rec = {
        name: finalName,
        explicitNum: hasNum ? numVal : 0,
        canonicalNum: inferredNum || 0,
        orderIdx: bookRecords.length,
        chapters: new Map(), // chapNum -> Map(vNum -> text)
        lastChap: 0
      };
      bookRecords.push(rec);
      return rec;
    }

    function addVerse(bookRec, rawChapNum, rawVerseNum, rawText, allowConcat) {
      if (!bookRec) return;
      let cNum = parseInt(rawChapNum, 10);
      if (Number.isNaN(cNum) || cNum < 1) {
        cNum = bookRec.lastChap > 0 ? bookRec.lastChap : 1;
        statsTracker.unnumberedChapters++;
      }
      if (cNum > 200) return;
      bookRec.lastChap = cNum;

      // Parsear numero de versiculo (soporta "16", "16-17", "16a")
      const vStr = String(rawVerseNum ?? "").trim();
      let vNum = NaN;
      if (vStr) {
        const rangeMatch = vStr.match(/^(\d+)\s*-\s*(\d+)$/);
        if (rangeMatch) {
          vNum = parseInt(rangeMatch[1], 10);
          statsTracker.mergedVerseRanges++;
        } else {
          const leading = vStr.match(/^(\d+)/);
          if (leading) vNum = parseInt(leading[1], 10);
        }
      }

      if (vNum === 0) {
        statsTracker.verseZeroCount++;
        return; // No desplazar el versiculo 1
      }
      if (Number.isNaN(vNum) || vNum < 1) {
        const chMapTmp = bookRec.chapters.get(cNum);
        vNum = chMapTmp ? (chMapTmp._lastV || 0) + 1 : 1;
        statsTracker.unnumberedVerses++;
      }
      if (vNum > 300) return;

      const text = String(rawText || "");
      if (!hasVerseText(text)) {
        statsTracker.emptyVersesSkipped++;
        return;
      }

      if (!bookRec.chapters.has(cNum)) {
        const m = new Map();
        m._lastV = 0;
        bookRec.chapters.set(cNum, m);
      }
      const vMap = bookRec.chapters.get(cNum);
      vMap._lastV = Math.max(vMap._lastV || 0, vNum);

      if (vMap.has(vNum)) {
        if (allowConcat || mergeDuplicateVerses) {
          const prev = vMap.get(vNum);
          if (prev !== text) vMap.set(vNum, prev + " " + text);
        } else {
          statsTracker.duplicateVerseCount++;
          if (statsTracker.duplicateVerseSamples.length < 3) {
            statsTracker.duplicateVerseSamples.push(`${bookRec.name} ${cNum}:${vNum}`);
          }
          const prev = vMap.get(vNum);
          if (prev !== text) vMap.set(vNum, prev + "\n" + text);
        }
      } else {
        vMap.set(vNum, text);
      }
    }

    function finalize() {
      // Si todos los libros tienen numero explicito distinto, ordenar por numero explicito y avisar si venian desordenados
      const allExplicit = bookRecords.length > 1 && bookRecords.every(r => r.explicitNum > 0);
      const uniqueNums = new Set(bookRecords.map(r => r.explicitNum));
      if (allExplicit && uniqueNums.size === bookRecords.length) {
        let outOfOrder = false;
        for (let i = 1; i < bookRecords.length; i++) {
          if (bookRecords[i].explicitNum < bookRecords[i - 1].explicitNum) { outOfOrder = true; break; }
        }
        if (outOfOrder) {
          bookRecords.sort((a, b) => a.explicitNum - b.explicitNum);
          warnings.push("Los libros venían fuera de orden numérico y se ordenaron respetando su número explícito.");
        }
      }

      const books = [];
      let chapterGapBooks = 0;
      const chapterGapSamples = [];
      let verseGapChapters = 0;
      const verseGapSamples = [];
      let bookNumberGaps = 0;

      for (let i = 0; i < bookRecords.length; i++) {
        const rec = bookRecords[i];
        if (i > 0 && rec.explicitNum > 0 && bookRecords[i - 1].explicitNum > 0 && rec.explicitNum > bookRecords[i - 1].explicitNum + 1) {
          bookNumberGaps++;
        }

        const chapNums = Array.from(rec.chapters.keys()).sort((a, b) => a - b);
        if (!chapNums.length) continue;

        const maxChap = chapNums[chapNums.length - 1];
        const cArr = [];
        let bookHasChapGap = false;
        for (let c = 1; c <= maxChap; c++) {
          const vMap = rec.chapters.get(c);
          if (!vMap || vMap.size === 0) {
            cArr.push([]);
            if (c < maxChap || chapNums[0] > 1) {
              bookHasChapGap = true;
              if (chapterGapSamples.length < 3) chapterGapSamples.push(`${rec.name} cap. ${c}`);
            }
            continue;
          }
          const vNums = Array.from(vMap.keys()).sort((a, b) => a - b);
          const maxV = vNums[vNums.length - 1];
          const vArr = [];
          let chapHasVerseGap = false;
          for (let v = 1; v <= maxV; v++) {
            const vt = vMap.get(v);
            if (hasVerseText(vt)) {
              vArr.push(vt);
            } else {
              vArr.push("");
              chapHasVerseGap = true;
              if (verseGapSamples.length < 4) verseGapSamples.push(`${rec.name} ${c}:${v}`);
            }
          }
          if (chapHasVerseGap) verseGapChapters++;
          cArr.push(vArr);
        }
        if (bookHasChapGap) chapterGapBooks++;

        const bookObj = { n: rec.name, c: cArr };
        if (rec.explicitNum > 0) bookObj.num = rec.explicitNum;
        else if (rec.canonicalNum > 0) bookObj.num = rec.canonicalNum;
        books.push(bookObj);
      }

      if (books.length > 0 && books.length < 66) {
        warnings.push(`Biblia parcial: contiene ${books.length} de 66 libros canónicos.`);
      } else if (books.length > 66) {
        warnings.push(`Contiene ${books.length} libros (incluye libros adicionales o deuterocanónicos).`);
      }
      if (bookNumberGaps > 0) {
        warnings.push("Numeración de libros discontinua detectada; se conserva el número explícito de cada libro.");
      }
      if (chapterGapBooks > 0) {
        warnings.push(`Capítulos ausentes o discontinuos en ${chapterGapBooks} libro(s) (ej. ${chapterGapSamples.join(", ")}): se mantiene la numeración original sin desplazar capítulos.`);
      }
      if (verseGapChapters > 0) {
        warnings.push(`Versículos ausentes o numeración discontinua en ${verseGapChapters} capítulo(s) (ej. ${verseGapSamples.join(", ")}): se conserva la numeración explícita sin desplazar versículos.`);
      }
      if (statsTracker.duplicateVerseCount > 0) {
        warnings.push(`Se detectaron ${statsTracker.duplicateVerseCount} versículo(s) con número duplicado (ej. ${statsTracker.duplicateVerseSamples.join(", ")}); se conservaron ambos textos sin perder contenido.`);
      }
      if (statsTracker.verseZeroCount > 0) {
        warnings.push(`Se omitieron ${statsTracker.verseZeroCount} entrada(s) con versículo 0 (títulos/epígrafes) para no desplazar la numeración desde el versículo 1.`);
      }
      if (statsTracker.mergedVerseRanges > 0) {
        warnings.push(`Se detectaron ${statsTracker.mergedVerseRanges} versículo(s) agrupados en rango (ej. 1-2); se conservaron en su número inicial sin duplicar texto.`);
      }
      if (statsTracker.emptyVersesSkipped > 0) {
        warnings.push(`Se omitieron ${statsTracker.emptyVersesSkipped} etiqueta(s) de versículo vacías sin texto.`);
      }
      if (statsTracker.unnumberedChapters > 0 || statsTracker.unnumberedVerses > 0) {
        warnings.push("Algunos capítulos o versículos carecían de atributo numérico explícito y se numeraron secuencialmente.");
      }
      if (statsTracker.inferredBookNames > 0) {
        warnings.push(`Se completó el nombre de ${statsTracker.inferredBookNames} libro(s) usando su número canónico porque el archivo no incluía nombre.`);
      }

      return { books, warnings };
    }

    return { addBook, addVerse, finalize, warnings };
  }

  // --------------------------------------------------------------------------
  // ESTADISTICAS REALES Y MUESTRA REPRESENTATIVA PARA PREVISUALIZACION
  // --------------------------------------------------------------------------
  function getBibleStats(bible) {
    const books = (bible && Array.isArray(bible.books)) ? bible.books : [];
    let bookCount = 0;
    let chapterCount = 0;
    let verseCount = 0;
    let firstReal = null;
    let lastReal = null;
    let accentedSample = null;
    let landmarkSample = null;

    const accentRe = /[áéíóúñüÁÉÍÓÚÑÜ¿¡«»“”—]/;

    for (let bi = 0; bi < books.length; bi++) {
      const b = books[bi];
      const chs = b && Array.isArray(b.c) ? b.c : [];
      let bookHasReal = false;
      const bNum = b.num || resolveCanonicalBookNumber(b.n) || (bi + 1);

      for (let ci = 0; ci < chs.length; ci++) {
        const vs = chs[ci];
        if (!Array.isArray(vs)) continue;
        let chapHasReal = false;

        for (let vi = 0; vi < vs.length; vi++) {
          const txt = vs[vi];
          if (!hasVerseText(txt)) continue;
          bookHasReal = true;
          chapHasReal = true;
          verseCount++;

          const chapNum = ci + 1;
          const vNum = vi + 1;
          const entry = {
            bookIdx: bi,
            bookNum: bNum,
            bookName: b.n,
            chapter: chapNum,
            verse: vNum,
            reference: `${b.n} ${chapNum}:${vNum}`,
            text: txt
          };

          if (!firstReal) firstReal = entry;
          lastReal = entry;
          if (!accentedSample && accentRe.test(txt)) accentedSample = entry;
          if (!landmarkSample && ((bNum === 43 && chapNum === 3 && vNum === 16) || (bNum === 19 && chapNum === 23 && vNum === 1))) {
            landmarkSample = entry;
          }
        }
        if (chapHasReal) chapterCount++;
      }
      if (bookHasReal) bookCount++;
    }

    const sampleVerses = [];
    const seen = new Set();
    for (const candidate of [firstReal, landmarkSample, accentedSample, lastReal]) {
      if (candidate && !seen.has(candidate.reference)) {
        seen.add(candidate.reference);
        sampleVerses.push(candidate);
      }
    }

    return { bookCount, chapterCount, verseCount, sampleVerses };
  }

  // --------------------------------------------------------------------------
  // PARSERS XML ESPECIALIZADOS (Zefania, OpenSong, Beblia, OSIS, USFX)
  // --------------------------------------------------------------------------
  const XML_NOISE_TAGS = new Set([
    "note", "f", "x", "rf", "rq", "xref", "r", "fe", "footnote",
    "s", "s1", "s2", "s3", "s4", "ms", "ms1", "mr", "caption", "prolog"
  ]);
  const XML_BREAK_TAGS = new Set(["br", "lb"]);

  function deriveFallbackTitle(fileName) {
    return String(fileName || "Biblia Local")
      .replace(/\.[^.]+$/, "")
      .replace(/\s+/g, " ")
      .trim() || "Biblia Local";
  }

  function deriveFallbackVersion(fileName) {
    const base = String(fileName || "LOCAL")
      .replace(/\.[^.]+$/, "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
    if (!base) return "LOCAL";

    const compact = base.toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    if (compact.length <= 12 && !/\s/.test(base)) {
      return compact || "LOCAL";
    }

    const words = base.split(/[\s_-]+/).filter(Boolean);
    if (words.length >= 2) {
      const stopWords = new Set(["de", "del", "en", "para", "por", "y", "a", "el", "los", "of", "the", "and", "in"]);
      let yearSuffix = "";
      const nonYear = [];
      for (const w of words) {
        if (/^(?:19|20)\d{2}$/.test(w)) yearSuffix = w;
        else nonYear.push(w);
      }
      const significant = nonYear.filter(w => !stopWords.has(w.toLowerCase()));
      const srcWords = significant.length >= 2 ? significant : nonYear;
      const acronym = srcWords.map(w => w[0]).join("").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (acronym.length >= 2) {
        return (acronym + yearSuffix).slice(0, 12);
      }
    }
    return compact.slice(0, 16) || "LOCAL";
  }

  function looksLikeSchemaVersion(val) {
    return /^\d+(?:\.\d+){1,3}$/.test(String(val || "").trim());
  }

  function parseZefaniaXml(xml, fallbackVer) {
    const builder = createImportBuilder();
    const meta = { title: "", version: "", language: "", license: "" };
    let inInfo = false;
    let infoTag = "";
    let infoBuf = "";
    let curBook = null;
    let curChapNum = 0;
    let inVers = false;
    let curVersNum = "";
    let versBuf = "";
    let noiseDepth = 0;

    const scanRes = scanXml(xml, {
      onOpen(tag, attrs, selfClosing) {
        if (tag === "xmlbible") {
          if (attrs.biblename || attrs.name || attrs.title) {
            meta.title = (attrs.biblename || attrs.name || attrs.title).trim();
          }
          const candVer = (attrs.acronym || attrs.abbreviation || attrs.abbrev || attrs.short || (!looksLikeSchemaVersion(attrs.version) ? attrs.version : "") || "").trim();
          if (candVer) meta.version = candVer;
          if (attrs.language) meta.language = attrs.language.trim();
          return;
        }
        if (tag === "information") {
          if (!selfClosing) inInfo = true;
          return;
        }
        if (inInfo) {
          if (!selfClosing && (tag === "title" || tag === "identifier" || tag === "language" || tag === "rights" || tag === "publisher" || tag === "subject")) {
            infoTag = tag;
            infoBuf = "";
          }
          return;
        }
        if (tag === "biblebook") {
          const bNum = attrs.bnumber || attrs.number || attrs.n || attrs.id || "";
          const bName = attrs.bname || attrs.name || attrs.bsname || attrs.bs || "";
          curBook = builder.addBook(bName, bNum);
          curChapNum = 0;
          return;
        }
        if (tag === "chapter" && curBook) {
          const cNum = parseInt(attrs.cnumber || attrs.number || attrs.n || "", 10);
          curChapNum = (!Number.isNaN(cNum) && cNum >= 1) ? cNum : (curBook.lastChap + 1);
          return;
        }
        if (tag === "vers" && curBook) {
          if (selfClosing) {
            builder.addVerse(curBook, curChapNum, attrs.vnumber || attrs.number || attrs.n || "", "");
            return;
          }
          inVers = true;
          curVersNum = attrs.vnumber || attrs.number || attrs.n || "";
          versBuf = "";
          noiseDepth = 0;
          return;
        }
        if (inVers) {
          if (XML_NOISE_TAGS.has(tag)) {
            if (!selfClosing) noiseDepth++;
            return;
          }
          if (noiseDepth === 0 && XML_BREAK_TAGS.has(tag)) {
            versBuf += "\n";
          }
        }
      },
      onText(txt) {
        if (inInfo && infoTag) { infoBuf += txt; return; }
        if (inVers && noiseDepth === 0) versBuf += txt;
      },
      onCdata(txt) {
        if (inInfo && infoTag) { infoBuf += txt; return; }
        if (inVers && noiseDepth === 0) versBuf += txt;
      },
      onClose(tag, isSelfClosing) {
        if (tag === "information") { inInfo = false; infoTag = ""; return; }
        if (inInfo && tag === infoTag) {
          const v = infoBuf.trim();
          if (tag === "title" && v && !meta.title) meta.title = v;
          if (tag === "identifier" && v && !meta.version) meta.version = v;
          if (tag === "language" && v && !meta.language) meta.language = v;
          if ((tag === "rights" || tag === "publisher") && v && !meta.license) meta.license = v;
          infoTag = "";
          infoBuf = "";
          return;
        }
        if (tag === "vers" && inVers) {
          const clean = finalizeVerseText(versBuf, true);
          builder.addVerse(curBook, curChapNum, curVersNum, clean);
          inVers = false;
          versBuf = "";
          noiseDepth = 0;
          return;
        }
        if (inVers && !isSelfClosing && XML_NOISE_TAGS.has(tag) && noiseDepth > 0) {
          noiseDepth--;
          return;
        }
        if (tag === "biblebook") { curBook = null; curChapNum = 0; }
      }
    });

    const built = builder.finalize();
    if (scanRes.malformedCount > 0) {
      built.warnings.push(`El XML contenía ${scanRes.malformedCount} etiqueta(s) o comentarios incompletos que fueron recuperados.`);
    }
    if (!built.books.length) {
      throw new Error("No se encontraron libros ni versículos válidos en el archivo Zefania XML.");
    }
    const version = (meta.version || fallbackVer).slice(0, 24);
    const title = meta.title || version;
    return {
      format: "zefania",
      formatLabel: "Zefania XML",
      warnings: built.warnings,
      bible: {
        version,
        title,
        language: meta.language || "es",
        license: meta.license || "Instalada desde Zefania XML",
        books: built.books
      }
    };
  }

  function parseOpenSongXml(xml, fallbackVer) {
    const builder = createImportBuilder();
    const meta = { title: "", version: "", language: "" };
    let curBook = null;
    let curChapNum = 0;
    let inVerse = false;
    let curVerseNum = "";
    let verseBuf = "";
    let noiseDepth = 0;

    const scanRes = scanXml(xml, {
      onOpen(tag, attrs, selfClosing) {
        if (tag === "bible") {
          meta.title = (attrs.title || attrs.name || attrs.translation || "").trim();
          const candVer = (attrs.acronym || attrs.abbreviation || attrs.abbrev || (!looksLikeSchemaVersion(attrs.version) ? attrs.version : "") || "").trim();
          if (candVer) meta.version = candVer;
          if (attrs.language) meta.language = attrs.language.trim();
          return;
        }
        if (tag === "b" && !inVerse) {
          const bName = attrs.n || attrs.name || attrs.bname || "";
          const bNum = attrs.number || attrs.bnumber || attrs.id || "";
          curBook = builder.addBook(bName, bNum);
          curChapNum = 0;
          return;
        }
        if (tag === "c" && curBook && !inVerse) {
          const cNum = parseInt(attrs.n || attrs.number || attrs.cnumber || "", 10);
          curChapNum = (!Number.isNaN(cNum) && cNum >= 1) ? cNum : (curBook.lastChap + 1);
          return;
        }
        if (tag === "v" && curBook) {
          if (selfClosing) {
            builder.addVerse(curBook, curChapNum, attrs.n || attrs.number || attrs.vnumber || "", "");
            return;
          }
          inVerse = true;
          curVerseNum = attrs.n || attrs.number || attrs.vnumber || "";
          verseBuf = "";
          noiseDepth = 0;
          return;
        }
        if (inVerse) {
          if (XML_NOISE_TAGS.has(tag)) {
            if (!selfClosing) noiseDepth++;
            return;
          }
          if (noiseDepth === 0 && XML_BREAK_TAGS.has(tag)) {
            verseBuf += "\n";
          }
        }
      },
      onText(txt) {
        if (inVerse && noiseDepth === 0) verseBuf += txt;
      },
      onCdata(txt) {
        if (inVerse && noiseDepth === 0) verseBuf += txt;
      },
      onClose(tag, isSelfClosing) {
        if (tag === "v" && inVerse) {
          const clean = finalizeVerseText(verseBuf, true);
          builder.addVerse(curBook, curChapNum, curVerseNum, clean);
          inVerse = false;
          verseBuf = "";
          noiseDepth = 0;
          return;
        }
        if (inVerse && !isSelfClosing && XML_NOISE_TAGS.has(tag) && noiseDepth > 0) {
          noiseDepth--;
          return;
        }
        if (tag === "b" && !inVerse) { curBook = null; curChapNum = 0; }
      }
    });

    const built = builder.finalize();
    if (scanRes.malformedCount > 0) {
      built.warnings.push(`El XML contenía ${scanRes.malformedCount} etiqueta(s) incompletas que fueron recuperadas.`);
    }
    if (!built.books.length) {
      throw new Error("No se encontraron libros ni versículos válidos en el archivo OpenSong XML.");
    }
    const version = (meta.version || fallbackVer).slice(0, 24);
    const title = meta.title || version;
    return {
      format: "opensong",
      formatLabel: "OpenSong XML",
      warnings: built.warnings,
      bible: {
        version,
        title,
        language: meta.language || "es",
        license: "Instalada desde OpenSong XML",
        books: built.books
      }
    };
  }

  function parseBebliaXml(xml, fallbackVer) {
    const builder = createImportBuilder();
    const meta = { title: "", version: "", language: "" };
    let curBook = null;
    let curChapNum = 0;
    let inVerse = false;
    let curVerseNum = "";
    let verseBuf = "";
    let noiseDepth = 0;

    const scanRes = scanXml(xml, {
      onOpen(tag, attrs, selfClosing) {
        if (tag === "bible") {
          meta.title = (attrs.translation || attrs.title || attrs.name || "").trim();
          const candVer = (attrs.acronym || attrs.abbreviation || attrs.abbrev || (!looksLikeSchemaVersion(attrs.version) ? attrs.version : "") || "").trim();
          if (candVer) meta.version = candVer;
          if (attrs.language) meta.language = attrs.language.trim();
          return;
        }
        if (tag === "book") {
          const bNum = attrs.number || attrs.bnumber || attrs.n || attrs.id || "";
          const bName = attrs.name || attrs.bname || attrs.title || "";
          curBook = builder.addBook(bName, bNum);
          curChapNum = 0;
          return;
        }
        if (tag === "chapter" && curBook) {
          const cNum = parseInt(attrs.number || attrs.cnumber || attrs.n || "", 10);
          curChapNum = (!Number.isNaN(cNum) && cNum >= 1) ? cNum : (curBook.lastChap + 1);
          return;
        }
        if (tag === "verse" && curBook) {
          if (selfClosing) {
            builder.addVerse(curBook, curChapNum, attrs.number || attrs.vnumber || attrs.n || "", "");
            return;
          }
          inVerse = true;
          curVerseNum = attrs.number || attrs.vnumber || attrs.n || "";
          verseBuf = "";
          noiseDepth = 0;
          return;
        }
        if (inVerse) {
          if (XML_NOISE_TAGS.has(tag)) {
            if (!selfClosing) noiseDepth++;
            return;
          }
          if (noiseDepth === 0 && XML_BREAK_TAGS.has(tag)) {
            verseBuf += "\n";
          }
        }
      },
      onText(txt) {
        if (inVerse && noiseDepth === 0) verseBuf += txt;
      },
      onCdata(txt) {
        if (inVerse && noiseDepth === 0) verseBuf += txt;
      },
      onClose(tag, isSelfClosing) {
        if (tag === "verse" && inVerse) {
          const clean = finalizeVerseText(verseBuf, true);
          builder.addVerse(curBook, curChapNum, curVerseNum, clean);
          inVerse = false;
          verseBuf = "";
          noiseDepth = 0;
          return;
        }
        if (inVerse && !isSelfClosing && XML_NOISE_TAGS.has(tag) && noiseDepth > 0) {
          noiseDepth--;
          return;
        }
        if (tag === "book") { curBook = null; curChapNum = 0; }
      }
    });

    const built = builder.finalize();
    if (scanRes.malformedCount > 0) {
      built.warnings.push(`El XML contenía ${scanRes.malformedCount} etiqueta(s) incompletas que fueron recuperadas.`);
    }
    if (!built.books.length) {
      throw new Error("No se encontraron libros ni versículos válidos en el archivo Beblia XML.");
    }
    const version = (meta.version || fallbackVer).slice(0, 24);
    const title = meta.title || version;
    return {
      format: "beblia",
      formatLabel: "Beblia XML",
      warnings: built.warnings,
      bible: {
        version,
        title,
        language: meta.language || "es",
        license: "Instalada desde Beblia XML",
        books: built.books
      }
    };
  }

  function parseOsisXml(xml, fallbackVer) {
    const builder = createImportBuilder({ mergeDuplicateVerses: true });
    const meta = { title: "", version: "", language: "", license: "" };
    const bookNamesByOsis = new Map();
    const bookRecordsByCanon = new Map();

    let inHeader = false;
    let headerTag = "";
    let headerBuf = "";

    let curDivBookOsis = "";
    let divDepth = 0;
    let bookDivDepth = 0;
    let inBookTitle = false;
    let bookTitleBuf = "";

    let activeVerse = null; // { osisId, eId, isMilestone, buf, hasExplicitBreak }
    let noiseDepth = 0;

    const flushVerse = () => {
      if (!activeVerse) return;
      const firstId = String(activeVerse.osisId || "").trim().split(/\s+/)[0];
      const parts = firstId.split(".");
      if (parts.length >= 3) {
        const bKey = parts[0].toLowerCase();
        const idx = OSIS_MAP[bKey];
        if (idx !== undefined) {
          const chap = parseInt(parts[1], 10);
          const vNum = parts[2];
          const text = finalizeVerseText(activeVerse.buf, activeVerse.hasExplicitBreak);
          if (hasVerseText(text)) {
            let rec = bookRecordsByCanon.get(idx);
            if (!rec) {
              const name = bookNamesByOsis.get(bKey) || CANONICAL_ES_NAMES[idx];
              rec = builder.addBook(name, idx + 1);
              bookRecordsByCanon.set(idx, rec);
            }
            builder.addVerse(rec, chap, vNum, text, true);
          }
        }
      }
      activeVerse = null;
      noiseDepth = 0;
    };

    const scanRes = scanXml(xml, {
      onOpen(tag, attrs, selfClosing) {
        if (tag === "header") { if (!selfClosing) inHeader = true; return; }
        if (inHeader) {
          if (!selfClosing && (tag === "title" || tag === "identifier" || tag === "language" || tag === "rights")) {
            headerTag = tag; headerBuf = "";
          }
          return;
        }
        if (tag === "div") {
          if (!selfClosing) divDepth++;
          if (attrs.type && attrs.type.toLowerCase() === "book" && attrs.osisid) {
            curDivBookOsis = attrs.osisid.trim().split(/\s+/)[0].toLowerCase();
            bookDivDepth = divDepth;
          }
          return;
        }
        if (tag === "title" && curDivBookOsis && !activeVerse && divDepth === bookDivDepth && !selfClosing) {
          inBookTitle = true;
          bookTitleBuf = "";
          return;
        }
        if (tag === "verse") {
          if (attrs.eid) {
            if (activeVerse && activeVerse.isMilestone) flushVerse();
            return;
          }
          if (attrs.osisid) {
            if (activeVerse) flushVerse();
            const isMilestone = selfClosing || Boolean(attrs.sid);
            activeVerse = {
              osisId: attrs.osisid,
              eId: attrs.sid || "",
              isMilestone,
              buf: "",
              hasExplicitBreak: false
            };
            noiseDepth = 0;
          }
          return;
        }
        if (activeVerse) {
          if (XML_NOISE_TAGS.has(tag) || tag === "title") {
            if (!selfClosing) noiseDepth++;
            return;
          }
          if (noiseDepth === 0 && XML_BREAK_TAGS.has(tag)) {
            activeVerse.buf += "\n";
            activeVerse.hasExplicitBreak = true;
          }
        }
      },
      onText(txt) {
        if (inHeader && headerTag) { headerBuf += txt; return; }
        if (inBookTitle) { bookTitleBuf += txt; return; }
        if (activeVerse && noiseDepth === 0) {
          activeVerse.buf += txt.replace(/\r\n?|\n/g, " ");
        }
      },
      onCdata(txt) {
        if (inHeader && headerTag) { headerBuf += txt; return; }
        if (inBookTitle) { bookTitleBuf += txt; return; }
        if (activeVerse && noiseDepth === 0) {
          if (txt.includes("\n") || txt.includes("\r")) activeVerse.hasExplicitBreak = true;
          activeVerse.buf += txt;
        }
      },
      onClose(tag, isSelfClosing) {
        if (tag === "header") { inHeader = false; headerTag = ""; return; }
        if (inHeader && tag === headerTag) {
          const v = headerBuf.trim();
          if (tag === "title" && v && !meta.title) meta.title = v;
          if (tag === "identifier" && v && !meta.version) meta.version = v;
          if (tag === "language" && v && !meta.language) meta.language = v;
          if (tag === "rights" && v && !meta.license) meta.license = v;
          headerTag = ""; headerBuf = "";
          return;
        }
        if (tag === "title" && inBookTitle) {
          const t = bookTitleBuf.trim();
          if (t && curDivBookOsis && !bookNamesByOsis.has(curDivBookOsis)) {
            bookNamesByOsis.set(curDivBookOsis, t);
          }
          inBookTitle = false;
          bookTitleBuf = "";
          return;
        }
        if (tag === "verse" && activeVerse && !activeVerse.isMilestone && !isSelfClosing) {
          flushVerse();
          return;
        }
        if (activeVerse && !isSelfClosing && (XML_NOISE_TAGS.has(tag) || tag === "title") && noiseDepth > 0) {
          noiseDepth--;
          return;
        }
        if (tag === "div" && !isSelfClosing) {
          if (divDepth === bookDivDepth) {
            if (activeVerse) flushVerse();
            curDivBookOsis = "";
            bookDivDepth = 0;
          }
          if (divDepth > 0) divDepth--;
        }
      }
    });
    if (activeVerse) flushVerse();

    const built = builder.finalize();
    if (scanRes.malformedCount > 0) {
      built.warnings.push(`El XML OSIS contenía ${scanRes.malformedCount} etiqueta(s) incompletas que fueron recuperadas.`);
    }
    if (!built.books.length) {
      throw new Error("No se encontraron versículos válidos en el archivo OSIS XML.");
    }
    const version = (meta.version || fallbackVer).slice(0, 24);
    const title = meta.title || version;
    return {
      format: "osis",
      formatLabel: "OSIS XML",
      warnings: built.warnings,
      bible: {
        version,
        title,
        language: meta.language || "es",
        license: meta.license || "Instalada desde OSIS XML",
        books: built.books
      }
    };
  }

  function parseUsfxXml(xml, fallbackVer) {
    const builder = createImportBuilder({ mergeDuplicateVerses: true });
    let curBookIdx = -1;
    let curBookName = "";
    let curBookRec = null;
    let curChapNum = 0;
    let inNameTag = "";
    let nameLevel = "";
    let nameBuf = "";
    let toc2Name = "";
    let hName = "";
    let toc1Name = "";

    let activeVerseNum = "";
    let verseBuf = "";
    let hasExplicitBreak = false;
    let noiseDepth = 0;

    const ensureCurBook = () => {
      if (curBookRec) return curBookRec;
      if (curBookIdx < 0) return null;
      const finalName = (toc2Name || hName || toc1Name || CANONICAL_ES_NAMES[curBookIdx]).trim();
      curBookName = finalName;
      curBookRec = builder.addBook(finalName, curBookIdx + 1);
      return curBookRec;
    };

    const flushVerse = () => {
      if (!activeVerseNum || curBookIdx < 0 || curChapNum < 1) {
        activeVerseNum = "";
        verseBuf = "";
        hasExplicitBreak = false;
        return;
      }
      const clean = finalizeVerseText(verseBuf, hasExplicitBreak);
      if (hasVerseText(clean)) {
        const rec = ensureCurBook();
        builder.addVerse(rec, curChapNum, activeVerseNum, clean, true);
      }
      activeVerseNum = "";
      verseBuf = "";
      hasExplicitBreak = false;
      noiseDepth = 0;
    };

    const scanRes = scanXml(xml, {
      onOpen(tag, attrs, selfClosing) {
        if (tag === "book") {
          flushVerse();
          const code = String(attrs.id || "").toUpperCase();
          curBookIdx = USFM_CODES.indexOf(code);
          curBookRec = null;
          curBookName = "";
          curChapNum = 0;
          toc2Name = ""; hName = ""; toc1Name = "";
          noiseDepth = 0;
          return;
        }
        if (curBookIdx < 0) return;

        if (!activeVerseNum && (tag === "toc" || tag === "h") && !selfClosing) {
          inNameTag = tag;
          nameLevel = String(attrs.level || "");
          nameBuf = "";
          return;
        }
        if (tag === "c") {
          flushVerse();
          const parsedChap = parseInt(attrs.id || "", 10);
          curChapNum = (!Number.isNaN(parsedChap) && parsedChap >= 1 && parsedChap <= 200) ? parsedChap : 0;
          return;
        }
        if (tag === "v") {
          flushVerse();
          if (curChapNum >= 1 && attrs.id) {
            activeVerseNum = String(attrs.id);
            verseBuf = "";
            hasExplicitBreak = false;
            noiseDepth = 0;
          }
          return;
        }
        if (tag === "ve") {
          flushVerse();
          return;
        }
        if (activeVerseNum) {
          if (XML_NOISE_TAGS.has(tag)) {
            if (!selfClosing) noiseDepth++;
            return;
          }
          if (noiseDepth === 0 && XML_BREAK_TAGS.has(tag)) {
            verseBuf += "\n";
            hasExplicitBreak = true;
          }
        }
      },
      onText(txt) {
        if (inNameTag) { nameBuf += txt; return; }
        if (activeVerseNum && noiseDepth === 0) {
          verseBuf += txt.replace(/\r\n?|\n/g, " ");
        }
      },
      onCdata(txt) {
        if (inNameTag) { nameBuf += txt; return; }
        if (activeVerseNum && noiseDepth === 0) {
          if (txt.includes("\n") || txt.includes("\r")) hasExplicitBreak = true;
          verseBuf += txt;
        }
      },
      onClose(tag, isSelfClosing) {
        if (inNameTag && tag === inNameTag) {
          const clean = nameBuf.replace(/\s+/g, " ").trim();
          if (clean) {
            if (tag === "toc" && nameLevel === "2") toc2Name = clean;
            else if (tag === "h") hName = clean;
            else if (tag === "toc" && nameLevel === "1") toc1Name = clean;
            if (curBookRec && !curBookName) curBookRec.name = clean;
          }
          inNameTag = ""; nameLevel = ""; nameBuf = "";
          return;
        }
        if (activeVerseNum && !isSelfClosing && XML_NOISE_TAGS.has(tag) && noiseDepth > 0) {
          noiseDepth--;
          return;
        }
        if (tag === "book") {
          flushVerse();
          curBookIdx = -1;
          curBookRec = null;
          curChapNum = 0;
        }
      }
    });
    flushVerse();

    const built = builder.finalize();
    if (scanRes.malformedCount > 0) {
      built.warnings.push(`El XML USFX contenía ${scanRes.malformedCount} etiqueta(s) incompletas que fueron recuperadas.`);
    }
    if (!built.books.length) {
      throw new Error("No se encontraron libros canónicos en el archivo USFX XML.");
    }
    return {
      format: "usfx",
      formatLabel: "USFX XML",
      warnings: built.warnings,
      bible: {
        version: fallbackVer,
        title: fallbackVer,
        language: "es",
        license: "Instalada desde USFX XML",
        books: built.books
      }
    };
  }

  // --------------------------------------------------------------------------
  // PARSER JSON / .FSB (TODOS LOS ESQUEMAS ESTANDAR Y BIBLIOTECAS PREVIAS)
  // --------------------------------------------------------------------------
  function parseJsonBible(trimmed, fallbackVer) {
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (e) {
      throw new Error("El archivo JSON está malformado: " + (e && e.message ? e.message : "error de sintaxis"));
    }

    // 1. Esquema JVERA compacto { version, title, books: [{ n, num?, c: [[...]] }] }
    if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.books) && parsed.books.length &&
        parsed.books[0] && typeof parsed.books[0].n === "string" && Array.isArray(parsed.books[0].c)) {
      // Preservar integramente los libros/capitulos/versiculos (compatibilidad total con bibliotecas anteriores)
      const books = parsed.books.map((b, idx) => {
        const cleanBook = {
          n: String(b.n || CANONICAL_ES_NAMES[idx] || `Libro ${idx + 1}`),
          c: (b.c || []).map(ch => Array.isArray(ch) ? ch.map(v => (typeof v === "string" ? v : "")) : [])
        };
        if (b.num) cleanBook.num = Number(b.num);
        return cleanBook;
      });
      const stats = getBibleStats({ books });
      if (stats.verseCount === 0) {
        throw new Error("El archivo JSON de Biblia no contiene versículos válidos.");
      }
      const warnings = [];
      if (books.length < 66) warnings.push(`Biblia parcial: contiene ${books.length} de 66 libros canónicos.`);
      return {
        format: "json-jvera",
        formatLabel: "JSON (JVERA)",
        warnings,
        bible: {
          version: String(parsed.version || fallbackVer).slice(0, 24),
          title: String(parsed.title || parsed.version || fallbackVer),
          language: parsed.language || "es",
          license: parsed.license || "Instalada localmente",
          books
        }
      };
    }

    // 2. Esquema JSON / .fsb con { books: [{ name, number?, chapters: [...] }] } o Array [{ name/abbrev, chapters: [...] }]
    const bookList = Array.isArray(parsed)
      ? (parsed.length && parsed[0] && (Array.isArray(parsed[0].chapters) || (parsed[0].chapters && typeof parsed[0].chapters === "object")) ? parsed : null)
      : (parsed && Array.isArray(parsed.books) && parsed.books.length && parsed.books[0] &&
         (Array.isArray(parsed.books[0].chapters) || (parsed.books[0].chapters && typeof parsed.books[0].chapters === "object")) ? parsed.books : null);

    if (bookList) {
      const builder = createImportBuilder();
      for (let bi = 0; bi < bookList.length; bi++) {
        const b = bookList[bi];
        if (!b || typeof b !== "object") continue;
        const bNum = b.number ?? b.bnumber ?? b.id ?? (bookList.length === 66 ? (bi + 1) : undefined);
        const bName = b.name || b.bname || b.title || b.abbrev || "";
        const rec = builder.addBook(bName, bNum);

        if (Array.isArray(b.chapters)) {
          for (let ci = 0; ci < b.chapters.length; ci++) {
            const ch = b.chapters[ci];
            if (Array.isArray(ch)) {
              for (let vi = 0; vi < ch.length; vi++) {
                const v = ch[vi];
                if (typeof v === "string") {
                  builder.addVerse(rec, ci + 1, vi + 1, finalizeVerseText(v, true));
                } else if (v && typeof v === "object") {
                  const vNum = v.number ?? v.vnumber ?? v.verse ?? (vi + 1);
                  const vTxt = v.value ?? v.text ?? v.content ?? "";
                  builder.addVerse(rec, ci + 1, vNum, finalizeVerseText(vTxt, true));
                }
              }
            } else if (ch && typeof ch === "object") {
              const chNum = ch.number ?? ch.cnumber ?? ch.chapter ?? (ci + 1);
              const vs = ch.verses;
              if (Array.isArray(vs)) {
                for (let vi = 0; vi < vs.length; vi++) {
                  const v = vs[vi];
                  if (typeof v === "string") {
                    builder.addVerse(rec, chNum, vi + 1, finalizeVerseText(v, true));
                  } else if (v && typeof v === "object") {
                    const vNum = v.number ?? v.vnumber ?? v.verse ?? (vi + 1);
                    const vTxt = v.value ?? v.text ?? v.content ?? "";
                    builder.addVerse(rec, chNum, vNum, finalizeVerseText(vTxt, true));
                  }
                }
              } else if (vs && typeof vs === "object") {
                for (const [vk, vv] of Object.entries(vs)) {
                  const vTxt = typeof vv === "string" ? vv : (vv && (vv.value ?? vv.text ?? vv.content ?? ""));
                  builder.addVerse(rec, chNum, vk, finalizeVerseText(vTxt, true));
                }
              }
            }
          }
        } else if (b.chapters && typeof b.chapters === "object") {
          for (const [ck, chVal] of Object.entries(b.chapters)) {
            if (Array.isArray(chVal)) {
              for (let vi = 0; vi < chVal.length; vi++) {
                const v = chVal[vi];
                const vTxt = typeof v === "string" ? v : (v && (v.value ?? v.text ?? v.content ?? ""));
                const vNum = (v && typeof v === "object") ? (v.number ?? v.vnumber ?? v.verse ?? (vi + 1)) : (vi + 1);
                builder.addVerse(rec, ck, vNum, finalizeVerseText(vTxt, true));
              }
            } else if (chVal && typeof chVal === "object") {
              for (const [vk, vv] of Object.entries(chVal)) {
                const vTxt = typeof vv === "string" ? vv : (vv && (vv.value ?? vv.text ?? vv.content ?? ""));
                builder.addVerse(rec, ck, vk, finalizeVerseText(vTxt, true));
              }
            }
          }
        }
      }

      const built = builder.finalize();
      if (!built.books.length) throw new Error("No se encontraron versículos válidos en el archivo JSON/.fsb.");
      const isObjRoot = !Array.isArray(parsed);
      const version = String((isObjRoot && (parsed.abbreviation || parsed.abbrev || parsed.acronym || parsed.version)) || fallbackVer).slice(0, 24);
      const title = String((isObjRoot && (parsed.name || parsed.title)) || version);
      return {
        format: isObjRoot ? "json-fsb" : "json-array",
        formatLabel: isObjRoot ? "JSON / FSB" : "JSON (Libros)",
        warnings: built.warnings,
        bible: {
          version,
          title,
          language: (isObjRoot && parsed.language) || "es",
          license: (isObjRoot && (parsed.copyright || parsed.license)) || "Instalada desde JSON/.fsb",
          books: built.books
        }
      };
    }

    // 3. Esquema plano de versiculos [{ book/book_name, chapter, verse, text }] o { verses: [...] }
    const flatVerses = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.verses) ? parsed.verses : null);
    if (flatVerses && flatVerses.length && flatVerses[0] && typeof flatVerses[0] === "object" &&
        (flatVerses[0].chapter !== undefined || flatVerses[0].c !== undefined) &&
        (flatVerses[0].verse !== undefined || flatVerses[0].v !== undefined)) {
      const builder = createImportBuilder();
      for (const row of flatVerses) {
        if (!row || typeof row !== "object") continue;
        const bName = row.book_name ?? row.bookName ?? row.bname ?? (typeof row.book === "string" ? row.book : "");
        const bNum = row.book_number ?? row.bookNumber ?? row.bnumber ?? (typeof row.book === "number" ? row.book : undefined);
        const rec = builder.addBook(bName, bNum);
        const chNum = row.chapter ?? row.cnumber ?? row.c;
        const vNum = row.verse ?? row.vnumber ?? row.v;
        const txt = row.text ?? row.value ?? row.content ?? "";
        builder.addVerse(rec, chNum, vNum, finalizeVerseText(txt, true));
      }
      const built = builder.finalize();
      if (!built.books.length) throw new Error("No se encontraron versículos válidos en el JSON plano.");
      const isObjRoot = !Array.isArray(parsed);
      const version = String((isObjRoot && (parsed.abbreviation || parsed.abbrev || parsed.acronym || parsed.version)) || fallbackVer).slice(0, 24);
      const title = String((isObjRoot && (parsed.name || parsed.title)) || version);
      return {
        format: "json-flat",
        formatLabel: "JSON (Versículos)",
        warnings: built.warnings,
        bible: {
          version,
          title,
          language: (isObjRoot && parsed.language) || "es",
          license: (isObjRoot && (parsed.copyright || parsed.license)) || "Instalada desde JSON",
          books: built.books
        }
      };
    }

    throw new Error("Formato JSON/.fsb no reconocido.");
  }

  // --------------------------------------------------------------------------
  // PARSER CSV / TSV RFC 4180 (DELIMITADOR UNICO + CELDAS MULTILINEA)
  // --------------------------------------------------------------------------
  function detectCsvDelimiter(rawText) {
    const sampleLines = rawText.split(/\r?\n/).filter(l => l.trim().length > 0).slice(0, 10);
    const candidates = [",", ";", "\t"];
    let bestDelim = ",";
    let bestScore = -1;

    for (const d of candidates) {
      let validRows = 0;
      let totalCount = 0;
      for (const line of sampleLines) {
        let inQ = false, count = 0;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') {
            if (inQ && line[i + 1] === '"') i++;
            else inQ = !inQ;
          } else if (ch === d && !inQ) {
            count++;
          }
        }
        if (count >= 3) validRows++;
        totalCount += count;
      }
      const score = validRows * 100 + totalCount;
      if (score > bestScore) {
        bestScore = score;
        bestDelim = d;
      }
    }
    return bestDelim;
  }

  function parseCsvRows(rawText, delimiter) {
    const rows = [];
    let row = [];
    let cur = "";
    let inQ = false;
    const len = rawText.length;

    for (let i = 0; i < len; i++) {
      const ch = rawText[i];
      if (inQ) {
        if (ch === '"') {
          if (rawText[i + 1] === '"') { cur += '"'; i++; }
          else inQ = false;
        } else {
          cur += ch;
        }
      } else {
        if (ch === '"' && cur.length === 0) {
          inQ = true;
        } else if (ch === delimiter) {
          row.push(cur);
          cur = "";
        } else if (ch === "\r" || ch === "\n") {
          if (ch === "\r" && rawText[i + 1] === "\n") i++;
          row.push(cur);
          cur = "";
          if (row.some(cell => cell.trim().length > 0)) rows.push(row);
          row = [];
        } else {
          cur += ch;
        }
      }
    }
    row.push(cur);
    if (row.some(cell => cell.trim().length > 0)) rows.push(row);
    return rows;
  }

  function parseCsvBible(rawText, fallbackVer) {
    const delimiter = detectCsvDelimiter(rawText);
    const rows = parseCsvRows(rawText, delimiter);
    const builder = createImportBuilder();

    for (const cols of rows) {
      if (cols.length < 4) continue;
      // Soportar 5 columnas: num_libro, libro, capitulo, versiculo, texto
      let bNum = undefined, bName = "", chapStr = "", versStr = "", text = "";
      const c0Int = parseInt(cols[0].trim(), 10);
      const c2Int = parseInt(cols[2].trim(), 10);
      const c3Int = parseInt(cols[3].trim(), 10);
      if (cols.length >= 5 && !Number.isNaN(c0Int) && c0Int >= 1 && c0Int <= 200 &&
          !Number.isNaN(c2Int) && !Number.isNaN(c3Int) && Number.isNaN(parseInt(cols[1].trim(), 10))) {
        bNum = c0Int;
        bName = cols[1].trim();
        chapStr = cols[2].trim();
        versStr = cols[3].trim();
        text = cols.slice(4).join(delimiter);
      } else {
        bName = cols[0].trim();
        chapStr = cols[1].trim();
        versStr = cols[2].trim();
        text = cols.slice(3).join(delimiter);
      }

      const chap = parseInt(chapStr, 10);
      const vers = parseInt(versStr, 10);
      if (Number.isNaN(chap) || Number.isNaN(vers) || chap < 1 || vers < 0) continue; // salta cabecera
      const cleanText = finalizeVerseText(text, true);
      if (!bName && !bNum) continue;
      const rec = builder.addBook(bName, bNum);
      builder.addVerse(rec, chap, versStr, cleanText);
    }

    const built = builder.finalize();
    if (!built.books.length) {
      throw new Error("El archivo CSV no tiene el formato esperado: libro,capitulo,versiculo,texto");
    }
    return {
      format: "csv",
      formatLabel: delimiter === "\t" ? "TSV (Tabulado)" : "CSV",
      warnings: built.warnings,
      bible: {
        version: fallbackVer,
        title: fallbackVer,
        language: "es",
        license: "Instalada desde CSV",
        books: built.books
      }
    };
  }

  // --------------------------------------------------------------------------
  // INSPECTOR Y PARSER UNIVERSAL (RETROCOMPATIBLE + PREVISUALIZACION COMPLETA)
  // --------------------------------------------------------------------------
  function inspectBibleImport(input, fileName, options) {
    const opts = options || {};
    const fallbackVer = deriveFallbackVersion(fileName);
    const fallbackTitle = deriveFallbackTitle(fileName);
    const decoded = decodeBibleBytes(input, opts.encoding || "auto");
    const trimmed = String(decoded.text || "").trim();
    if (!trimmed) throw new Error("El archivo de Biblia está vacío.");

    let result = null;

    // 1. JSON / .fsb
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      result = parseJsonBible(trimmed, fallbackVer);
    }
    // 2. Formatos XML (Zefania, OpenSong, OSIS, USFX, Beblia / generico)
    else if (trimmed.startsWith("<")) {
      const headProbe = trimmed.slice(0, 65536).replace(/<!--[\s\S]*?-->/g, "");
      if (/<usfx\b/i.test(headProbe)) {
        result = parseUsfxXml(trimmed, fallbackVer);
      } else if (/<osis\b/i.test(headProbe) || /<osisText\b/i.test(headProbe)) {
        result = parseOsisXml(trimmed, fallbackVer);
      } else if (/<XMLBIBLE\b/i.test(headProbe) || /<BIBLEBOOK\b/i.test(headProbe)) {
        result = parseZefaniaXml(trimmed, fallbackVer);
      } else if ((/<testament\b/i.test(headProbe) || /<book\b/i.test(headProbe)) && /<chapter\b/i.test(headProbe) && /<verse\b/i.test(headProbe)) {
        result = parseBebliaXml(trimmed, fallbackVer);
      } else if (/<b\b[^>]*>/i.test(headProbe) && /<c\b[^>]*>/i.test(headProbe) && /<v\b[^>]*>/i.test(headProbe)) {
        result = parseOpenSongXml(trimmed, fallbackVer);
      } else {
        throw new Error("XML no reconocido. Formatos compatibles: Zefania XML, OpenSong XML, OSIS XML, USFX XML y Beblia XML.");
      }
    }
    // 3. CSV / TSV
    else if (/,|;|\t/.test(trimmed)) {
      result = parseCsvBible(trimmed, fallbackVer);
    } else {
      throw new Error("Formato no soportado. Usa .xml (Zefania, OpenSong, OSIS, USFX, Beblia), .xmm, .json, .fsb o .csv.");
    }

    if (result && result.bible && (!result.bible.title || result.bible.title === fallbackVer)) {
      result.bible.title = fallbackTitle;
    }

    const stats = getBibleStats(result.bible);
    if (stats.verseCount === 0) {
      throw new Error("No se encontraron versículos con texto válido en el archivo.");
    }

    const allWarnings = Array.from(new Set([...(decoded.warnings || []), ...(result.warnings || [])]));
    return {
      bible: result.bible,
      format: result.format,
      formatLabel: result.formatLabel,
      encoding: decoded.encoding,
      encodingLabel: decoded.encodingLabel,
      encodingSource: decoded.encodingSource,
      xmlDeclaredEncoding: decoded.xmlDeclaredEncoding,
      ambiguous: decoded.ambiguous,
      stats,
      sampleVerses: stats.sampleVerses,
      warnings: allWarnings
    };
  }

  function parseImportedBible(input, fileName, options) {
    return inspectBibleImport(input, fileName, options).bible;
  }

  // Gestor de carga lazy con cache en memoria
  const cache = new Map();

  async function loadBibleUrl(url, fetchOpts) {
    if (cache.has(url)) return cache.get(url);
    const resp = await fetch(url, fetchOpts || {});
    if (!resp.ok) throw new Error("No se pudo cargar la Biblia local: " + url);
    let parsed;
    if (typeof resp.arrayBuffer === "function") {
      const buf = await resp.arrayBuffer();
      parsed = parseImportedBible(new Uint8Array(buf), url.split("/").pop());
    } else {
      const txt = await resp.text();
      parsed = parseImportedBible(txt, url.split("/").pop());
    }
    cache.set(url, parsed);
    return parsed;
  }

  function clearCacheForUrl(url) {
    if (url) cache.delete(url);
    else cache.clear();
  }

  // Controlador de sesion biblica a prueba de condiciones de carrera (A -> B -> C):
  // usa identificador incremental + AbortController, conserva la Biblia y proyeccion previa ante errores,
  // y actualiza exclusivamente el overlay scripture realmente EN AIRE.
  function createBibleSessionController(opts) {
    const cfg = opts || {};
    let activeBibleId = cfg.initialBibleId || "rvr1909";
    let activeBibleData = cfg.initialBibleData || null;
    let requestSeq = 0;
    let activeAbort = null;

    const getMeta = typeof cfg.getBibleMeta === "function" ? cfg.getBibleMeta : () => null;
    const loader = typeof cfg.loadBible === "function"
      ? cfg.loadBible
      : (meta, signal) => loadBibleUrl(meta.url, signal ? { signal } : {});
    const getLiveItem = typeof cfg.getLiveScriptureItem === "function" ? cfg.getLiveScriptureItem : () => null;
    const isInstantAir = typeof cfg.isInstantAirEnabled === "function" ? cfg.isInstantAirEnabled : () => true;
    const onApplyLive = typeof cfg.onApplyLiveHit === "function" ? cfg.onApplyLiveHit : () => {};
    const onStateUpdated = typeof cfg.onStateUpdated === "function" ? cfg.onStateUpdated : () => {};
    const onNotify = typeof cfg.onNotify === "function" ? cfg.onNotify : () => {};

    function abortInFlight() {
      if (activeAbort) {
        try { activeAbort.abort(); } catch (_) {}
        activeAbort = null;
      }
    }

    function createAbortSignal() {
      if (typeof AbortController !== "undefined") {
        activeAbort = new AbortController();
        return activeAbort.signal;
      }
      activeAbort = null;
      return undefined;
    }

    async function ensureLoaded(targetId) {
      const id = targetId || activeBibleId;
      if (activeBibleData && activeBibleData.__loadedId === id && activeBibleId === id) {
        return { ok: true, stale: false, bible: activeBibleData };
      }
      const meta = getMeta(id);
      if (!meta) {
        return { ok: false, stale: false, error: new Error("Biblia no encontrada: " + id) };
      }
      const prevId = activeBibleId;
      const prevData = activeBibleData;
      const mySeq = ++requestSeq;
      abortInFlight();
      const signal = createAbortSignal();

      try {
        const parsed = await loader(meta, signal);
        if (mySeq !== requestSeq) {
          return { ok: false, stale: true };
        }
        if (!parsed || !Array.isArray(parsed.books) || !parsed.books.length) {
          throw new Error("El archivo de Biblia no contiene libros válidos.");
        }
        parsed.__loadedId = meta.id;
        parsed.version = meta.version || parsed.version;
        activeBibleId = meta.id;
        activeBibleData = parsed;
        onStateUpdated({ activeBibleId, activeBibleData, reverted: false, mappedBrowser: null });
        return { ok: true, stale: false, bible: parsed };
      } catch (err) {
        if (mySeq !== requestSeq) {
          return { ok: false, stale: true };
        }
        activeBibleId = prevId;
        activeBibleData = prevData;
        onStateUpdated({ activeBibleId, activeBibleData, reverted: true, mappedBrowser: null });
        const reason = (err && err.message) ? err.message : "error de lectura";
        onNotify(`⚠️ No se pudo cargar "${meta.version || id}": ${reason}. Se conserva la Biblia anterior.`, "warn");
        return { ok: false, stale: false, error: err };
      }
    }

    async function switchBible(newId, browserContext) {
      const ctx = browserContext || {};
      const prevId = activeBibleId;
      const prevData = activeBibleData;
      const prevBook = ctx.prevBook || null;
      const prevChapter = Number(ctx.prevChapter || 1);
      const prevVerses = Array.isArray(ctx.prevVerses) && ctx.prevVerses.length
        ? ctx.prevVerses.slice()
        : [1];

      const meta = getMeta(newId);
      if (!meta) {
        onStateUpdated({ activeBibleId: prevId, activeBibleData: prevData, reverted: true, mappedBrowser: null });
        onNotify(`⚠️ No se encontró la traducción seleccionada (${newId}); se conserva la Biblia anterior.`, "warn");
        return { ok: false, stale: false, error: new Error("Traducción no encontrada") };
      }

      const mySeq = ++requestSeq;
      abortInFlight();
      const signal = createAbortSignal();

      try {
        let parsed;
        if (prevData && prevData.__loadedId === meta.id) {
          parsed = prevData;
        } else {
          parsed = await loader(meta, signal);
        }
        if (mySeq !== requestSeq) {
          return { ok: false, stale: true };
        }
        if (!parsed || !Array.isArray(parsed.books) || !parsed.books.length) {
          throw new Error("La traducción no contiene libros válidos.");
        }
        parsed.__loadedId = meta.id;
        parsed.version = meta.version || parsed.version;
        activeBibleId = meta.id;
        activeBibleData = parsed;

        const mappedRes = prevBook
          ? resolvePassageInBible(parsed, {
              bookName: prevBook.n,
              bookNum: prevBook.num,
              chapter: prevChapter,
              verseNums: prevVerses
            })
          : { hit: null, missingVerses: prevVerses, complete: false };

        onStateUpdated({
          activeBibleId,
          activeBibleData,
          reverted: false,
          mappedBrowser: mappedRes.hit ? mappedRes : null
        });

        let liveUpdated = false;
        let livePreserved = false;
        const liveItem = getLiveItem();
        if (liveItem && isInstantAir()) {
          const targetVerLabel = parsed.version || newId;
          const pMeta = liveItem.content && liveItem.content.passageMeta;
          const useMeta = Boolean(
            pMeta &&
            pMeta.reference === liveItem.content.reference &&
            (pMeta.bookName || pMeta.bookNum) &&
            pMeta.chapter &&
            Array.isArray(pMeta.verseNums) &&
            pMeta.verseNums.length
          );
          const liveSpec = useMeta ? pMeta : { reference: (liveItem.content && liveItem.content.reference) || "" };
          const liveRes = resolvePassageInBible(parsed, liveSpec);
          if (liveRes.hit && liveRes.complete) {
            onApplyLive(liveItem, liveRes.hit);
            liveUpdated = true;
          } else if (liveRes.hit && !liveRes.complete) {
            livePreserved = true;
            onNotify(`⚠️ En ${targetVerLabel} faltan versículos de "${liveItem.content.reference}" (v. ${liveRes.missingVerses.join(", ")}); se conserva la proyección actual.`, "warn");
          } else {
            livePreserved = true;
            onNotify(`⚠️ La cita en aire "${(liveItem.content && liveItem.content.reference) || "actual"}" no existe en ${targetVerLabel}; se conserva la proyección actual.`, "warn");
          }
        } else if (!liveItem && prevBook && !mappedRes.hit) {
          onNotify(`ℹ️ ${prevBook.n} ${prevChapter}:${formatCompactVerseRanges(prevVerses)} no existe en ${parsed.version || newId}.`, "info");
        }

        return { ok: true, stale: false, bible: parsed, mappedBrowser: mappedRes.hit, liveUpdated, livePreserved };
      } catch (err) {
        if (mySeq !== requestSeq) {
          return { ok: false, stale: true };
        }
        // Recuperacion segura: mantener Biblia anterior y proyeccion actual intactas
        activeBibleId = prevId;
        activeBibleData = prevData;
        onStateUpdated({ activeBibleId, activeBibleData, reverted: true, mappedBrowser: null });
        const prevLabel = (prevData && prevData.version) || prevId;
        const reason = (err && err.message) ? err.message : "error de carga";
        onNotify(`⚠️ No se pudo cargar "${meta.version || newId}" (${reason}). Se conserva "${prevLabel}" y la proyección actual.`, "warn");
        return { ok: false, stale: false, error: err, livePreserved: Boolean(getLiveItem()) };
      }
    }

    function setActive(id, data) {
      requestSeq++;
      abortInFlight();
      activeBibleId = id;
      if (data !== undefined) activeBibleData = data;
    }

    function getState() {
      return { activeBibleId, activeBibleData, requestSeq };
    }

    return { ensureLoaded, switchBible, setActive, getState };
  }

  global.JVERA_BIBLE = {
    CANONICAL_ES_NAMES,
    BOOK_ALIASES,
    SUPPORTED_ENCODINGS,
    normalizeText,
    decodeBibleBytes,
    decodeXmlEntities,
    getBibleStats,
    getBookChapters,
    getChapterVerses,
    findBookIndex,
    parseReference,
    buildMultiVerseHit,
    buildChapterHit,
    lookupSamePassage,
    resolvePassageInBible,
    createBibleSessionController,
    stepVerse,
    searchText,
    inspectBibleImport,
    parseImportedBible,
    loadBibleUrl,
    clearCacheForUrl
  };
})(typeof window !== "undefined" ? window : globalThis);
