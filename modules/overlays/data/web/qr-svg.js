/* ==========================================================================
   JVERA Overlays Studio — Generador QR Code 100% Offline (ISO/IEC 18004)
   - Modo Byte (UTF-8), Versiones 1..10, Nivel de corrección M (15% ECC)
   - Genera SVG vectorial nítido (0 dependencias, 0 webs externas, 0 caducidad)
   ========================================================================== */

(function (global) {
  "use strict";

  // Tablas ISO/IEC 18004 para Nivel M, Versiones 1..10:
  // [version, totalCodewords, ecCodewordsPerBlock, group1Blocks, group1DataCw, group2Blocks, group2DataCw, alignCoords]
  const VER_M = [
    null,
    [1,   26, 10, 1, 16, 0,  0, []],
    [2,   44, 16, 1, 28, 0,  0, [6, 18]],
    [3,   70, 26, 1, 44, 0,  0, [6, 22]],
    [4,  100, 18, 2, 32, 0,  0, [6, 26]],
    [5,  134, 24, 2, 43, 0,  0, [6, 30]],
    [6,  172, 16, 4, 27, 0,  0, [6, 34]],
    [7,  196, 18, 4, 31, 0,  0, [6, 22, 38]],
    [8,  242, 22, 2, 38, 2, 39, [6, 24, 42]],
    [9,  292, 22, 3, 36, 2, 37, [6, 26, 46]],
    [10, 346, 26, 4, 43, 1, 44, [6, 28, 50]]
  ];

  // Version info 18-bit BCH codes for versions 7..10
  const VER_BITS = {
    7: 0x07C94, 8: 0x085BC, 9: 0x09A99, 10: 0x0A4D3
  };

  // Format info 15-bit BCH codes for ECC Level M (00) + masks 0..7
  const FORMAT_M = [
    0x5412, 0x5125, 0x5E7C, 0x5B4B, 0x45F9, 0x40CE, 0x4F97, 0x4AA0
  ];

  // GF(256) con polinomio primitivo 0x11D
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGalois() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeEcc(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const res = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ res[0];
      for (let j = 0; j < ecLen - 1; j++) res[j] = res[j + 1];
      res[ecLen - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecLen; j++) {
          res[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return res;
  }

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(str));
    }
    const enc = unescape(encodeURIComponent(str));
    const out = [];
    for (let i = 0; i < enc.length; i++) out.push(enc.charCodeAt(i) & 0xFF);
    return out;
  }

  function encodeMatrix(rawText) {
    const text = String(rawText || "").trim();
    if (!text) return null;
    const bytes = toUtf8Bytes(text);

    // Elegir versión mínima (1..10) que quepa en Nivel M
    let ver = -1;
    for (let v = 1; v <= 10; v++) {
      const info = VER_M[v];
      const totalDataCw = info[3] * info[4] + info[5] * info[6];
      const countBits = v <= 9 ? 8 : 16;
      const maxBytes = Math.floor((totalDataCw * 8 - 4 - countBits) / 8);
      if (bytes.length <= maxBytes) { ver = v; break; }
    }
    if (ver < 0) return null;

    const info = VER_M[ver];
    const ecPerBlock = info[2];
    const g1Blocks = info[3], g1Data = info[4];
    const g2Blocks = info[5], g2Data = info[6];
    const totalDataCw = g1Blocks * g1Data + g2Blocks * g2Data;

    // 1. Construir flujo de bits: Modo Byte (0100) + longitud + bytes + terminador + padding
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4);
    pushBits(bytes.length, ver <= 9 ? 8 : 16);
    for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    const maxDataBits = totalDataCw * 8;
    const termLen = Math.min(4, maxDataBits - bits.length);
    for (let i = 0; i < termLen; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCw = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let k = 0; k < 8; k++) b = (b << 1) | bits[i + k];
      dataCw.push(b);
    }
    let padToggle = 0;
    while (dataCw.length < totalDataCw) {
      dataCw.push(padToggle ? 0x11 : 0xEC);
      padToggle ^= 1;
    }

    // 2. Dividir en bloques, calcular ECC e intercalar
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let b = 0; b < g1Blocks; b++) {
      const slice = dataCw.slice(offset, offset + g1Data);
      offset += g1Data;
      dataBlocks.push(slice);
      ecBlocks.push(rsComputeEcc(slice, ecPerBlock));
    }
    for (let b = 0; b < g2Blocks; b++) {
      const slice = dataCw.slice(offset, offset + g2Data);
      offset += g2Data;
      dataBlocks.push(slice);
      ecBlocks.push(rsComputeEcc(slice, ecPerBlock));
    }

    const codewords = [];
    const maxBlockLen = Math.max(g1Data, g2Data);
    for (let i = 0; i < maxBlockLen; i++) {
      for (let b = 0; b < dataBlocks.length; b++) {
        if (i < dataBlocks[b].length) codewords.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < ecBlocks.length; b++) {
        codewords.push(ecBlocks[b][i]);
      }
    }

    // 3. Construir matriz (size x size) y patrones funcionales
    const size = ver * 4 + 17;
    const grid = Array.from({ length: size }, () => new Int8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setMod = (r, c, dark) => {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      grid[r][c] = dark ? 1 : 0;
      isFunc[r][c] = 1;
    };

    const drawFinder = (tr, tc) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = tr + dr, c = tc + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const core = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setMod(r, c, inOuter && (border || core));
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Patrones de alineamiento
    const align = info[7];
    for (let i = 0; i < align.length; i++) {
      for (let j = 0; j < align.length; j++) {
        const ar = align[i], ac = align[j];
        if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setMod(ar + dr, ac + dc, dark);
          }
        }
      }
    }

    // Patrones de sincronización (Timing)
    for (let i = 8; i < size - 8; i++) {
      setMod(6, i, i % 2 === 0);
      setMod(i, 6, i % 2 === 0);
    }

    // Módulo oscuro fijo
    setMod(size - 8, 8, true);

    // Reservar áreas de formato
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) { setMod(8, i, false); setMod(i, 8, false); }
    }
    for (let i = 0; i < 8; i++) setMod(8, size - 1 - i, false);
    for (let i = 0; i < 7; i++) setMod(size - 1 - i, 8, false);

    // Información de versión (>= 7)
    if (ver >= 7) {
      const vb = VER_BITS[ver];
      for (let i = 0; i < 18; i++) {
        const bit = ((vb >>> i) & 1) === 1;
        const r = Math.floor(i / 3);
        const c = size - 11 + (i % 3);
        setMod(r, c, bit);
        setMod(c, r, bit);
      }
    }

    // 4. Colocar codewords en zigzag
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const upward = ((right + 1) & 2) === 0;
      for (let v = 0; v < size; v++) {
        const r = upward ? (size - 1 - v) : v;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (isFunc[r][c]) continue;
          let dark = 0;
          if (bitIdx < totalBits) {
            dark = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          grid[r][c] = dark;
        }
      }
    }

    // 5. Evaluar las 8 máscaras y elegir la de menor penalización
    const maskFn = [
      (r, c) => (r + c) % 2 === 0,
      (r)    => r % 2 === 0,
      (_, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0,
      (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
      (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
      (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
      (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
    ];

    const applyFormat = (mat, mIdx) => {
      const fb = FORMAT_M[mIdx];
      for (let i = 0; i <= 5; i++) mat[8][i] = (fb >>> (14 - i)) & 1;
      mat[8][7] = (fb >>> 8) & 1;
      mat[8][8] = (fb >>> 7) & 1;
      mat[7][8] = (fb >>> 6) & 1;
      for (let i = 0; i <= 5; i++) mat[5 - i][8] = (fb >>> (5 - i)) & 1;
      for (let i = 0; i < 8; i++) mat[8][size - 1 - i] = (fb >>> i) & 1;
      for (let i = 0; i < 7; i++) mat[size - 1 - i][8] = (fb >>> (14 - i)) & 1;
    };

    const scoreMatrix = (mat) => {
      let pen = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
          if (mat[r][c] === mat[r][c - 1]) { run++; if (run === 5) pen += 3; else if (run > 5) pen += 1; }
          else run = 1;
        }
      }
      for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) {
          if (mat[r][c] === mat[r - 1][c]) { run++; if (run === 5) pen += 3; else if (run > 5) pen += 1; }
          else run = 1;
        }
      }
      for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
          const v = mat[r][c];
          if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) pen += 3;
        }
      }
      return pen;
    };

    let bestMat = null;
    let bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      const cand = grid.map(row => Int8Array.from(row));
      const fn = maskFn[m];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!isFunc[r][c] && fn(r, c)) cand[r][c] ^= 1;
        }
      }
      applyFormat(cand, m);
      const sc = scoreMatrix(cand);
      if (sc < bestScore) { bestScore = sc; bestMat = cand; }
    }

    return { size, matrix: bestMat };
  }

  const svgCache = new Map();

  function sanitizeQrHex(val, fallback) {
    const s = String(val || "").trim();
    return /^#[0-9a-fA-F]{3,6}$/.test(s) ? s : fallback;
  }

  function generateSvg(rawText, opts) {
    const key = String(rawText || "").trim();
    if (!key) return "";
    const o = (opts && typeof opts === "object") ? opts : {};
    const fg = sanitizeQrHex(o.fg, "#0f172a");
    const bg = sanitizeQrHex(o.bg, "#ffffff");
    const quiet = Math.max(2, Math.min(8, Number.isFinite(Number(o.quiet)) ? Math.round(Number(o.quiet)) : 4));
    const cacheKey = `${key}|${fg}|${bg}|${quiet}`;
    if (svgCache.has(cacheKey)) return svgCache.get(cacheKey);

    const res = encodeMatrix(key);
    if (!res) return "";
    const { size, matrix } = res;
    const dim = size + quiet * 2;
    let pathD = "";
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (matrix[r][c]) {
          pathD += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="Código QR"><rect width="${dim}" height="${dim}" fill="${bg}"/><path d="${pathD}" fill="${fg}"/></svg>`;
    if (svgCache.size > 160) svgCache.clear();
    svgCache.set(cacheKey, svg);
    return svg;
  }

  global.JVERA_QR = { encodeMatrix, generateSvg };
})(typeof window !== "undefined" ? window : globalThis);
