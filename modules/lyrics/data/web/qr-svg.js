/* ==========================================================================
   JVERA Letras Studio — Generador QR Code 100% Offline (ISO/IEC 18004)
   - Modo Byte (UTF-8), Versiones 1..10, Nivel de corrección M (15% ECC)
   - Genera SVG vectorial nítido (0 dependencias, 0 webs externas)
   ========================================================================== */
(function (global) {
  "use strict";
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
  const VER_BITS = { 7: 0x07C94, 8: 0x085BC, 9: 0x09A99, 10: 0x0A4D3 };
  const FORMAT_M = [0x5412, 0x5125, 0x5E7C, 0x5B4B, 0x45F9, 0x40CE, 0x4F97, 0x4AA0];
  const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
  (function () {
    let x = 1;
    for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();
  const gfMul = (a, b) => (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
  function rsComputeEcc(data, ecLen) {
    let poly = [1];
    for (let i = 0; i < ecLen; i++) {
      const next = new Array(poly.length + 1).fill(0), factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) { next[j] ^= poly[j]; next[j + 1] ^= gfMul(poly[j], factor); }
      poly = next;
    }
    const res = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ res[0];
      for (let j = 0; j < ecLen - 1; j++) res[j] = res[j + 1];
      res[ecLen - 1] = 0;
      if (factor !== 0) for (let j = 0; j < ecLen; j++) res[j] ^= gfMul(poly[j + 1], factor);
    }
    return res;
  }
  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") return Array.from(new TextEncoder().encode(str));
    const enc = unescape(encodeURIComponent(str)), out = [];
    for (let i = 0; i < enc.length; i++) out.push(enc.charCodeAt(i) & 0xFF);
    return out;
  }
  function encodeMatrix(rawText) {
    const text = String(rawText || "").trim();
    if (!text) return null;
    const bytes = toUtf8Bytes(text);
    let ver = -1;
    for (let v = 1; v <= 10; v++) {
      const info = VER_M[v], totalDataCw = info[3] * info[4] + info[5] * info[6];
      const maxBytes = Math.floor((totalDataCw * 8 - 4 - (v <= 9 ? 8 : 16)) / 8);
      if (bytes.length <= maxBytes) { ver = v; break; }
    }
    if (ver < 0) return null;
    const info = VER_M[ver], ecPerBlock = info[2], g1Blocks = info[3], g1Data = info[4], g2Blocks = info[5], g2Data = info[6];
    const totalDataCw = g1Blocks * g1Data + g2Blocks * g2Data, bits = [];
    const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    pushBits(0b0100, 4); pushBits(bytes.length, ver <= 9 ? 8 : 16);
    for (const b of bytes) pushBits(b, 8);
    const termLen = Math.min(4, totalDataCw * 8 - bits.length);
    for (let i = 0; i < termLen; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    const dataCw = [];
    for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let k = 0; k < 8; k++) b = (b << 1) | bits[i + k]; dataCw.push(b); }
    for (let t = 0; dataCw.length < totalDataCw; t ^= 1) dataCw.push(t ? 0x11 : 0xEC);
    const dataBlocks = [], ecBlocks = [];
    let offset = 0;
    for (let b = 0; b < g1Blocks; b++) { const s = dataCw.slice(offset, offset + g1Data); offset += g1Data; dataBlocks.push(s); ecBlocks.push(rsComputeEcc(s, ecPerBlock)); }
    for (let b = 0; b < g2Blocks; b++) { const s = dataCw.slice(offset, offset + g2Data); offset += g2Data; dataBlocks.push(s); ecBlocks.push(rsComputeEcc(s, ecPerBlock)); }
    const codewords = [], maxB = Math.max(g1Data, g2Data);
    for (let i = 0; i < maxB; i++) for (const b of dataBlocks) if (i < b.length) codewords.push(b[i]);
    for (let i = 0; i < ecPerBlock; i++) for (const b of ecBlocks) codewords.push(b[i]);
    const size = ver * 4 + 17;
    const grid = Array.from({ length: size }, () => new Int8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
    const setMod = (r, c, d) => { if (r >= 0 && r < size && c >= 0 && c < size) { grid[r][c] = d ? 1 : 0; isFunc[r][c] = 1; } };
    const drawFinder = (tr, tc) => {
      for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
        const inO = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        setMod(tr + dr, tc + dc, inO && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)));
      }
    };
    drawFinder(0, 0); drawFinder(0, size - 7); drawFinder(size - 7, 0);
    for (const ar of info[7]) for (const ac of info[7]) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) setMod(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
    for (let i = 8; i < size - 8; i++) { setMod(6, i, i % 2 === 0); setMod(i, 6, i % 2 === 0); }
    setMod(size - 8, 8, true);
    for (let i = 0; i <= 8; i++) if (i !== 6) { setMod(8, i, false); setMod(i, 8, false); }
    for (let i = 0; i < 8; i++) setMod(8, size - 1 - i, false);
    for (let i = 0; i < 7; i++) setMod(size - 1 - i, 8, false);
    if (ver >= 7) {
      const vb = VER_BITS[ver];
      for (let i = 0; i < 18; i++) { const b = ((vb >>> i) & 1) === 1; setMod(Math.floor(i / 3), size - 11 + (i % 3), b); setMod(size - 11 + (i % 3), Math.floor(i / 3), b); }
    }
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const up = ((right + 1) & 2) === 0;
      for (let v = 0; v < size; v++) {
        const r = up ? (size - 1 - v) : v;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (isFunc[r][c]) continue;
          let d = 0;
          if (bitIdx < totalBits) { d = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1; bitIdx++; }
          grid[r][c] = d;
        }
      }
    }
    const masks = [(r,c)=>(r+c)%2===0,(r)=>r%2===0,(_,c)=>c%3===0,(r,c)=>(r+c)%3===0,(r,c)=>(Math.floor(r/2)+Math.floor(c/3))%2===0,(r,c)=>((r*c)%2)+((r*c)%3)===0,(r,c)=>(((r*c)%2)+((r*c)%3))%2===0,(r,c)=>(((r+c)%2)+((r*c)%3))%2===0];
    let bestMat = null, bestSc = Infinity;
    for (let m = 0; m < 8; m++) {
      const cand = grid.map(row => Int8Array.from(row));
      for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!isFunc[r][c] && masks[m](r, c)) cand[r][c] ^= 1;
      const fb = FORMAT_M[m];
      for (let i = 0; i <= 5; i++) cand[8][i] = (fb >>> (14 - i)) & 1;
      cand[8][7] = (fb >>> 8) & 1; cand[8][8] = (fb >>> 7) & 1; cand[7][8] = (fb >>> 6) & 1;
      for (let i = 0; i <= 5; i++) cand[5 - i][8] = (fb >>> (5 - i)) & 1;
      for (let i = 0; i < 8; i++) cand[8][size - 1 - i] = (fb >>> i) & 1;
      for (let i = 0; i < 7; i++) cand[size - 1 - i][8] = (fb >>> (14 - i)) & 1;
      let pen = 0;
      for (let r = 0; r < size; r++) { let run = 1; for (let c = 1; c < size; c++) { if (cand[r][c] === cand[r][c - 1]) { if (++run === 5) pen += 3; else if (run > 5) pen++; } else run = 1; } }
      for (let c = 0; c < size; c++) { let run = 1; for (let r = 1; r < size; r++) { if (cand[r][c] === cand[r - 1][c]) { if (++run === 5) pen += 3; else if (run > 5) pen++; } else run = 1; } }
      if (pen < bestSc) { bestSc = pen; bestMat = cand; }
    }
    return { size, matrix: bestMat };
  }
  const cache = new Map();
  function generateSvg(rawText) {
    const key = String(rawText || "").trim();
    if (!key) return "";
    if (cache.has(key)) return cache.get(key);
    const res = encodeMatrix(key);
    if (!res) return "";
    const dim = res.size + 4;
    let d = "";
    for (let r = 0; r < res.size; r++) for (let c = 0; c < res.size; c++) if (res.matrix[r][c]) d += `M${c + 2},${r + 2}h1v1h-1z`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#ffffff"/><path d="${d}" fill="#0f172a"/></svg>`;
    cache.set(key, svg);
    return svg;
  }
  global.JVERA_QR = { encodeMatrix, generateSvg };
})(typeof window !== "undefined" ? window : globalThis);
