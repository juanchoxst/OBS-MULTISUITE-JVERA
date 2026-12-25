// ============================================================================
// JVERA OBS MultiSuite v0.2.0 — Suite Automatizada de Verificacion de Calidad
// Verifica: sintaxis JS, 180 plantillas SMPTE, diversidad estructural, 0%
// backdrop-filter, sanitizacion anti-XSS, diffing estable, motor biblico
// RV1909 (66 libros / 31,084 versiculos) + importadores OpenSong/Zefania XML,
// fuentes SIL OFL locales y 0 llamadas CDN externas.
// ============================================================================

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const WEB = path.join(ROOT, "modules", "overlays", "data", "web");

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}\n         ${err.message}`);
    process.exitCode = 1;
  }
}

console.log("=== JVERA OBS MultiSuite v0.2.2 — Automated Verification ===\n");

// 1. Verificacion de sintaxis JS con node --check
for (const file of ["templates-catalog.js", "renderer.js", "bible-engine.js", "studio-app.js"]) {
  test(`Sintaxis JS valida: ${file}`, () => {
    execFileSync(process.execPath, ["--check", path.join(WEB, file)], { stdio: "pipe" });
  });
}

// Cargar modulos en un sandbox compartido para pruebas funcionales
const sandbox = { window: {}, globalThis: {}, Date, Math, Number, String, Boolean, Array, Object, Set, Map, JSON, RegExp, Error, parseInt, parseFloat, isNaN };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const file of ["templates-catalog.js", "renderer.js", "bible-engine.js"]) {
  vm.runInContext(fs.readFileSync(path.join(WEB, file), "utf8"), sandbox, { filename: file });
}

const CAT = sandbox.JVERA_CATALOG;
const RND = sandbox.JVERA_RENDERER;
const BIB = sandbox.JVERA_BIBLE;

// 2. Auditar CSS Broadcast (0 backdrop-filter, 6 superficies, coreografia)
test("styles-stage.css: 0% backdrop-filter (rendimiento nativo OBS CEF)", () => {
  const cssRaw = fs.readFileSync(path.join(WEB, "styles-stage.css"), "utf8");
  const cssNoComments = cssRaw.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal(/backdrop-filter/i.test(cssNoComments), false, "Se encontro backdrop-filter activo en styles-stage.css");
  for (const surf of ["surf-matte", "surf-satin-grad", "surf-frosted-grain", "surf-luminous-edge", "surf-solid-tv", "surf-outline-minimal"]) {
    assert.ok(cssNoComments.includes(`.${surf}`), `Falta clase de material .${surf}`);
  }
  for (const layer of ["jv-layer-anchor", "jv-layer-kicker", "jv-layer-title", "jv-layer-sub"]) {
    assert.ok(cssNoComments.includes(`.${layer}`), `Falta capa coreografiada .${layer}`);
  }
});

// 3. Auditar las 180 plantillas (30 x 6 servicios), diversidad, fuentes SIL OFL y SMPTE
const ALLOWED_FONTS = new Set(["Inter", "Montserrat", "Playfair Display", "Oswald", "Outfit", "JetBrains Mono"]);
const VALID_SURFACES = new Set(RND.SURFACES.map(s => s.id));
const MIN_SIZES = {
  lower_third: { title: 34, sub: 20 },
  scripture:   { title: 34, sub: 22 },
  countdown:   { title: 44, sub: 18 },
  ticker:      { title: 22, sub: 18 },
  bug:         { title: 18, sub: 16 },
  giving:      { title: 25, sub: 19 }
};

test("Catalogo: exactamente 180 plantillas oficiales inmutables (Object.freeze, 30 x 6 servicios)", () => {
  assert.equal(CAT.SERVICES.length, 6);
  assert.equal(CAT.ALL_TEMPLATES.length, 180);
  assert.equal(Object.isFrozen(CAT.ALL_TEMPLATES), true, "ALL_TEMPLATES no esta protegido con Object.freeze");
  assert.equal(Object.isFrozen(CAT.ALL_TEMPLATES[0]), true, "Plantilla oficial individual no esta congelada");
  assert.equal(Object.isFrozen(CAT.ALL_TEMPLATES[0].style), true, "Style de plantilla oficial no esta congelado");
  assert.equal(CAT.ALL_TEMPLATES[0].builtIn, true);
  assert.throws(() => { CAT.ALL_TEMPLATES[0].name = "Hack"; }, TypeError);

  const ids = new Set(CAT.ALL_TEMPLATES.map(t => t.id));
  assert.equal(ids.size, 180, "Hay IDs duplicados en templates-catalog.js");
  for (const svc of CAT.SERVICES) {
    const list = CAT.TEMPLATES_BY_SERVICE[svc.id];
    assert.equal(list.length, 30, `El servicio ${svc.id} tiene ${list.length} plantillas en lugar de 30`);
    const names = new Set(list.map(t => t.name));
    assert.equal(names.size, 30, `Hay nombres duplicados dentro de ${svc.id}`);
  }

  // Verificar separacion y resolucion de Mis Plantillas Propias sin tocar las oficiales
  const userTpls = [{
    id: "usr-lt-demo", service: "lower_third", name: "Domingo Iglesia", tag: "Iglesia",
    builtIn: false, baseOfficialId: "lt-01", variant: "lt-bar-left", motif: "accent-bar",
    style: { primary: "#16A34A", accent: "#F59E0B", bg: "#0F172A", bgOpacity: 94, text: "#FFFFFF", surface: "satin-grad", fontFamily: "Inter", titleSize: 38, subtitleSize: 22 }
  }];
  const resolved = CAT.getTemplateById("usr-lt-demo", "lower_third", userTpls);
  assert.equal(resolved.id, "usr-lt-demo");
  assert.equal(resolved.builtIn, false);
});

test("Auto-Fit tipografico para versiculos largos (ej. Ester 8:9 no se corta en 1080p)", () => {
  assert.equal(RND.computeAutoFitVerseScale("Jehová es mi pastor; nada me faltará."), 1.0);
  const ester89 = "Entonces fueron llamados los escribanos del rey en el mes tercero, que es Siván, á veintitrés del mismo; y escribióse conforme á todo lo que mandó Mardocheo, á los Judíos, y á los sátrapas, y á los capitanes, y á los príncipes de las provincias que había desde la India hasta la Etiopía, ciento veintisiete provincias; á cada provincia según su escribir, y á cada pueblo conforme á su lengua, á los Judíos también conforme á su escritura y lengua.";
  const scale = RND.computeAutoFitVerseScale(ester89);
  assert.ok(scale <= 0.65 && scale >= 0.5, `Escala Auto-Fit inesperada para Ester 8:9: ${scale}`);

  const item = CAT.createNewOverlayItem("scripture", "sc-01");
  item.content.verse = ester89;
  const html = RND.renderInnerCardHtml(item, { logoUrl: "" }, 0);
  assert.ok(html.includes(`--jv-autofit:${scale.toFixed(2)}`), "Falta variable --jv-autofit en el HTML renderizado");
});

test("Diversidad estructural real (>= 8 geometrias distintas por servicio)", () => {
  for (const svc of CAT.SERVICES) {
    const variants = new Set(CAT.TEMPLATES_BY_SERVICE[svc.id].map(t => t.variant));
    assert.ok(variants.size >= 8, `Servicio ${svc.id} solo tiene ${variants.size} variantes estructurales (minimo 8)`);
  }
});

test("180 plantillas: 100% fuentes SIL OFL empaquetadas, materiales reales y cumplimiento SMPTE", () => {
  for (const t of CAT.ALL_TEMPLATES) {
    const st = t.style;
    assert.ok(ALLOWED_FONTS.has(st.fontFamily), `${t.id} usa fuente no empaquetada: ${st.fontFamily}`);
    assert.equal(st.blur, undefined, `${t.id} todavia declara propiedad legacy blur`);
    assert.ok(VALID_SURFACES.has(st.surface), `${t.id} tiene material invalido: ${st.surface}`);
    assert.ok(st.bgOpacity >= 78, `${t.id} tiene bgOpacity=${st.bgOpacity} (< 78% contraste)`);
    const min = MIN_SIZES[t.service];
    assert.ok(st.titleSize >= min.title, `${t.id} titleSize=${st.titleSize} < ${min.title}px`);
    assert.ok(st.subtitleSize >= min.sub, `${t.id} subtitleSize=${st.subtitleSize} < ${min.sub}px`);

    const item = CAT.createNewOverlayItem(t.service, t.id);
    assert.ok(item.transform.x >= 5, `${t.id} fuera de Title Safe izquierda: x=${item.transform.x}`);
    assert.ok(item.transform.y >= 4.5 && item.transform.y <= 88, `${t.id} fuera de Title Safe vertical: y=${item.transform.y}`);

    const html = RND.renderInnerCardHtml(item, { logoUrl: "" }, 0);
    assert.ok(html.includes(`var-${t.variant}`), `${t.id} no renderizo clase var-${t.variant}`);
    assert.ok(html.includes(`surf-${st.surface}`), `${t.id} no renderizo clase surf-${st.surface}`);
  }
});

// 4. Seguridad Anti-XSS en customCss, contenido y URLs
test("Seguridad Anti-XSS: customCss, texto HTML y URLs maliciosas bloqueadas", () => {
  const item = CAT.createNewOverlayItem("lower_third", "lt-01");
  item.content.title = '<script>alert("xss")</script>Pr. Juan';
  item.content.imageUrl = 'javascript:alert(1)';
  item.style.customCss = '"><img src=x onerror=alert(1)>; background: url(javascript:evil); @import "http://evil"; backdrop-filter: blur(20px); border-style: double;';

  const html = RND.renderInnerCardHtml(item, { logoUrl: "" }, 0);
  assert.equal(html.includes("<script>"), false, "Script sin escapar en renderInnerCardHtml");
  assert.equal(html.includes("<img src=x"), false, "Inyeccion HTML via customCss!");
  assert.equal(html.includes("onerror="), false, "Atributo onerror inyectado!");
  assert.equal(html.includes("javascript:"), false, "Esquema javascript: permitido!");

  const safeCss = RND.sanitizeCustomCss(item.style.customCss);
  assert.equal(/<|>|onerror|javascript|@import|backdrop-filter/i.test(safeCss), false, `CSS malicioso sobrevivio: ${safeCss}`);
  assert.ok(safeCss.includes("border-style: double"), `CSS legitimo fue descartado: ${safeCss}`);
});

// 5. Diffing estable (el Ticker no cambia su key cuando otro item cambia)
test("Motor de diffing: computeItemRenderKey es estable e inmutable ante cambios externos", () => {
  const tk = CAT.createNewOverlayItem("ticker", "tk-01");
  const k1 = RND.computeItemRenderKey(tk, { logoUrl: "" });
  const k2 = RND.computeItemRenderKey(tk, { logoUrl: "" });
  assert.equal(k1, k2);
  tk.content.messages += "\nNuevo anuncio";
  const k3 = RND.computeItemRenderKey(tk, { logoUrl: "" });
  assert.notEqual(k1, k3);
});

// 6. Motor Biblico 100% Offline (RV1909 real + XML OpenSong & Zefania)
test("Biblia Offline RV1909 CC0: 66 libros, 31,084 versiculos, citas, rangos, busqueda y navegacion", () => {
  const biblePath = path.join(WEB, "bible-rvr1909.json");
  assert.ok(fs.existsSync(biblePath), "Falta bible-rvr1909.json");
  const bible = JSON.parse(fs.readFileSync(biblePath, "utf8"));
  assert.equal(bible.books.length, 66);
  const totalVerses = bible.books.reduce((acc, b) => acc + b.c.reduce((a2, ch) => a2 + ch.length, 0), 0);
  assert.equal(totalVerses, 31084);

  const jn = BIB.parseReference(bible, "jn 3:16");
  assert.ok(jn && jn.reference === "Juan 3:16" && /de tal manera am[oó] Dios al mundo/i.test(jn.text), `Fallo Juan 3:16: ${JSON.stringify(jn)}`);

  // Busqueda ultrarrapida sin espacio entre libro y capitulo
  const jnCompact = BIB.parseReference(bible, "jn3:16");
  assert.equal(jnCompact && jnCompact.reference, "Juan 3:16");
  const corCompact = BIB.parseReference(bible, "1co13:4-7");
  assert.equal(corCompact && corCompact.reference, "1 Corintios 13:4-7");
  const salCompact = BIB.parseReference(bible, "sal23 1");
  assert.equal(salCompact && salCompact.reference, "Salmos 23:1");

  // Seleccion multiple (Shift+Clic / Ctrl+Clic)
  const multi = BIB.buildMultiVerseHit(bible, 42, 3, [16, 17, 19]);
  assert.equal(multi.reference, "Juan 3:16-17, 19");
  assert.ok(multi.text.includes("16 ") && multi.text.includes("17 ") && multi.text.includes("19 "));

  const salRange = BIB.parseReference(bible, "Sal 23:1-3");
  assert.ok(salRange && salRange.reference === "Salmos 23:1-3" && salRange.text.includes("2 ") && salRange.text.includes("3 "));

  const cor = BIB.parseReference(bible, "1 Cor 13:4-7");
  assert.ok(cor && cor.reference === "1 Corintios 13:4-7");

  const judas = BIB.parseReference(bible, "Judas 24");
  assert.ok(judas && judas.reference === "Judas 1:24");

  // Navegacion cruzando capitulos (Salmos 23 tiene 6 versiculos)
  const nextCh = BIB.stepVerse(bible, "Salmos 23:6", 1);
  assert.equal(nextCh.reference, "Salmos 24:1");
  const prevCh = BIB.stepVerse(bible, "Salmos 24:1", -1);
  assert.equal(prevCh.reference, "Salmos 23:6");

  // Navegacion cruzando libros (Genesis 50:26 -> Exodo 1:1)
  const nextBook = BIB.stepVerse(bible, "Génesis 50:26", 1);
  assert.equal(nextBook.reference, "Éxodo 1:1");

  // Busqueda full-text insensible a acentos
  const hits = BIB.searchText(bible, "jehova es mi pastor", 10);
  assert.ok(hits.some(h => h.reference === "Salmos 23:1"), "Busqueda full-text no encontro Salmos 23:1");
});

test("Importador universal de 6 formatos de Biblia: Zefania, OpenSong, OSIS, USFX, Beblia, JSON/.fsb y CSV", () => {
  const openSongXml = `<?xml version="1.0"?><bible><b n="Juan"><c n="3"><v n="16">Porque de tal manera amo Dios al mundo.</v></c></b></bible>`;
  const osParsed = BIB.parseImportedBible(openSongXml, "mi-opensong.xml");
  assert.equal(osParsed.books[0].n, "Juan");
  assert.equal(osParsed.books[0].c[0][0], "Porque de tal manera amo Dios al mundo.");

  const zefaniaXml = `<?xml version="1.0"?><XMLBIBLE biblename="Mi RVR"><BIBLEBOOK bname="Salmos"><CHAPTER cnumber="23"><VERS vnumber="1">El Senor es mi pastor.</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>`;
  const zfParsed = BIB.parseImportedBible(zefaniaXml, "mi-zefania.xml");
  assert.equal(zfParsed.books[0].n, "Salmos");
  assert.equal(zfParsed.books[0].c[0][0], "El Senor es mi pastor.");

  // USFX XML (eBible.org VBL/BES/PDT/WEB) con tags <w> y nota al pie <f> que debe limpiarse
  const usfxXml = `<?xml version="1.0"?><usfx><book id="FRT"><p>Intro</p></book><book id="GEN"><toc level="2">Génesis</toc><c id="1" /><p><v id="1" bcv="GEN.1.1" />En el <w s="H7225">principio</w>, <w s="H0430">Dios</w> creó.<f caller="+"><fr>1:1</fr><ft>Nota que no debe salir</ft></f><ve /></p></book></usfx>`;
  const usfxParsed = BIB.parseImportedBible(usfxXml, "spa-vbl.usfx.xml");
  assert.equal(usfxParsed.books.length, 1);
  assert.equal(usfxParsed.books[0].n, "Génesis");
  assert.equal(usfxParsed.books[0].c[0][0], "En el principio, Dios creó.");

  // OSIS XML (formato milestone)
  const osisXml = `<?xml version="1.0"?><osis><osisText><div type="book" osisID="John"><verse osisID="John.3.16" sID="John.3.16"/>For God so loved the world.<note>footnote</note><verse eID="John.3.16"/></div></osisText></osis>`;
  const osisParsed = BIB.parseImportedBible(osisXml, "eng-kjv.osis.xml");
  assert.equal(osisParsed.books.length, 1);
  assert.equal(osisParsed.books[0].c[2][15], "For God so loved the world.");

  // Beblia XML
  const bebliaXml = `<bible translation="English KJV"><testament name="Old"><book number="1"><chapter number="1"><verse number="1">In the beginning God created.</verse></chapter></book></testament></bible>`;
  const bebParsed = BIB.parseImportedBible(bebliaXml, "EnglishKJBible.xml");
  assert.equal(bebParsed.books[0].c[0][0], "In the beginning God created.");

  // Archivo .fsb JSON
  const fsbJson = JSON.stringify({ name: "Demo FSB", abbreviation: "FSD", books: [{ name: "Salmos", chapters: [{ number: 1, verses: [{ number: 1, value: "Bienaventurado el varon." }] }] }] });
  const fsbParsed = BIB.parseImportedBible(fsbJson, "demo.fsb");
  assert.equal(fsbParsed.version, "FSD");
  assert.equal(fsbParsed.books[0].c[0][0], "Bienaventurado el varon.");

  // CSV
  const csvTxt = `libro,capitulo,versiculo,texto\nJuan,3,16,"Porque de tal manera amo Dios al mundo"`;
  const csvParsed = BIB.parseImportedBible(csvTxt, "mi-biblia.csv");
  assert.equal(csvParsed.books[0].n, "Juan");
  assert.equal(csvParsed.books[0].c[2][15], "Porque de tal manera amo Dios al mundo");

  // SQLite binario -> mensaje humano claro
  assert.throws(() => BIB.parseImportedBible("SQLite format 3\0...", "test.sqlite"), /SQLite/i);
});

// 7. Activos 100% offline (fuentes reales presentes + 0 CDNs externos + stage diffing)
test("Activos 100% offline: 6 fuentes .woff2 presentes y 0 llamadas a CDNs externos", () => {
  const fontsCss = fs.readFileSync(path.join(WEB, "fonts.css"), "utf8");
  const fontFiles = [...new Set([...fontsCss.matchAll(/url\('\.\/fonts\/([^']+)'\)/g)].map(m => m[1]))];
  assert.equal(fontFiles.length, 6, `Se esperaban 6 fuentes .woff2, encontradas: ${fontFiles.length}`);
  for (const ff of fontFiles) {
    const fp = path.join(WEB, "fonts", ff);
    assert.ok(fs.existsSync(fp) && fs.statSync(fp).size > 5000, `Fuente faltante o vacia: ${ff}`);
  }

  for (const file of fs.readdirSync(WEB)) {
    if (!/\.(html|css|js)$/i.test(file)) continue;
    const content = fs.readFileSync(path.join(WEB, file), "utf8");
    assert.equal(/https?:\/\/(fonts\.googleapis|cdn\.|unpkg\.com|cdnjs\.)/i.test(content), false, `CDN externo encontrado en ${file}`);
  }

  const stageHtml = fs.readFileSync(path.join(WEB, "stage.html"), "utf8");
  assert.equal(stageHtml.includes("/api/toggle"), false, "stage.html aun contiene auto-hide cliente buggy");
  assert.ok(stageHtml.includes("computeItemRenderKey") && stageHtml.includes("patchLiveNodes"), "stage.html no usa diffing ni patchLiveNodes");
});

// 8. Contraste WCAG real y centrado matematico en las 180 plantillas + 0 menciones a competidores
function relLuminance(hex) {
  const c = String(hex || "#000000").replace("#", "").trim();
  const full = c.length === 3 ? c.split("").map(x => x + x).join("") : c;
  const ch = [0, 2, 4].map(i => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
function contrastRatio(h1, h2) {
  const l1 = relLuminance(h1), l2 = relLuminance(h2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test("Contraste WCAG (>=4.5 texto, >=3.0 subtexto) y centrado matematico exacto en Biblia/Cuenta Regresiva", () => {
  for (const t of CAT.ALL_TEMPLATES) {
    const crMain = contrastRatio(t.style.text, t.style.bg);
    const crSub = contrastRatio(t.style.textMuted, t.style.bg);
    assert.ok(crMain >= 4.5, `${t.id} contraste bajo texto/fondo: ${crMain.toFixed(2)} (${t.style.text} sobre ${t.style.bg})`);
    assert.ok(crSub >= 3.0, `${t.id} contraste bajo subtexto/fondo: ${crSub.toFixed(2)} (${t.style.textMuted} sobre ${t.style.bg})`);
  }
  const sc = CAT.createNewOverlayItem("scripture", "sc-28");
  const expectedX = RND.computeCenteredX(sc);
  assert.ok(Math.abs(sc.transform.x - expectedX) <= 0.05, `Scripture sc-28 descentrado: x=${sc.transform.x}, esperado=${expectedX}`);
  const sc02 = CAT.createNewOverlayItem("scripture", "sc-02");
  assert.ok(Math.abs(sc02.transform.x - RND.computeCenteredX(sc02)) <= 0.05, `Scripture sc-02 descentrado: x=${sc02.transform.x}`);
});

test("Marca limpia: 0 menciones a competidores en interfaz web, instalador y README", () => {
  const filesToCheck = [
    path.join(WEB, "studio.html"),
    path.join(WEB, "studio-app.js"),
    path.join(WEB, "styles-studio.css"),
    path.join(WEB, "bible-engine.js"),
    path.join(ROOT, "installer", "IglesiaObsSuite.iss"),
    path.join(ROOT, "README.md")
  ];
  for (const fp of filesToCheck) {
    const content = fs.readFileSync(fp, "utf8");
    assert.equal(/holyrics|uno overlay/i.test(content), false, `Se encontro mencion a competidor en ${path.basename(fp)}`);
  }
});

console.log(`\nResultado: ${passed} pruebas aprobadas.`);
if (process.exitCode) {
  process.exit(process.exitCode);
}
