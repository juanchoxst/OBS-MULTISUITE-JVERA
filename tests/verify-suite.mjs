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
const LYRICS_WEB = path.join(ROOT, "modules", "lyrics", "data", "web");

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
async function testAsync(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}\n         ${err.message}`);
    process.exitCode = 1;
  }
}

console.log("=== JVERA OBS MultiSuite v1.0.0 — Automated Verification ===\n");

// 1. Verificacion de sintaxis JS con node --check
for (const file of ["qr-svg.js", "templates-catalog.js", "renderer.js", "bible-engine.js", "messages-ui.js", "studio-app.js"]) {
  test(`Sintaxis JS valida (overlays): ${file}`, () => {
    execFileSync(process.execPath, ["--check", path.join(WEB, file)], { stdio: "pipe" });
  });
}
for (const file of ["lyrics-engine.js", "lyrics-motion.js", "lyrics-studio.js", "qr-svg.js"]) {
  test(`Sintaxis JS valida (lyrics): ${file}`, () => {
    execFileSync(process.execPath, ["--check", path.join(LYRICS_WEB, file)], { stdio: "pipe" });
  });
}

// Cargar modulos en un sandbox compartido para pruebas funcionales
const sandbox = {
  window: {}, globalThis: {}, Date, Math, Number, String, Boolean, Array, Object, Set, Map, JSON, RegExp, Error, Promise,
  ArrayBuffer, Int8Array, Uint8Array, TextEncoder, AbortController, setTimeout, clearTimeout,
  parseInt, parseFloat, isNaN, encodeURIComponent, unescape
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const file of ["qr-svg.js", "templates-catalog.js", "renderer.js", "bible-engine.js"]) {
  vm.runInContext(fs.readFileSync(path.join(WEB, file), "utf8"), sandbox, { filename: file });
}
vm.runInContext(fs.readFileSync(path.join(LYRICS_WEB, "lyrics-engine.js"), "utf8"), sandbox, { filename: "lyrics-engine.js" });

const QR  = sandbox.JVERA_QR;
const CAT = sandbox.JVERA_CATALOG;
const RND = sandbox.JVERA_RENDERER;
const BIB = sandbox.JVERA_BIBLE;
const LY  = sandbox.JVERA_LYRICS;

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
  item.content.paginateLong = false;
  const html = RND.renderInnerCardHtml(item, { logoUrl: "" }, 0);
  assert.ok(html.includes(`--jv-autofit:${scale.toFixed(2)}`), "Falta variable --jv-autofit en el HTML renderizado");

  // Verificar paginacion automatica legible en movil para versiculos largos
  const pages = RND.splitVersePages(ester89, 185);
  assert.ok(pages.length >= 2 && pages.every(p => p.length <= 190), `Paginacion inesperada para Ester 8:9: ${pages.length} paginas`);
  item.content.paginateLong = true;
  item.content.pageIndex = 0;
  const pagedHtml = RND.renderInnerCardHtml(item, { logoUrl: "" }, 0);
  assert.ok(pagedHtml.includes(`1/${pages.length}`), "Falta insignia de pagina 1/N en modo paginado");
});

test("Generador QR 100% offline (ISO/IEC 18004 SVG), Ticker sin salto, Reloj 12h/24h y Countdown sincronizado", () => {
  const svg = QR.generateSvg("https://judaservices.com/ofrendas?iglesia=central");
  assert.ok(svg.startsWith("<svg") && svg.includes("<path d=\"M"), "QR SVG offline invalido");
  assert.equal(QR.generateSvg(""), "");

  const gv = CAT.createNewOverlayItem("giving", "gv-01");
  gv.content.qrText = "https://tuiglesia.org/donar";
  const gvHtml = RND.renderInnerCardHtml(gv, { logoUrl: "" }, 0);
  assert.ok(gvHtml.includes("<svg") && gvHtml.includes("crispEdges"), "Tarjeta de Ofrendas no renderizo QR SVG offline");

  // Ticker bucle subpixel sin salto (.jv-tk-half) + velocidad constante px/s
  const tk = CAT.createNewOverlayItem("ticker", "tk-01");
  tk.content.speedPxPerSec = 90;
  const tkHtml = RND.renderInnerCardHtml(tk, { logoUrl: "" }, 0);
  assert.equal((tkHtml.match(/class="jv-tk-half"/g) || []).length, 2, "Ticker debe renderizar exactamente 2 mitades .jv-tk-half para bucle sin salto");

  // Bug reloj 12h AM/PM y 24h con segundos
  assert.match(RND.formatCurrentClock("12h", false), /^\d{1,2}:\d{2} (AM|PM)$/);
  assert.match(RND.formatCurrentClock("24h", true), /^\d{2}:\d{2}:\d{2}$/);

  // Countdown con compensacion de reloj servidor
  RND.setServerClockOffsetMs(0);
  const rem = RND.computeRemainingSec({ countdownMode: "duration", running: true, targetEpochMs: Date.now() + 65000, durationSec: 300 });
  assert.ok(rem >= 64 && rem <= 66, `Cuenta regresiva desfasada: ${rem}`);
});

test("Seguridad C++, OBS Dock 60fps/multi-escena, 0 dialogos nativos bloqueantes y coherencia de version", () => {
  const studioJs = fs.readFileSync(path.join(WEB, "studio-app.js"), "utf8");
  assert.equal(/\b(alert|confirm|prompt)\s*\(/.test(studioJs), false, "studio-app.js aun contiene alert/confirm/prompt nativos bloqueantes");

  const srvCpp = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "overlay-server.cpp"), "utf8");
  assert.ok(srvCpp.includes("sec-fetch-site") && srvCpp.includes("isCrossSiteBrowserMutation"), "Falta proteccion anti-CSRF en overlay-server.cpp");
  assert.ok(srvCpp.includes("bytesToWrite()"), "Falta proteccion contra fuga de buffer SSE en overlay-server.cpp");
  assert.ok(srvCpp.includes("canonicalFilePath"), "Falta canonicalizacion de rutas en serveFile()");
  assert.ok(srvCpp.includes("autoHideContentHashes_"), "Falta reinicio de autoHideSec al cambiar contenido");
  assert.ok(srvCpp.includes("controlCountdown"), "Falta endpoint autoritativo de cuenta regresiva en C++");
  assert.ok(srvCpp.includes("setServerEnabled"), "Falta control para detener/iniciar servidor en overlay-server.cpp");

  const dockCpp = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "ui", "overlays-dock.cpp"), "utf8");
  assert.ok(dockCpp.includes("fps_custom") && dockCpp.includes("obs_sceneitem_set_locked"), "OBS Dock debe fijar fps_custom y bloquear el sceneitem");
  assert.ok(dockCpp.includes("onAddBrowserSourceToAllScenes"), "Falta boton para vincular capa en todas las escenas de OBS");
  assert.ok(dockCpp.includes("onToggleServerRunning"), "Falta boton Detener/Iniciar servidor en el Dock de OBS");

  const cmakeTxt = fs.readFileSync(path.join(ROOT, "CMakeLists.txt"), "utf8");
  const cmakeVer = (cmakeTxt.match(/project\([\s\S]*?VERSION\s+([0-9.]+)/i) || [])[1];
  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, "buildspec.json"), "utf8"));
  const issTxt = fs.readFileSync(path.join(ROOT, "installer", "IglesiaObsSuite.iss"), "utf8");
  const issVer = (issTxt.match(/#define\s+AppVersion\s+"([^"]+)"/) || [])[1];
  assert.equal(spec.suite.version, cmakeVer, "Desfase de version entre CMakeLists.txt y buildspec.json");
  assert.equal(issVer, cmakeVer, "Desfase de version entre CMakeLists.txt e IglesiaObsSuite.iss");
  assert.ok(spec.suite.author.includes("Juan Vera"), "buildspec.json debe reflejar la marca Juan Vera — Juda Services");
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

    // Verificar que el atributo style="..." de la tarjeta NO se rompa por comillas dobles internas
    const styleMatch = html.match(/^<div class="[^"]+" style="([^"]+)"(?:\s+data-jv-[a-z-]+="[^"]*")*>/);
    assert.ok(styleMatch, `${t.id} tiene atributo style malformado en el HTML raiz`);
    const styleVal = styleMatch[1];
    for (const reqVar of ["--jv-font:", "--jv-tsize:", "--jv-ssize:", "--jv-maxw:", "--jv-autofit:", "--jv-dur:"]) {
      assert.ok(styleVal.includes(reqVar), `${t.id} perdio la variable CSS ${reqVar} fuera del atributo style="..."`);
    }
  }
});

test("styles-studio.css no sobrescribe font-family en selector universal * y auto-ajusta miniaturas", () => {
  const studioCss = fs.readFileSync(path.join(WEB, "styles-studio.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal(/(^|[\r\n}])\s*\*\s*\{[^}]*font-family\s*:/i.test(studioCss), false, "Selector universal * no debe fijar font-family (bloquea fuentes de overlays en /studio)");
  const studioJs = fs.readFileSync(path.join(WEB, "studio-app.js"), "utf8");
  assert.ok(studioJs.includes("function fitGalleryThumbs"), "Falta fitGalleryThumbs() para escalar exactamente las 180 miniaturas");
  assert.ok(studioJs.includes("&#39;"), "esc() debe escapar comillas simples");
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
  assert.ok(judas && judas.reference === "Judas 1:24" && judas.hasExplicitVerse === true);
  const judasRange = BIB.parseReference(bible, "Judas 24-25");
  assert.ok(judasRange && judasRange.reference === "Judas 1:24-25" && judasRange.hasExplicitVerse === true, `Fallo Judas 24-25: ${JSON.stringify(judasRange)}`);
  assert.equal(jn.hasExplicitVerse, true, "Juan 3:16 debe marcar hasExplicitVerse=true");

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
  assert.equal(osParsed.books[0].c[2][15], "Porque de tal manera amo Dios al mundo.");
  assert.equal(BIB.parseReference(osParsed, "Juan 3:16").text, "Porque de tal manera amo Dios al mundo.");

  const zefaniaXml = `<?xml version="1.0"?><XMLBIBLE biblename="Mi RVR"><BIBLEBOOK bname="Salmos"><CHAPTER cnumber="23"><VERS vnumber="1">El Senor es mi pastor.</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>`;
  const zfParsed = BIB.parseImportedBible(zefaniaXml, "mi-zefania.xml");
  assert.equal(zfParsed.books[0].n, "Salmos");
  assert.equal(zfParsed.books[0].c[22][0], "El Senor es mi pastor.");
  assert.equal(BIB.parseReference(zfParsed, "Salmos 23:1").text, "El Senor es mi pastor.");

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

  // Beblia XML (con y sin <testament>)
  const bebliaXml = `<bible translation="English KJV"><testament name="Old"><book number="1"><chapter number="1"><verse number="1">In the beginning God created.</verse></chapter></book></testament></bible>`;
  const bebParsed = BIB.parseImportedBible(bebliaXml, "EnglishKJBible.xml");
  assert.equal(bebParsed.books[0].c[0][0], "In the beginning God created.");
  const bebliaNoTest = `<bible translation="NVI Demo"><book number="43" name="Juan"><chapter number="3"><verse number="16">Porque tanto amó Dios al mundo.</verse></chapter></book></bible>`;
  const bebNoTestParsed = BIB.parseImportedBible(bebliaNoTest, "nvi.xml");
  assert.equal(bebNoTestParsed.books[0].c[2][15], "Porque tanto amó Dios al mundo.");

  // Archivo .fsb JSON con numeracion explicita discontinua
  const fsbJson = JSON.stringify({ name: "Demo FSB", abbreviation: "FSD", books: [{ name: "Salmos", number: 19, chapters: [{ number: 23, verses: [{ number: 1, value: "Bienaventurado el varón." }, { number: 4, value: "Aunque ande en valle." }] }] }] });
  const fsbParsed = BIB.parseImportedBible(fsbJson, "demo.fsb");
  assert.equal(fsbParsed.version, "FSD");
  assert.equal(fsbParsed.books[0].c[22][0], "Bienaventurado el varón.");
  assert.equal(fsbParsed.books[0].c[22][3], "Aunque ande en valle.");
  assert.equal(BIB.parseReference(fsbParsed, "Salmos 23:2"), null);

  // JSON plano y JSON arreglo de libros
  const flatJson = JSON.stringify({ name: "Plano Demo", abbrev: "PLN", verses: [{ book_name: "Juan", book_number: 43, chapter: 3, verse: 16, text: "Texto exacto con ñ y áéíóú." }] });
  const flatParsed = BIB.parseImportedBible(flatJson, "plano.json");
  assert.equal(flatParsed.version, "PLN");
  assert.equal(flatParsed.books[0].c[2][15], "Texto exacto con ñ y áéíóú.");

  // CSV con punto y coma dentro del texto (no debe corromper ";" a ",") y celda multilinea
  const csvTxt = `libro,capitulo,versiculo,texto\nJuan,3,16,"Porque de tal manera amó Dios al mundo; dio a su Hijo."\nSalmos,23,1,"Jehová es mi pastor;\nnada me faltará."`;
  const csvParsed = BIB.parseImportedBible(csvTxt, "mi-biblia.csv");
  assert.equal(csvParsed.books[0].n, "Juan");
  assert.equal(csvParsed.books[0].c[2][15], "Porque de tal manera amó Dios al mundo; dio a su Hijo.");
  assert.equal(csvParsed.books[1].c[22][0], "Jehová es mi pastor;\nnada me faltará.");

  // SQLite binario y ZIP -> mensaje humano claro
  assert.throws(() => BIB.parseImportedBible("SQLite format 3\0...", "test.sqlite"), /SQLite/i);
  assert.throws(() => BIB.parseImportedBible(new Uint8Array([0x50, 0x4B, 0x03, 0x04, 0x14, 0x00]), "biblia.zip"), /ZIP/i);
});

test("Importador Biblico Pro: codificaciones (UTF-8, BOM, UTF-16 LE/BE, Windows-1252, ISO-8859-1) y correccion manual", () => {
  const encodeUtf8 = (s) => new Uint8Array(Buffer.from(s, "utf8"));
  const encodeUtf8Bom = (s) => new Uint8Array([0xEF, 0xBB, 0xBF, ...Buffer.from(s, "utf8")]);
  const encodeUtf16LE = (s, withBom = true) => {
    const body = Buffer.from(s, "utf16le");
    return withBom ? new Uint8Array([0xFF, 0xFE, ...body]) : new Uint8Array(body);
  };
  const encodeUtf16BE = (s, withBom = true) => {
    const le = Buffer.from(s, "utf16le");
    const be = Buffer.alloc(le.length);
    for (let i = 0; i < le.length; i += 2) { be[i] = le[i + 1]; be[i + 1] = le[i]; }
    return withBom ? new Uint8Array([0xFE, 0xFF, ...be]) : new Uint8Array(be);
  };
  const CP1252_REV = new Map([
    [0x20AC, 0x80], [0x201A, 0x82], [0x0192, 0x83], [0x201E, 0x84], [0x2026, 0x85],
    [0x2018, 0x91], [0x2019, 0x92], [0x201C, 0x93], [0x201D, 0x94], [0x2013, 0x96], [0x2014, 0x97]
  ]);
  const encodeWin1252 = (s) => {
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) {
      const cp = s.charCodeAt(i);
      out[i] = CP1252_REV.has(cp) ? CP1252_REV.get(cp) : (cp & 0xFF);
    }
    return out;
  };
  const encodeLatin1 = (s) => new Uint8Array(Buffer.from(s, "latin1"));

  const sampleVerse = "¡En el principio, Señor! ¿Quién creó áéíóú ñ Ñ ü? —dijo “Amén”…";
  const latin1Verse = "¡En el principio, Señor! ¿Quién creó áéíóú ñ Ñ ü?";
  const makeZef = (encDecl, vText) =>
    `${encDecl ? `<?xml version="1.0" encoding="${encDecl}"?>\n` : ""}<XMLBIBLE biblename="Reina-Valera Prueba" acronym="RVP"><BIBLEBOOK bnumber="1" bname="Génesis"><CHAPTER cnumber="1"><VERS vnumber="1">${vText}</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>`;

  // 1. UTF-8 sin BOM
  const rUtf8 = BIB.inspectBibleImport(encodeUtf8(makeZef("UTF-8", sampleVerse)), "rvp-utf8.xml");
  assert.equal(rUtf8.encoding, "utf-8");
  assert.equal(rUtf8.bible.books[0].n, "Génesis");
  assert.equal(rUtf8.bible.books[0].c[0][0], sampleVerse);

  // 2. UTF-8 con BOM
  const rBom = BIB.inspectBibleImport(encodeUtf8Bom(makeZef("UTF-8", sampleVerse)), "rvp-bom.xml");
  assert.equal(rBom.encoding, "utf-8-bom");
  assert.equal(rBom.encodingSource, "bom");
  assert.equal(rBom.bible.books[0].c[0][0], sampleVerse);

  // 3. UTF-16 LE con BOM y sin BOM
  const r16le = BIB.inspectBibleImport(encodeUtf16LE(makeZef("UTF-16", sampleVerse), true), "rvp-16le.xml");
  assert.equal(r16le.encoding, "utf-16le");
  assert.equal(r16le.bible.books[0].c[0][0], sampleVerse);
  const r16leNoBom = BIB.inspectBibleImport(encodeUtf16LE(makeZef("UTF-16LE", sampleVerse), false), "rvp-16le-nb.xml");
  assert.equal(r16leNoBom.encoding, "utf-16le");
  assert.equal(r16leNoBom.bible.books[0].c[0][0], sampleVerse);

  // 4. UTF-16 BE con BOM y sin BOM
  const r16be = BIB.inspectBibleImport(encodeUtf16BE(makeZef("UTF-16", sampleVerse), true), "rvp-16be.xml");
  assert.equal(r16be.encoding, "utf-16be");
  assert.equal(r16be.bible.books[0].c[0][0], sampleVerse);
  const r16beNoBom = BIB.inspectBibleImport(encodeUtf16BE(makeZef("", sampleVerse), false), "rvp-16be-nb.xml");
  assert.equal(r16beNoBom.encoding, "utf-16be");
  assert.equal(r16beNoBom.bible.books[0].c[0][0], sampleVerse);

  // 5. Windows-1252 con declaracion XML y sin declaracion (deteccion automatica por rango 0x80-0x9F)
  const r1252Decl = BIB.inspectBibleImport(encodeWin1252(makeZef("windows-1252", sampleVerse)), "rvp-1252.xml");
  assert.equal(r1252Decl.encoding, "windows-1252");
  assert.equal(r1252Decl.encodingSource, "xml-declaration");
  assert.equal(r1252Decl.bible.books[0].c[0][0], sampleVerse);

  const r1252Auto = BIB.inspectBibleImport(encodeWin1252(makeZef("", sampleVerse)), "rvp-1252-auto.xml");
  assert.equal(r1252Auto.encoding, "windows-1252");
  assert.equal(r1252Auto.ambiguous, true);
  assert.equal(r1252Auto.bible.books[0].c[0][0], sampleVerse);

  // 6. ISO-8859-1 con declaracion XML y sin declaracion
  const rIsoDecl = BIB.inspectBibleImport(encodeLatin1(makeZef("ISO-8859-1", latin1Verse)), "rvp-iso.xml");
  assert.equal(rIsoDecl.encoding, "iso-8859-1");
  assert.equal(rIsoDecl.encodingSource, "xml-declaration");
  assert.equal(rIsoDecl.bible.books[0].c[0][0], latin1Verse);

  const rIsoAuto = BIB.inspectBibleImport(encodeLatin1(makeZef("", latin1Verse)), "rvp-iso-auto.xml");
  assert.equal(rIsoAuto.encoding, "iso-8859-1");
  assert.equal(rIsoAuto.ambiguous, true);
  assert.equal(rIsoAuto.bible.books[0].c[0][0], latin1Verse);

  // 7. Declaracion XML contradictoria (declara ISO-8859-1 pero bytes reales son UTF-8) + correccion manual
  const mismatchedBytes = encodeUtf8(makeZef("ISO-8859-1", latin1Verse));
  const rMismatch = BIB.inspectBibleImport(mismatchedBytes, "rvp-mismatch.xml");
  assert.equal(rMismatch.encoding, "iso-8859-1");
  assert.equal(rMismatch.ambiguous, true);
  assert.ok(rMismatch.warnings.some(w => /UTF-8/i.test(w)), "Debe advertir posible UTF-8 mal declarado");
  const rManualFix = BIB.inspectBibleImport(mismatchedBytes, "rvp-mismatch.xml", { encoding: "utf-8" });
  assert.equal(rManualFix.encoding, "utf-8");
  assert.equal(rManualFix.encodingSource, "manual");
  assert.equal(rManualFix.bible.books[0].c[0][0], latin1Verse);
});

test("Importador Biblico Pro: CDATA, entidades HTML, etiquetas anidadas, saltos de linea, comentarios y numeracion discontinua", () => {
  const complexZefania = `<?xml version="1.0" encoding="UTF-8"?>
<XMLBIBLE biblename="Biblia Fidelidad Total" version="2.0.1.18">
  <INFORMATION>
    <title>Biblia Fidelidad Total</title>
    <identifier>BFT</identifier>
    <language>es</language>
    <rights>Dominio Prueba</rights>
  </INFORMATION>
  <!-- <BIBLEBOOK bnumber="99" bname="Falso"><CHAPTER cnumber="1"><VERS vnumber="1">No debe existir</VERS></CHAPTER></BIBLEBOOK> -->
  <BIBLEBOOK bnumber="43" bname="Juan" bsname="Jn">
    <CHAPTER cnumber="3">
      <CAPTION vref="16">El amor de Dios</CAPTION>
      <VERS vnumber="16"><![CDATA[Porque de tal manera amó Dios al mundo: "A & B" <literal>,
que ha dado a su Hijo unigénito.]]></VERS>
    </CHAPTER>
  </BIBLEBOOK>
  <BIBLEBOOK bnumber="40" bname='Mateo' bsname='Mt'>
    <CHAPTER cnumber="17">
      <VERS vnumber="20">Jes&uacute;s les dijo: &ldquo;Si tuvierais fe&rdquo; &mdash;ni&ntilde;o&mdash; &amp;lt;fe&amp;gt;.<NOTE>Nota al pie ignorada</NOTE></VERS>
      <VERS vnumber="22">Y estando <STYLE css="color:#ff0000"><GRAM str="G1161">ellos</GRAM></STYLE> en Galilea;<br/>les dijo Jes&uacute;s: &#147;Am&eacute;n&#148;.</VERS>
    </CHAPTER>
    <CHAPTER cnumber="19">
      <VERS vnumber="14">Pero Jesús dijo: Dejad a los niños venir a mí.</VERS>
    </CHAPTER>
  </BIBLEBOOK>
</XMLBIBLE>`;

  const res = BIB.inspectBibleImport(complexZefania, "bft.xml");
  assert.equal(res.format, "zefania");
  assert.equal(res.bible.version, "BFT");
  assert.equal(res.bible.title, "Biblia Fidelidad Total");

  // Estadisticas REALES (no cuenta capitulos ni versiculos ausentes!)
  assert.equal(res.stats.bookCount, 2);
  assert.equal(res.stats.chapterCount, 3);
  assert.equal(res.stats.verseCount, 4);
  assert.ok(res.sampleVerses.length >= 2, "Debe incluir muestra de versiculos para previsualizacion");
  assert.ok(res.warnings.some(w => /orden/i.test(w)), "Debe advertir libros fuera de orden reordenados por bnumber");
  assert.ok(res.warnings.some(w => /discontinu/i.test(w)), "Debe advertir capitulos/versiculos discontinuos");

  // Libros ordenados por bnumber explicito: Mateo (40) antes de Juan (43)
  assert.equal(res.bible.books[0].n, "Mateo");
  assert.equal(res.bible.books[0].num, 40);
  assert.equal(res.bible.books[1].n, "Juan");
  assert.equal(res.bible.books[1].num, 43);

  // CDATA preservado integramente (con <literal>, &, comillas y salto de linea)
  const jn316 = BIB.parseReference(res.bible, "jn 3:16");
  assert.ok(jn316);
  assert.equal(jn316.text, 'Porque de tal manera amó Dios al mundo: "A & B" <literal>,\nque ha dado a su Hijo unigénito.');

  // Entidades HTML + CP1252 + sin doble decodificacion &amp;lt; + nota eliminada + etiquetas anidadas + <br/>
  const mt1720 = BIB.parseReference(res.bible, "Mateo 17:20");
  assert.equal(mt1720.text, "Jesús les dijo: “Si tuvierais fe” —niño— &lt;fe&gt;.");
  const mt1722 = BIB.parseReference(res.bible, "Mateo 17:22");
  assert.equal(mt1722.text, "Y estando ellos en Galilea;\nles dijo Jesús: “Amén”.");

  // Versiculo ausente (Mateo 17:21) NO se inventa ni desplaza el 22
  assert.equal(BIB.parseReference(res.bible, "Mateo 17:21"), null);
  const mtRange = BIB.parseReference(res.bible, "Mateo 17:20-22");
  assert.equal(mtRange.reference, "Mateo 17:20, 22");
  assert.ok(mtRange.text.includes("20 ") && mtRange.text.includes("22 ") && !mtRange.text.includes("21 "));

  // Navegacion stepVerse salta huecos de versiculos (17:20 <-> 17:22) y capitulos ausentes (17:22 <-> 19:14)
  assert.equal(BIB.stepVerse(res.bible, "Mateo 17:20", 1).reference, "Mateo 17:22");
  assert.equal(BIB.stepVerse(res.bible, "Mateo 17:22", -1).reference, "Mateo 17:20");
  assert.equal(BIB.stepVerse(res.bible, "Mateo 17:22", 1).reference, "Mateo 19:14");
  assert.equal(BIB.stepVerse(res.bible, "Mateo 19:14", -1).reference, "Mateo 17:22");

  // Biblia parcial NT-only: buscar Genesis NO debe caer en Mateo; buscar Joao (portugues) encuentra Juan
  assert.equal(BIB.parseReference(res.bible, "gen 1:1"), null);
  assert.equal(BIB.parseReference(res.bible, "João 3:16").reference, "Juan 3:16");

  // OpenSong con etiqueta <b> negrita anidada dentro de <v> no debe romper libros
  const osNestedBold = `<bible name="OpenSong Negrita"><b n="1ª Corintios" number="46"><c n="13"><v n="4">El amor es <b>sufrido</b>, es benigno.</v></c></b></bible>`;
  const osRes = BIB.inspectBibleImport(osNestedBold, "os-bold.xml");
  assert.equal(osRes.stats.bookCount, 1);
  assert.equal(BIB.parseReference(osRes.bible, "1ª Corintios 13:4").text, "El amor es sufrido, es benigno.");

  // Zefania sin bname (solo bnumber), versiculo 0 (epigrafe) y versiculo duplicado -> no desplaza v.1 y emite advertencias
  const zefEdge = `<?xml version="1.0" encoding="UTF-8"?><XMLBIBLE biblename="Zefania Bordes"><BIBLEBOOK bnumber="19"><CHAPTER cnumber="23"><VERS vnumber="0">Salmo de David.</VERS><VERS vnumber="1">Jehová es mi pastor.</VERS><VERS vnumber="1">Nada me faltará.</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>`;
  const zefEdgeRes = BIB.inspectBibleImport(zefEdge, "bordes.xml");
  assert.equal(zefEdgeRes.bible.books[0].n, "Salmos");
  assert.equal(zefEdgeRes.stats.verseCount, 1);
  assert.ok(BIB.parseReference(zefEdgeRes.bible, "Salmos 23:1").text.includes("Jehová es mi pastor.") && BIB.parseReference(zefEdgeRes.bible, "Salmos 23:1").text.includes("Nada me faltará."));
  assert.ok(zefEdgeRes.warnings.some(w => /versículo 0/i.test(w)), "Debe advertir sobre versiculo 0");
  assert.ok(zefEdgeRes.warnings.some(w => /duplicado/i.test(w)), "Debe advertir sobre versiculo duplicado");
  assert.ok(zefEdgeRes.warnings.some(w => /nombre/i.test(w)), "Debe advertir sobre nombre de libro inferido por bnumber");

  // OSIS formato contenedor (<verse osisID="...">texto</verse>) con titulo de libro y <lb/>
  const osisCont = `<?xml version="1.0" encoding="UTF-8"?><osis><osisText><div type="book" osisID="Ps"><title>Salmos</title><verse osisID="Ps.23.1">Jehová es mi pastor;<lb/>nada me faltará.<note>nota</note></verse></div></osisText></osis>`;
  const osisContRes = BIB.inspectBibleImport(osisCont, "osis-cont.xml");
  assert.equal(osisContRes.bible.books[0].n, "Salmos");
  assert.equal(BIB.parseReference(osisContRes.bible, "Salmos 23:1").text, "Jehová es mi pastor;\nnada me faltará.");

  // CSV con punto y coma, TSV tabulado y CSV de 5 columnas + JSON arreglo de libros (Bodruk)
  const semiCsv = `libro;capitulo;versiculo;texto\nJuan;3;16;Porque de tal manera, amó Dios al mundo.`;
  assert.equal(BIB.parseReference(BIB.parseImportedBible(semiCsv, "semi.csv"), "Juan 3:16").text, "Porque de tal manera, amó Dios al mundo.");
  const tsv5 = `43\tJuan\t3\t16\tTexto tabulado; con coma, ñ y á.`;
  assert.equal(BIB.parseReference(BIB.parseImportedBible(tsv5, "bib.tsv"), "Juan 3:16").text, "Texto tabulado; con coma, ñ y á.");
  const bodrukJson = JSON.stringify([{ name: "Génesis", abbrev: "gn", chapters: [["En el principio creó Dios los cielos y la tierra."]] }]);
  assert.equal(BIB.parseReference(BIB.parseImportedBible(bodrukJson, "es_rvr.json"), "Génesis 1:1").text, "En el principio creó Dios los cielos y la tierra.");

  // Compatibilidad retroactiva RV1909 + lookupSamePassage entre Biblia completa (66) y Biblia parcial (NT)
  const rv1909Raw = new Uint8Array(fs.readFileSync(path.join(WEB, "bible-rvr1909.json")));
  const rvInsp = BIB.inspectBibleImport(rv1909Raw, "bible-rvr1909.json");
  assert.equal(rvInsp.stats.bookCount, 66);
  assert.equal(rvInsp.stats.chapterCount, 1189);
  assert.equal(rvInsp.stats.verseCount, 31084);
  const mappedToPartial = BIB.lookupSamePassage(res.bible, 42, 3, 16, 16, { n: "Juan", num: 43 });
  assert.ok(mappedToPartial && mappedToPartial.reference === "Juan 3:16", "lookupSamePassage debe mapear Juan 3:16 hacia una Biblia parcial NT");
});

test("Fidelidad Buscador -> Proyeccion OBS, Previsualizacion UI y Proteccion contra sobrescritura", () => {
  // 1. Paridad exacta entre texto en buscador/capitulo y texto renderizado en OBS (/stage)
  const specialXml = `<?xml version="1.0" encoding="UTF-8"?><XMLBIBLE biblename="Paridad OBS" acronym="PAR"><BIBLEBOOK bnumber="19" bname="Salmos"><CHAPTER cnumber="23"><VERS vnumber="1"><![CDATA[¡Jehová es mi pastor; <nada> & "nadie" me faltará!\nEn lugares de delicados pastos —niño— me hará descansar.]]></VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>`;
  const parsed = BIB.parseImportedBible(specialXml, "paridad.xml");
  const searchHit = BIB.searchText(parsed, "delicados pastos", 5)[0];
  const chapterEntry = BIB.getChapterVerses(parsed.books[0], 23)[0];
  assert.ok(searchHit && chapterEntry);
  assert.equal(searchHit.text, chapterEntry.text);

  const scItem = CAT.createNewOverlayItem("scripture", "sc-01");
  scItem.content.reference = searchHit.reference;
  scItem.content.version = searchHit.version;
  scItem.content.verse = searchHit.text;
  scItem.content.paginateLong = false;
  const stageHtml = RND.renderInnerCardHtml(scItem, { logoUrl: "" }, 0);
  const m = stageHtml.match(/<div class="jv-sc-verse[^"]*">([\s\S]*?)<\/div>/);
  assert.ok(m, "No se encontro .jv-sc-verse en HTML de proyeccion OBS");
  const decodedStageVerse = BIB.decodeXmlEntities(m[1]);
  assert.equal(decodedStageVerse, searchHit.text, "El texto proyectado en OBS difiere del texto en el buscador");

  // Verificar que CSS preserva saltos de linea tanto en Studio (.bib-vtxt) como en OBS (.jv-sc-verse)
  const stageCss = fs.readFileSync(path.join(WEB, "styles-stage.css"), "utf8");
  const studioCss = fs.readFileSync(path.join(WEB, "styles-studio.css"), "utf8");
  assert.ok(/\.jv-sc-verse\s*\{[^}]*white-space\s*:\s*pre-line/i.test(stageCss), ".jv-sc-verse debe usar white-space: pre-line");
  assert.ok(/\.bib-vtxt\s*\{[^}]*white-space\s*:\s*pre-line/i.test(studioCss), ".bib-vtxt debe usar white-space: pre-line");

  // 2. Verificar elementos de previsualizacion previa a importar y lectura binaria ArrayBuffer
  const studioHtml = fs.readFileSync(path.join(WEB, "studio.html"), "utf8");
  const studioJs = fs.readFileSync(path.join(WEB, "studio-app.js"), "utf8");
  for (const id of ["impBibFormatBadge", "impBibEncodingBadge", "impBibEncodingSelect", "impBibStatBooks", "impBibStatChapters", "impBibStatVerses", "bibleImportSampleList", "bibleImportWarningsBox", "bibleImportCollisionBox", "impBibAllowOverwrite"]) {
    assert.ok(studioHtml.includes(`id="${id}"`), `Falta elemento de previsualizacion #${id} en studio.html`);
  }
  assert.ok(studioJs.includes("readAsArrayBuffer") && studioJs.includes("inspectBibleImport") && studioJs.includes("onBibleImportEncodingChanged") && studioJs.includes("refreshBibleImportCollisionNotice"),
    "studio-app.js debe leer ArrayBuffer, previsualizar con inspectBibleImport y soportar cambio manual de codificacion y aviso de colision");

  // 3. Proteccion servidor C++ contra sobrescritura accidental (allowOverwrite=false por defecto) y rollback de saveBiblesIndex
  const ovSrv = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "overlay-server.cpp"), "utf8");
  const ovHdr = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "overlay-server.hpp"), "utf8");
  assert.ok(ovSrv.includes("realBookCount") && ovSrv.includes("realChapterCount") && ovSrv.includes('toBool(false)') && ovSrv.includes("sendJson(socket, 409"),
    "overlay-server.cpp debe contar libros/capitulos/versiculos reales, usar allowOverwrite=false por defecto y responder HTTP 409");
  assert.ok(ovHdr.includes("bool saveBiblesIndex() const;"), "overlay-server.hpp debe declarar bool saveBiblesIndex() const");
  assert.ok(ovSrv.includes("bool OverlayServer::saveBiblesIndex() const") && ovSrv.includes("if (!saveBiblesIndex())") && ovSrv.includes("atomicRestoreRawBytes") && ovSrv.includes("biblesIndex_ = prevIndex;"),
    "overlay-server.cpp debe verificar saveBiblesIndex() y revertir estado/archivo en caso de fallo");
  assert.equal(studioJs.includes("existing ? allowOverwrite : true"), false,
    "studio-app.js no debe enviar allowOverwrite=true por defecto");
  assert.ok(studioJs.includes("collisionSlug") && studioJs.includes("allowOverwrite: false"),
    "studio-app.js debe vincular la confirmacion de reemplazo a la sigla especifica y usar allowOverwrite=false por defecto");
});

test("Regresion Biblias parciales, seleccion discontinua (16,18), cambio de traduccion EN AIRE y fidelidad E2E", () => {
  // 1. Reproduccion exacta: Juan 1:1 NO debe devolver Mateo 1:1 en Biblia parcial cuando sourceBook esta definido
  const mateoOnly = BIB.parseImportedBible(
    `<XMLBIBLE biblename="Solo Mateo" acronym="SMT"><BIBLEBOOK bnumber="40" bname="Mateo"><CHAPTER cnumber="1"><VERS vnumber="1">Libro de la genealogía de Jesucristo.</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>`,
    "solo-mateo.xml"
  );
  assert.equal(BIB.lookupSamePassage(mateoOnly, 0, 1, 1, 1, { n: "Juan", num: 43 }), null,
    "lookupSamePassage con sourceBook=Juan no debe recurrir al indice posicional 0 (Mateo)");
  assert.equal(BIB.lookupSamePassage(mateoOnly, 0, 1, 1, 1, { n: "Juan" }), null);
  assert.equal(BIB.lookupSamePassage(mateoOnly, 0, 1, 1, 1, { num: 43 }), null);
  assert.equal(BIB.lookupSamePassage(mateoOnly, 0, 1, 1, 1, {}), null);
  const mateoHit = BIB.lookupSamePassage(mateoOnly, 42, 1, 1, 1, { n: "Mateo", num: 40 });
  assert.ok(mateoHit && mateoHit.reference === "Mateo 1:1", "Debe encontrar Mateo por sourceBook aunque bookIdx sea distinto");

  // 2. Preservacion exacta de seleccion discontinua [16, 18] (NUNCA expandir a 16, 17, 18)
  const trSpanish = BIB.parseImportedBible(
    `<XMLBIBLE biblename="Traduccion ES" acronym="TES">
      <BIBLEBOOK bnumber="19" bname="Salmos"><CHAPTER cnumber="23"><VERS vnumber="1">Jehová es mi pastor; nada me faltará.</VERS></CHAPTER></BIBLEBOOK>
      <BIBLEBOOK bnumber="43" bname="Juan"><CHAPTER cnumber="3">
        <VERS vnumber="16">Porque de tal manera amó Dios al mundo.</VERS>
        <VERS vnumber="17">Porque no envió Dios a su Hijo al mundo para condenar al mundo.</VERS>
        <VERS vnumber="18">El que en él cree, no es condenado.</VERS>
      </CHAPTER></BIBLEBOOK>
    </XMLBIBLE>`,
    "tes.xml"
  );
  const trEnglish = BIB.parseImportedBible(
    `<XMLBIBLE biblename="English Translation" acronym="TEN">
      <BIBLEBOOK bnumber="19" bname="Psalms"><CHAPTER cnumber="23"><VERS vnumber="1">The LORD is my shepherd; I shall not want.</VERS></CHAPTER></BIBLEBOOK>
      <BIBLEBOOK bnumber="43" bname="John"><CHAPTER cnumber="3">
        <VERS vnumber="16">For God so loved the world.</VERS>
        <VERS vnumber="17">For God sent not his Son into the world to condemn the world.</VERS>
        <VERS vnumber="18">He that believeth on him is not condemned.</VERS>
      </CHAPTER></BIBLEBOOK>
    </XMLBIBLE>`,
    "ten.xml"
  );
  const trPartialNo18 = BIB.parseImportedBible(
    `<XMLBIBLE biblename="Parcial Sin 18" acronym="P18">
      <BIBLEBOOK bnumber="43" bname="Juan"><CHAPTER cnumber="3">
        <VERS vnumber="16">Solo versiculo 16 presente.</VERS>
      </CHAPTER></BIBLEBOOK>
    </XMLBIBLE>`,
    "p18.xml"
  );

  // lookupSamePassage con array discontinuo [16, 18]
  const discHit = BIB.lookupSamePassage(trEnglish, 1, 3, [16, 18], null, { n: "Juan", num: 43 });
  assert.ok(discHit);
  assert.equal(discHit.reference, "John 3:16, 18");
  assert.deepEqual(Array.from(discHit.verseNums), [16, 18]);
  assert.equal(discHit.text.includes("condemn the world"), false, "No debe incluir versiculo 17 al mapear [16, 18]");

  // parseReference directo con seleccion discontinua "Juan 3:16, 18"
  const parsedDisc = BIB.parseReference(trEnglish, "Juan 3:16, 18");
  assert.ok(parsedDisc);
  assert.equal(parsedDisc.reference, "John 3:16, 18");
  assert.deepEqual(Array.from(parsedDisc.verseNums), [16, 18]);

  // 3. Cambio de traduccion cuando buscador (Salmos 23:1) != EN AIRE (Juan 3:16, 18)
  const onAirHit = BIB.buildMultiVerseHit(trSpanish, 1, 3, [16, 18]);
  assert.equal(onAirHit.reference, "Juan 3:16, 18");
  const livePassageMeta = {
    reference: onAirHit.reference,
    bookName: onAirHit.bookName,
    bookNum: onAirHit.bookNum,
    chapter: onAirHit.chapter,
    verseNums: onAirHit.verseNums.slice()
  };

  // Traducir la referencia realmente EN AIRE hacia trEnglish (con y sin passageMeta)
  const resWithMeta = BIB.resolvePassageInBible(trEnglish, livePassageMeta);
  assert.equal(resWithMeta.complete, true);
  assert.equal(resWithMeta.hit.reference, "John 3:16, 18");
  assert.deepEqual(Array.from(resWithMeta.hit.verseNums), [16, 18]);

  const resByRefOnly = BIB.resolvePassageInBible(trEnglish, { reference: "Juan 3:16, 18" });
  assert.equal(resByRefOnly.complete, true);
  assert.equal(resByRefOnly.hit.reference, "John 3:16, 18");
  assert.deepEqual(Array.from(resByRefOnly.hit.verseNums), [16, 18]);

  // Si falta el libro o algun versiculo en la traduccion destino, detectar incompleto / no encontrado para conservar proyeccion
  const resMissingBook = BIB.resolvePassageInBible(mateoOnly, livePassageMeta);
  assert.equal(resMissingBook.hit, null);
  assert.equal(resMissingBook.complete, false);

  const resMissing18 = BIB.resolvePassageInBible(trPartialNo18, livePassageMeta);
  assert.equal(resMissing18.complete, false);
  assert.deepEqual(Array.from(resMissing18.missingVerses), [18]);

  // Verificar que studio-app.js usa el controlador de sesion sin condiciones de carrera
  const studioJs = fs.readFileSync(path.join(WEB, "studio-app.js"), "utf8");
  assert.ok(
    studioJs.includes("buildPassageMeta") &&
    studioJs.includes("createBibleSessionController") &&
    studioJs.includes("sess.switchBible") &&
    studioJs.includes("const prevVerses = Array.isArray(bibSelectedVerses)"),
    "studio-app.js debe usar createBibleSessionController, preservar prevVerses exactos y traducir el overlay EN AIRE"
  );

  // 4. Fidelidad completa de punta a punta: archivo Windows-1252 + CDATA -> importacion -> almacenamiento JSON -> recarga -> buscador -> previsualizacion -> salida OBS
  const CP1252_REV = new Map([
    [0x201C, 0x93], [0x201D, 0x94], [0x2014, 0x97], [0x2026, 0x85]
  ]);
  const encodeWin1252 = (s) => {
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) {
      const cp = s.charCodeAt(i);
      out[i] = CP1252_REV.has(cp) ? CP1252_REV.get(cp) : (cp & 0xFF);
    }
    return out;
  };
  const expectedText = '¡Señor, tú eres bueno! —dijo “niño” <A & B>…\nEn el principio creó Dios áéíóú ñ Ñ.';
  const rawXml = `<?xml version="1.0" encoding="windows-1252"?>\n<XMLBIBLE biblename="Fidelidad E2E" acronym="FE2E"><BIBLEBOOK bnumber="19" bname="Salmos"><CHAPTER cnumber="23"><VERS vnumber="1"><![CDATA[${expectedText}]]></VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>`;

  // Archivo -> Importacion + Previsualizacion
  const inspected = BIB.inspectBibleImport(encodeWin1252(rawXml), "fe2e.xml");
  assert.equal(inspected.encoding, "windows-1252");
  assert.equal(inspected.sampleVerses[0].text, expectedText);

  // Almacenamiento JSON -> Recarga (como hace overlay-server.cpp + loadBibleUrl)
  const storedBytes = new Uint8Array(Buffer.from(JSON.stringify(inspected.bible), "utf8"));
  const reloaded = BIB.parseImportedBible(storedBytes, "fe2e.json");
  assert.equal(reloaded.books[0].c[22][0], expectedText);

  // Buscador + Capitulo
  const chapterVerse = BIB.getChapterVerses(reloaded.books[0], 23)[0];
  const searchVerse = BIB.searchText(reloaded, "principio creo dios", 5)[0];
  assert.equal(chapterVerse.text, expectedText);
  assert.equal(searchVerse.text, expectedText);

  // Salida OBS (/stage via renderer.js)
  const scItem = CAT.createNewOverlayItem("scripture", "sc-01");
  scItem.content.reference = searchVerse.reference;
  scItem.content.version = searchVerse.version;
  scItem.content.verse = searchVerse.text;
  scItem.content.paginateLong = false;
  const obsHtml = RND.renderInnerCardHtml(scItem, { logoUrl: "" }, 0);
  const obsMatch = obsHtml.match(/<div class="jv-sc-verse[^"]*">([\s\S]*?)<\/div>/);
  assert.ok(obsMatch, "No se encontro .jv-sc-verse en salida OBS");
  assert.equal(BIB.decodeXmlEntities(obsMatch[1]), expectedText, "Texto proyectado en OBS debe ser identico al archivo original");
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

test("Arquitectura Pro v1.0.0: core/ (migracion + seguridad HTTP) y modulo independiente modules/lyrics", () => {
  // Nucleo compartido core/
  for (const h of ["brand.hpp", "atomic-json.hpp", "config-migration.hpp", "display-manager.hpp", "http-security.hpp", "suite-backup.hpp", "suite-meta.hpp"]) {
    assert.ok(fs.existsSync(path.join(ROOT, "core", "include", "jvera", "core", h)), `Falta core/${h}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, "ROADMAP.md")) && fs.existsSync(path.join(ROOT, "MANUAL-USUARIO.md")), "Falta ROADMAP.md o MANUAL-USUARIO.md");
  assert.equal(fs.existsSync(path.join(ROOT, "modules", "director")), false, "modules/director no debe existir");

  // Escalado vectorial multi-resolucion (720p/1080p/1440p/4K/9:16) en stage.html y lyrics-stream.html
  const ovStageHtml = fs.readFileSync(path.join(WEB, "stage.html"), "utf8");
  const lyStreamHtml = fs.readFileSync(path.join(LYRICS_WEB, "lyrics-stream.html"), "utf8");
  assert.ok(ovStageHtml.includes("syncResolutionScale") && lyStreamHtml.includes("syncResolutionScale"), "stage.html y lyrics-stream.html deben escalar vectorialmente a 720p/1080p/4K/9:16");

  // Modulo independiente modules/lyrics (:4490)
  const lyrRoot = path.join(ROOT, "modules", "lyrics");
  assert.ok(fs.existsSync(path.join(lyrRoot, "data", "jvera-icon.png")), "Falta jvera-icon.png en modules/lyrics/data/");
  const seed = JSON.parse(fs.readFileSync(path.join(LYRICS_WEB, "lyrics-seed.json"), "utf8"));
  assert.ok(Array.isArray(seed.songs) && seed.songs.length >= 6, "lyrics-seed.json debe incluir al menos 6 himnos");
  assert.ok(LY.searchSongs(seed.songs, "sublime gracia").length >= 1, "Busqueda de letras pre-indexada fallo");
  assert.ok(typeof seed.songs[0]._searchHay === "string", "searchSongs debe pre-indexar _searchHay");

  // Limpieza automatica de acordes + importacion ChordPro y OpenSong XML
  assert.equal(LY.stripInlineChords("[G]Sublime [C/E]gracia del [D7]Señor"), "Sublime gracia del Señor");
  const cpSong = LY.parseImportedSongFile("{title: Mi Canto}\n{key: G}\n{soc}\n[G]Santo es el [C]Señor\n{eoc}", "canto.cho")[0];
  assert.equal(cpSong.title, "Mi Canto");
  assert.equal(cpSong.slides[0].tag, "Coro");
  assert.equal(cpSong.slides[0].lines, "Santo es el Señor");
  const osSong = LY.parseImportedSongFile("\uFEFF<song><title>Alabanza</title><key>D</key><lyrics>[V1]\n.D   G\n Te alabo hoy\n</lyrics></song>", "alabanza.xml")[0];
  assert.equal(osSong.slides[0].lines, "Te alabo hoy");

  // 4 paginas web + CSS de Letras presentes y 0% backdrop-filter activo
  assert.ok(LY.MOTION_THEMES.length >= 10 && LY.STREAM_PRESETS.length >= 10 && LY.STAGE_THEMES.length >= 12, "Catalogo Pro de Letras incompleto");
  const splitRes = LY.autoSplitSlides([{ id: "s1", tag: "Verso 1", lines: "L1\nL2\nL3\nL4" }], 2);
  assert.equal(splitRes.length, 2, "autoSplitSlides debe dividir 4 lineas en 2 diapositivas");
  assert.ok(LY.computeAutoFitScale("¡Cuán grande es Él! ¡Cuán grande es Él!") < 1.0, "computeAutoFitScale debe ajustar lineas largas");

  for (const outFile of ["lyrics-stream.html", "lyrics-stage.html", "lyrics-confidence.html"]) {
    const html = fs.readFileSync(path.join(LYRICS_WEB, outFile), "utf8");
    const htmlNoComments = html.replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(html.includes("/events") && html.includes('addEventListener("lyrics"'), `${outFile} debe conectarse a SSE lyrics`);
    assert.equal(/backdrop-filter/i.test(htmlNoComments), false, `${outFile} no debe usar backdrop-filter`);
  }
  const lyrStudioJs = fs.readFileSync(path.join(LYRICS_WEB, "lyrics-studio.js"), "utf8");
  assert.ok(lyrStudioJs.includes("/api/lyrics/state") && lyrStudioJs.includes('addEventListener("lyrics"') && lyrStudioJs.includes("history.replaceState") && lyrStudioJs.includes("/api/obs/attach") && lyrStudioJs.includes("/api/monitors/launch"), "lyrics-studio.js debe incluir SSE, limpieza PIN, Auto-OBS y Multimonitor");
  const lyrStudioCss = fs.readFileSync(path.join(LYRICS_WEB, "lyrics-studio.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal(/backdrop-filter/i.test(lyrStudioCss), false, "lyrics-studio.css no debe usar backdrop-filter");

  // Backend C++ independiente en modules/lyrics + atajos nativos OBS + media/timer/logo + multimonitor
  const lyrSrv = fs.readFileSync(path.join(lyrRoot, "src", "lyrics-server.cpp"), "utf8");
  assert.ok(lyrSrv.includes("kMaxHttpHeaderBytes") && lyrSrv.includes("constantTimeEquals") && lyrSrv.includes("pinLimiter_") && lyrSrv.includes("createPreUpgradeSnapshot"), "lyrics-server.cpp debe usar seguridad HTTP y snapshots de core/");
  assert.ok(lyrSrv.includes("migrateLegacyDataIfNeeded") && lyrSrv.includes("/api/lyrics/media/upload") && lyrSrv.includes("Partial Content") && lyrSrv.includes("controlStageTimer"), "lyrics-server.cpp debe soportar media upload, Range 206 y stageTimer");
  assert.ok(lyrSrv.includes("obs_frontend_open_projector") && lyrSrv.includes("/api/monitors/identify") && lyrSrv.includes("/api/obs/attach"), "lyrics-server.cpp debe soportar Proyector Nativo OBS, Identificar Monitores y Auto-Attach OBS");
  const lyrMain = fs.readFileSync(path.join(lyrRoot, "src", "plugin-main.cpp"), "utf8");
  assert.ok(lyrMain.includes("jvera_lyrics_next") && lyrMain.includes("jvera_lyrics_prev") && lyrMain.includes("jvera_lyrics_toggle"), "modules/lyrics debe registrar sus 3 atajos OBS");
});

test("Seguridad HTTP/PIN, Pre-Indexado Biblico, Control Deck y Desinstalador Selectivo en Instalador", () => {
  const srvCpp = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "overlay-server.cpp"), "utf8");
  assert.ok(srvCpp.includes("kMaxHttpHeaderBytes") && srvCpp.includes("constantTimeEquals") && srvCpp.includes("pinLimiter_") && srvCpp.includes("createPreUpgradeSnapshot"), "overlay-server.cpp debe usar limite 16KB headers, rate-limit PIN y snapshots");
  assert.ok(srvCpp.includes("/api/obs/status") && srvCpp.includes("/api/messages/project"), "overlay-server.cpp debe exponer Control Deck y Mensajes");
  assert.equal(srvCpp.includes("/api/lyrics/"), false, "overlay-server.cpp ya no debe mezclar rutas de Letras (SRP)");

  const bibJs = fs.readFileSync(path.join(WEB, "bible-engine.js"), "utf8");
  assert.ok(bibJs.includes("ensureNormalizedSearchIndex") && bibJs.includes("_normIndex"), "bible-engine.js debe usar indice pre-normalizado");

  const studioJs = fs.readFileSync(path.join(WEB, "studio-app.js"), "utf8");
  const deckHtml = fs.readFileSync(path.join(WEB, "deck.html"), "utf8");
  assert.ok(studioJs.includes("history.replaceState") && deckHtml.includes("history.replaceState"), "Studio y Deck deben limpiar ?pin= de la URL tras guardarlo");

  const iss = fs.readFileSync(path.join(ROOT, "installer", "IglesiaObsSuite.iss"), "utf8");
  assert.ok(iss.includes('Name: "multirtmp"') && iss.includes('Name: "overlays"') && iss.includes('Name: "lyrics"'), "Instalador debe ofrecer las 3 utilidades independientes");
  assert.ok(iss.includes("; Components: multirtmp") && iss.includes("; Components: overlays") && iss.includes("; Components: lyrics"), "[InstallDelete] debe respetar componentes seleccionados");
  assert.ok(iss.includes("ShowSelectiveUninstallDialog") && iss.includes("UsePreviousSetupType=yes"), "Instalador debe incluir desinstalador grafico selectivo y preservar seleccion previa");
});

test("Multi-RTMP: motor C++, atajos OBS, Clave rapida, Pista audio 1-6, Vertical 9:16 y paridad de marca JV", () => {
  const rtmpDir = path.join(ROOT, "modules", "multi-rtmp");
  const iconPath = path.join(rtmpDir, "data", "jvera-icon.png");
  assert.ok(fs.existsSync(iconPath) && fs.statSync(iconPath).size > 5000, "Falta icono oficial jvera-icon.png en modules/multi-rtmp/data/");

  const mainCpp = fs.readFileSync(path.join(rtmpDir, "src", "plugin-main.cpp"), "utf8");
  assert.ok(mainCpp.includes("OBS_FRONTEND_EVENT_STREAMING_STOPPED"), "Falta manejador OBS_FRONTEND_EVENT_STREAMING_STOPPED en Multi-RTMP");
  assert.ok(mainCpp.includes("jvera_multirtmp_start_all") && mainCpp.includes("jvera_multirtmp_stop_all"), "Faltan atajos globales nativos de OBS en Multi-RTMP");

  const targetCpp = fs.readFileSync(path.join(rtmpDir, "src", "stream-target.cpp"), "utf8");
  assert.ok(targetCpp.includes("StreamState::Reconnecting") && targetCpp.includes("forceImmediate"), "stop() debe forzar salida inmediata cuando esta en Reconnecting");

  const mgrCpp = fs.readFileSync(path.join(rtmpDir, "src", "stream-manager.cpp"), "utf8");
  assert.ok(mgrCpp.includes("moveTarget") && mgrCpp.includes("updateStreamKey") && mgrCpp.includes("missingKeyCount"), "Faltan metodos moveTarget/updateStreamKey/missingKeyCount en StreamManager");

  const wizCpp = fs.readFileSync(path.join(rtmpDir, "src", "ui", "target-wizard-dialog.cpp"), "utf8");
  assert.ok(wizCpp.includes("audioTrackCombo_") && wizCpp.includes("keyframeCombo_"), "Faltan controles de Pista de Audio OBS y Keyframe en TargetWizardDialog");
  assert.ok(wizCpp.includes("QSize(1080, 1920)") && wizCpp.includes("QSize(720, 1280)"), "Faltan resoluciones Vertical 9:16 en TargetWizardDialog");

  const dockCpp = fs.readFileSync(path.join(rtmpDir, "src", "ui", "multi-rtmp-dock.cpp"), "utf8");
  const guideCpp = fs.readFileSync(path.join(rtmpDir, "src", "ui", "info-guide-dialog.cpp"), "utf8");
  const ovDockCpp = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "ui", "overlays-dock.cpp"), "utf8");
  assert.ok(dockCpp.includes("BrandStrip") && dockCpp.includes("loadJveraBrandPixmap") && dockCpp.includes("onQuickKeyChannel"), "MultiRtmpDock debe tener BrandStrip oficial JV y Clave rapida");
  assert.ok(guideCpp.includes("BrandHeroCard") && guideCpp.includes("loadJveraBrandPixmap") && guideCpp.includes("judaservices.com"), "InfoGuideDialog debe incluir marca oficial JV y servicios de Juan Vera / Juda Services");
  assert.ok(ovDockCpp.includes("BrandStrip"), "OverlaysDock debe compartir la cinta BrandStrip oficial con Multi-RTMP");
});

test("Regresion Red Team P0/P1: CSP sandbox SVG, 0 onclick XSS, DPAPI, lifecycle OBS, debounce y Registro parcial", () => {
  // 1. CSP sandbox obligatorio en ambos servidores C++ para evitar Stored XSS en SVG/archivos de usuario
  const ovSrv = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "overlay-server.cpp"), "utf8");
  const lySrv = fs.readFileSync(path.join(ROOT, "modules", "lyrics", "src", "lyrics-server.cpp"), "utf8");
  assert.ok(ovSrv.includes("Content-Security-Policy") && ovSrv.includes("sandbox"), "overlay-server.cpp debe enviar CSP sandbox en /assets/ y SVG");
  assert.ok(lySrv.includes("Content-Security-Policy") && lySrv.includes("sandbox"), "lyrics-server.cpp debe enviar CSP sandbox en /media/ y SVG");
  assert.ok(lySrv.includes("QSaveFile outFile"), "lyrics-server.cpp debe usar QSaveFile atomico en media upload");

  // 2. Lifecycle OBS seguro: liberar fuentes del proyector en OBS_FRONTEND_EVENT_EXIT
  const lyMain = fs.readFileSync(path.join(ROOT, "modules", "lyrics", "src", "plugin-main.cpp"), "utf8");
  assert.ok(lyMain.includes("releaseProjectorSources"), "modules/lyrics/src/plugin-main.cpp debe liberar fuentes del proyector en OBS_FRONTEND_EVENT_EXIT");

  // 3. Cifrado DPAPI de claves RTMP locales
  assert.ok(fs.existsSync(path.join(ROOT, "core", "include", "jvera", "core", "secret-store.hpp")), "Falta core/secret-store.hpp (DPAPI)");
  const rtmpCfg = fs.readFileSync(path.join(ROOT, "modules", "multi-rtmp", "src", "stream-config.cpp"), "utf8");
  assert.ok(rtmpCfg.includes("protectSecretForLocalDisk") && rtmpCfg.includes("unprotectSecretFromDisk"), "stream-config.cpp debe cifrar/descifrar claves RTMP locales con DPAPI");

  // 4. 0 onclick inseguros con '${esc(...)}' en Studio, Lyrics Studio y Deck
  for (const fp of [
    path.join(LYRICS_WEB, "lyrics-studio.js"),
    path.join(WEB, "deck.html"),
    path.join(WEB, "studio-app.js")
  ]) {
    const txt = fs.readFileSync(fp, "utf8");
    assert.ok(txt.includes("function escJsAttr"), `${path.basename(fp)} debe definir escJsAttr()`);
    assert.equal(/onclick="[^"]*\$\{esc\(/.test(txt), false, `${path.basename(fp)} aun contiene onclick con esc() sin escJsAttr()`);
  }

  // 5. Debounce + anti-race + banner desconexion en lyrics-studio.js
  const lyJs = fs.readFileSync(path.join(LYRICS_WEB, "lyrics-studio.js"), "utf8");
  assert.ok(lyJs.includes("saveDebounceTimer") && lyJs.includes("inFlightSaves") && lyJs.includes("connLostBar"), "lyrics-studio.js debe tener debounce, anti-race y banner de desconexion");

  // 6. Deck limpio (sin lyStep muerto y manejando HTTP 429)
  const deckTxt = fs.readFileSync(path.join(WEB, "deck.html"), "utf8");
  assert.equal(deckTxt.includes("window.lyStep"), false, "deck.html no debe contener codigo muerto lyStep");
  assert.ok(deckTxt.includes("429"), "deck.html debe manejar HTTP 429 Rate Limit");

  // 7. 0 versiones viejas 0.2.2 en studio-app.js + Vertical 9:16 seguro en stage.html
  const stApp = fs.readFileSync(path.join(WEB, "studio-app.js"), "utf8");
  assert.equal(stApp.includes("0.2.2"), false, "studio-app.js no debe contener referencias hardcodeadas a 0.2.2");
  const stHtml = fs.readFileSync(path.join(WEB, "stage.html"), "utf8");
  assert.ok(stHtml.includes("is-vertical-stage") && stHtml.includes("supportsZoom"), "stage.html debe adaptar Vertical 9:16 y comprobar soporte zoom");

  // 8. Desinstalador parcial actualiza Registro + CI incluye MANUAL-USUARIO.md + UAC portable
  const issTxt = fs.readFileSync(path.join(ROOT, "installer", "IglesiaObsSuite.iss"), "utf8");
  assert.ok(issTxt.includes("Inno Setup: Selected Components"), "Desinstalador parcial debe sincronizar Selected Components en el Registro");
  assert.equal(issTxt.includes("multi-rtmp-ui-preview.html"), false, "Instalador no debe empaquetar preview obsoleto");
  const portUninst = fs.readFileSync(path.join(ROOT, "installer", "Desinstalar-Portable.ps1"), "utf8");
  assert.ok(portUninst.includes("RunAs") && portUninst.includes("Administrator"), "Desinstalar-Portable.ps1 debe auto-elevar UAC");
  const ciTxt = fs.readFileSync(path.join(ROOT, ".github", "workflows", "build-release.yml"), "utf8");
  assert.ok(ciTxt.includes("IglesiaObsSuite.iss") && !ciTxt.includes("Compress-Archive"), "CI debe generar el instalador conjunto sin ZIP portable");
  assert.ok(issTxt.includes("MANUAL-USUARIO.md"), "El instalador de MultiSuite debe incluir el manual");

  // 9. Auditoria forense 2: SignalToken thread-safe, Range 1MB, shutdown GPU true, POST-only step, purga PinRateLimiter, messages-ui r.ok
  const rtmpTgt = fs.readFileSync(path.join(ROOT, "modules", "multi-rtmp", "src", "stream-target.cpp"), "utf8");
  assert.ok(rtmpTgt.includes("callbackToken_") && rtmpTgt.includes("std::lock_guard"), "stream-target.cpp debe proteger callbacks libobs con SignalToken thread-safe");
  assert.ok(lySrv.includes("kMaxRangeChunkBytes") && lySrv.includes("kSafeMediaNameRx") && lySrv.includes('"shutdown", true'), "lyrics-server.cpp debe limitar Range a 1MB, validar nombres media y usar shutdown=true en proyectores");
  assert.equal(lySrv.includes('req.method == QStringLiteral("GET") || req.method == QStringLiteral("POST")'), false, "lyrics-server.cpp no debe permitir mutaciones /step/ por GET");
  const httpSec = fs.readFileSync(path.join(ROOT, "core", "include", "jvera", "core", "http-security.hpp"), "utf8");
  assert.ok(httpSec.includes("pruneExpired"), "PinRateLimiter debe purgar IPs expiradas");
  const msgUi = fs.readFileSync(path.join(WEB, "messages-ui.js"), "utf8");
  assert.ok(msgUi.includes("!rSave.ok") && msgUi.includes("!rProj.ok"), "messages-ui.js debe validar respuestas HTTP antes de mostrar exito");

  // 10. Auditoria forense 3: PIN en /assets/ y /bibles/, POST-only en Overlays, limite descarga Biblia, CMakePresets 3 modulos, sin preview/ obsoleto
  assert.equal(ovSrv.includes('req.method == QStringLiteral("GET") || req.method == QStringLiteral("POST")'), false, "overlay-server.cpp no debe aceptar mutaciones por GET");
  assert.ok(ovSrv.includes("Too Many Requests") && ovSrv.includes("downloadProgress"), "overlay-server.cpp debe retornar 429 Too Many Requests y limitar descarga remota de Biblias");
  const presets = JSON.parse(fs.readFileSync(path.join(ROOT, "CMakePresets.json"), "utf8"));
  for (const cp of presets.configurePresets) {
    assert.equal(cp.cacheVariables.BUILD_MODULE_LYRICS, "ON", `CMakePresets (${cp.name}) debe incluir BUILD_MODULE_LYRICS=ON`);
  }
  assert.equal(fs.existsSync(path.join(ROOT, "preview")), false, "Carpeta obsoleta preview/ debe estar eliminada");

  // 11. Auditoria forense 4: backup DPAPI portable, slot dedicado mensajes (no pisa Pastor), obs_source_is_scene, video 60MB
  const bkpHpp = fs.readFileSync(path.join(ROOT, "core", "include", "jvera", "core", "suite-backup.hpp"), "utf8");
  assert.ok(bkpHpp.includes("unprotectSecretFromDisk") && bkpHpp.includes("protectSecretForLocalDisk"), "suite-backup.hpp debe descifrar DPAPI al exportar y re-cifrar al importar");
  assert.ok(ovSrv.includes("obs_source_is_scene") && ovSrv.includes("jv-live-message-slot") && ovSrv.includes("alreadyCountingZero"), "overlay-server.cpp debe validar obs_source_is_scene, usar slot dedicado para mensajes y no reiniciar timer de countdown en 00:00");
  assert.ok(lySrv.includes("60 * 1024 * 1024"), "lyrics-server.cpp debe permitir videos loop hasta 60 MB");

  // 12. Auditoria Ultra-Critica Final (P0/P1): XSS variant/motif, CSS ururl bypass, DNS Rebinding, AES-GCM backup, Roaming APPDATA, tests C++
  const xssTpl = [{
    id: "usr-xss", service: "lower_third", name: "Evil", builtIn: false,
    variant: 'lt-bar-left"><img src=x onerror=alert(1)>',
    motif: 'accent-bar" onmouseover="alert(2)',
    style: { primary: "#16A34A", accent: "#F59E0B", bg: "#0F172A", bgOpacity: 94, text: "#FFFFFF", surface: "satin-grad", fontFamily: "Inter", titleSize: 38, subtitleSize: 22 }
  }];
  const xssItem = CAT.createNewOverlayItem("lower_third", "usr-xss");
  const xssHtml = RND.renderInnerCardHtml(xssItem, { logoUrl: "" }, 0, xssTpl);
  assert.equal(xssHtml.includes("<img src=x") || xssHtml.includes("onerror=") || xssHtml.includes("onmouseover="), false, "XSS en userTemplates.variant/motif sobrevivio!");

  const bypassCss = RND.sanitizeCustomCss("background: ururl()l(https://evil.com); color: \\75rl(https://evil.com); border-style: double;");
  assert.equal(/url\s*\(|evil\.com|\\/i.test(bypassCss), false, `Bypass CSS sobrevivio: ${bypassCss}`);
  assert.ok(bypassCss.includes("border-style: double"), "CSS legitimo debe conservarse");

  const biblePath2 = path.join(WEB, "bible-rvr1909.json");
  const bible2 = JSON.parse(fs.readFileSync(biblePath2, "utf8"));
  assert.equal(BIB.parseReference(bible2, "Juan 3:160"), null, "Versiculo fuera de rango no debe hacer clamp silencioso a otro versiculo");

  assert.ok(bkpHpp.includes("AES-256-GCM") && bkpHpp.includes("APPDATA") && bkpHpp.includes("sanitizeServerConfigForTransfer"), "suite-backup.hpp debe usar APPDATA (Roaming), cifrado AES-256-GCM y sanear PIN/allowLan");
  assert.ok(ovSrv.includes("isAllowedHostHeader") && lySrv.includes("isAllowedHostHeader"), "Ambos servidores HTTP deben validar cabecera Host contra DNS Rebinding");
  assert.ok(ovSrv.includes("sessionStore_") && lySrv.includes("sessionStore_"), "Ambos servidores deben emitir cookies de sesion HttpOnly revocables al regenerar PIN");
  assert.ok(fs.existsSync(path.join(ROOT, "tests", "core-security-tests.cpp")), "Debe existir la suite nativa C++ tests/core-security-tests.cpp");
});

test("Marca limpia: 0 menciones a competidores en interfaz web, Multi-RTMP, instalador y README", () => {
  const filesToCheck = [
    path.join(WEB, "studio.html"),
    path.join(WEB, "studio-app.js"),
    path.join(WEB, "styles-studio.css"),
    path.join(WEB, "bible-engine.js"),
    path.join(ROOT, "modules", "multi-rtmp", "src", "ui", "multi-rtmp-dock.cpp"),
    path.join(ROOT, "modules", "multi-rtmp", "src", "ui", "info-guide-dialog.cpp"),
    path.join(ROOT, "installer", "IglesiaObsSuite.iss"),
    path.join(ROOT, "README.md")
  ];
  for (const fp of filesToCheck) {
    const content = fs.readFileSync(fp, "utf8");
    assert.equal(/holyrics|uno overlay/i.test(content), false, `Se encontro mencion a competidor en ${path.basename(fp)}`);
  }
});

test("Flujo UX OBS v1.0.0: deteccion por escena/ojito, orden superior, pulso 3s, 1-clic Web y multi-IP", () => {
  const helperHpp = fs.readFileSync(path.join(ROOT, "core", "include", "jvera", "core", "obs-scene-helper.hpp"), "utf8");
  assert.ok(helperHpp.includes("OBS_ORDER_MOVE_TOP") && helperHpp.includes("obs_sceneitem_set_visible") && helperHpp.includes("obs_sceneitem_set_locked"),
    "obs-scene-helper.hpp debe forzar visibilidad ON, orden superior y bloqueo");
  assert.ok(helperHpp.includes("HiddenInCurrentScene") && helperHpp.includes("InOtherSceneOnly") && helperHpp.includes("browser_source"),
    "obs-scene-helper.hpp debe distinguir capa oculta, en otra escena y validar tipo browser_source");

  const ovSrv = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "overlay-server.cpp"), "utf8");
  const lySrv = fs.readFileSync(path.join(ROOT, "modules", "lyrics", "src", "lyrics-server.cpp"), "utf8");
  assert.ok(ovSrv.includes("/api/obs/attach") && ovSrv.includes("/api/obs/test-pulse") && ovSrv.includes("event: test_pulse"),
    "OverlayServer debe exponer /api/obs/attach, /api/obs/test-pulse y SSE test_pulse");
  assert.ok(lySrv.includes("/api/obs/attach") && lySrv.includes("/api/obs/test-pulse") && lySrv.includes("event: test_pulse"),
    "LyricsServer debe exponer /api/obs/attach, /api/obs/test-pulse y SSE test_pulse");

  const ovMain = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "plugin-main.cpp"), "utf8");
  const lyMain = fs.readFileSync(path.join(ROOT, "modules", "lyrics", "src", "plugin-main.cpp"), "utf8");
  assert.ok(ovMain.includes("OBS_FRONTEND_EVENT_FINISHED_LOADING") && lyMain.includes("OBS_FRONTEND_EVENT_FINISHED_LOADING") && lyMain.includes("OBS_FRONTEND_EVENT_SCENE_CHANGED"),
    "Ambos plugins deben refrescar estado al terminar de cargar OBS y al cambiar de escena");

  const ovDock = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "ui", "overlays-dock.cpp"), "utf8");
  const lyDock = fs.readFileSync(path.join(ROOT, "modules", "lyrics", "src", "ui", "lyrics-dock.cpp"), "utf8");
  for (const [name, src] of [["overlays-dock.cpp", ovDock], ["lyrics-dock.cpp", lyDock]]) {
    assert.ok(src.includes("copyResetTimer") && src.includes("step1CompactBar_") && src.includes("localIpv4Addresses") && src.includes("Firewall"),
      `${name} debe tener timer seguro de portapapeles, auto-colapso Paso 1, multi-IP y aviso Firewall`);
  }

  for (const rel of [
    ["modules", "overlays", "data", "web", "stage.html"],
    ["modules", "lyrics", "data", "web", "lyrics-stream.html"],
    ["modules", "lyrics", "data", "web", "lyrics-stage.html"]
  ]) {
    const html = fs.readFileSync(path.join(ROOT, ...rel), "utf8");
    assert.ok(html.includes("test_pulse") && html.includes("jvTestPulse"), `${rel.at(-1)} debe soportar pulso visual test_pulse`);
    assert.equal(/backdrop-filter\s*:/i.test(html), false, `${rel.at(-1)} no debe usar backdrop-filter`);
  }

  const studioJs = fs.readFileSync(path.join(WEB, "studio-app.js"), "utf8");
  assert.ok(studioJs.includes("/api/obs/attach") && studioJs.includes("/api/obs/test-pulse"),
    "Overlays studio-app.js debe integrar boton 1-clic de conexion OBS y pulso de prueba");
});

// ============================================================================
// PRUEBAS FUNCIONALES DE COMPORTAMIENTO REAL (CONCURRENCIA, RANGOS LARGOS,
// DOS OVERLAYS SCRIPTURE, RECUPERACION ANTE FALLO DE CARGA Y BINARIOS)
// ============================================================================
test("Rangos largos sin truncamiento: Juan 3:1-10, Salmo 119 completo (176 v.), seleccion discontinua > 8 v. y paginacion sin perdida", () => {
  const rv1909 = JSON.parse(fs.readFileSync(path.join(WEB, "bible-rvr1909.json"), "utf8"));

  // 1. Juan 3:1-10 (sin truncamiento silencioso a 1-8)
  const jn1_10 = BIB.parseReference(rv1909, "Juan 3:1-10");
  assert.ok(jn1_10);
  assert.equal(jn1_10.reference, "Juan 3:1-10");
  assert.deepEqual(Array.from(jn1_10.verseNums), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const jn1_10Res = BIB.resolvePassageInBible(rv1909, "Juan 3:1-10");
  assert.equal(jn1_10Res.complete, true);
  assert.equal(jn1_10Res.hit.verseNums.length, 10);

  // Limite real del capitulo: Juan 3 tiene 36 versiculos -> 1-37 debe ser rechazado (no clampeado)
  assert.equal(BIB.parseReference(rv1909, "Juan 3:1-36").verseNums.length, 36);
  assert.equal(BIB.parseReference(rv1909, "Juan 3:1-37"), null);

  // Paginacion automatica de Juan 3:1-10 sin perder contenido
  const jnPages = RND.splitVersePages(jn1_10.text, 185);
  assert.ok(jnPages.length >= 4, `Juan 3:1-10 debe paginarse en varias paginas legibles, obtuvo ${jnPages.length}`);
  const jnJoined = jnPages.join(" ").replace(/\s+/g, " ").trim();
  assert.equal(jnJoined, jn1_10.text.replace(/\s+/g, " ").trim(), "La paginacion de Juan 3:1-10 perdio contenido");

  // 2. Salmo 119 completo (176 versiculos)
  const ps119 = BIB.parseReference(rv1909, "Salmos 119:1-176");
  assert.ok(ps119);
  assert.equal(ps119.reference, "Salmos 119:1-176");
  assert.equal(ps119.verseNums.length, 176);
  assert.equal(ps119.verseStart, 1);
  assert.equal(ps119.verseEnd, 176);
  assert.equal(BIB.parseReference(rv1909, "Salmos 119:1-177"), null);

  const ps119FullHit = BIB.buildChapterHit(rv1909, 18, 119);
  assert.equal(ps119FullHit.reference, "Salmos 119:1-176");
  assert.equal(ps119FullHit.text, ps119.text);

  // Paginacion completa de Salmo 119 sin perdida de ningun versiculo
  const ps119Pages = RND.splitVersePages(ps119.text, 185);
  assert.ok(ps119Pages.length >= 70, `Salmo 119 completo debe paginarse en >=70 paginas, obtuvo ${ps119Pages.length}`);
  assert.equal(ps119Pages.join(" ").replace(/\s+/g, " ").trim(), ps119.text.replace(/\s+/g, " ").trim(),
    "La paginacion de Salmo 119 completo perdio contenido");
  const lastPageDisp = RND.resolveVerseDisplay({ verse: ps119.text, paginateLong: true, pageIndex: ps119Pages.length - 1, maxCharsPerPage: 185 });
  assert.equal(lastPageDisp.totalPages, ps119Pages.length);
  assert.ok(lastPageDisp.text.includes("176 ") || ps119Pages[ps119Pages.length - 2].includes("176 "), "El ultimo versiculo 176 debe estar presente al final de la paginacion");

  // 3. Seleccion discontinua superior a 8 versiculos (12 versiculos alternos)
  const discQuery = "Juan 3:1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23";
  const discExpected = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23];
  const discHit = BIB.parseReference(rv1909, discQuery);
  assert.ok(discHit);
  assert.equal(discHit.reference, discQuery);
  assert.deepEqual(Array.from(discHit.verseNums), discExpected);
  const discRes = BIB.resolvePassageInBible(rv1909, discQuery);
  assert.equal(discRes.complete, true);
  assert.deepEqual(Array.from(discRes.hit.verseNums), discExpected);
  assert.equal(discHit.text.includes("2 "), false, "No debe incluir versiculos no seleccionados en seleccion discontinua > 8");

  // 4. Rechazo limpio de archivo binario/cifrado propietario (.bib u otros) + soporte extension .xmm con titulo acentuado
  const fakeEncrypted = new Uint8Array(256);
  for (let i = 0; i < fakeEncrypted.length; i++) fakeEncrypted[i] = (i * 37 + 11) & 0xFF;
  assert.throws(() => BIB.inspectBibleImport(fakeEncrypted, "es_rv1960.bib"), /binario|cifrado/i);
  const xmmSample = `\uFEFF<?xml version="1.0"?><bible><b n="Juan"><c n="3"><v n="16">\n Porque tanto amó Dios al mundo. </v></c></b></bible>`;
  const xmmRes = BIB.inspectBibleImport(xmmSample, "Nueva Traducción Viviente.xmm");
  assert.equal(xmmRes.format, "opensong");
  assert.equal(xmmRes.bible.title, "Nueva Traducción Viviente");
  assert.equal(xmmRes.bible.version, "NTV");
  const rv60Res = BIB.inspectBibleImport(xmmSample, "Reina-Valera 1960.xmm");
  assert.equal(rv60Res.bible.title, "Reina-Valera 1960");
  assert.equal(rv60Res.bible.version, "RV1960");
  assert.ok(fs.readFileSync(path.join(WEB, "studio.html"), "utf8").includes(".xmm"), "studio.html debe aceptar archivos .xmm en el selector");
});

await testAsync("Comportamiento real: concurrencia A -> B -> C desordenada, dos overlays scripture y recuperacion ante fallo de carga", async () => {
  const makeBible = (ver, jn16, jn18, ps1) => BIB.parseImportedBible(
    `<XMLBIBLE biblename="Biblia ${ver}" acronym="${ver}">
      <BIBLEBOOK bnumber="19" bname="Salmos"><CHAPTER cnumber="23"><VERS vnumber="1">${ps1}</VERS></CHAPTER></BIBLEBOOK>
      <BIBLEBOOK bnumber="43" bname="Juan"><CHAPTER cnumber="3">
        <VERS vnumber="16">${jn16}</VERS>
        <VERS vnumber="17">Versiculo 17 intermedio (${ver}).</VERS>
        <VERS vnumber="18">${jn18}</VERS>
      </CHAPTER></BIBLEBOOK>
    </XMLBIBLE>`,
    `${ver}.xml`
  );

  const bibles = {
    INIT: makeBible("VER_INIT", "Texto INIT 3:16", "Texto INIT 3:18", "Salmo INIT 23:1"),
    A: makeBible("VER_A", "Texto A 3:16", "Texto A 3:18", "Salmo A 23:1"),
    B: makeBible("VER_B", "Texto B 3:16", "Texto B 3:18", "Salmo B 23:1"),
    C: makeBible("VER_C", "Texto C 3:16", "Texto C 3:18", "Salmo C 23:1")
  };
  const metas = {
    INIT: { id: "INIT", version: "VER_INIT", title: "Biblia Inicial", url: "/bibles/init.json" },
    A: { id: "A", version: "VER_A", title: "Biblia A", url: "/bibles/a.json" },
    B: { id: "B", version: "VER_B", title: "Biblia B", url: "/bibles/b.json" },
    C: { id: "C", version: "VER_C", title: "Biblia C", url: "/bibles/c.json" },
    FAIL: { id: "FAIL", version: "VER_FAIL", title: "Biblia Rota", url: "/bibles/fail.json" }
  };

  // Dos overlays biblicos simultaneos: scPrep preparado (visible=false) y scLive EN AIRE (visible=true)
  const scPrep = CAT.createNewOverlayItem("scripture", "sc-01");
  scPrep.id = "sc-prep";
  scPrep.visible = false;
  scPrep.content.reference = "Salmos 23:1";
  scPrep.content.version = "VER_INIT";
  scPrep.content.verse = "Salmo INIT 23:1";

  const scLive = CAT.createNewOverlayItem("scripture", "sc-02");
  scLive.id = "sc-live";
  scLive.visible = true;
  scLive.content.reference = "Juan 3:16, 18";
  scLive.content.version = "VER_INIT";
  scLive.content.verse = "16 Texto INIT 3:16 18 Texto INIT 3:18";
  scLive.content.passageMeta = { reference: "Juan 3:16, 18", bookName: "Juan", bookNum: 43, chapter: 3, verseNums: [16, 18] };

  const items = [scPrep, scLive];
  const notifications = [];
  const stateUpdates = [];
  const abortedSignals = [];
  const delays = { A: 55, B: 30, C: 10, FAIL: 15 };

  const sess = BIB.createBibleSessionController({
    initialBibleId: "INIT",
    initialBibleData: Object.assign(bibles.INIT, { __loadedId: "INIT" }),
    getBibleMeta: (id) => metas[id] || null,
    loadBible: (meta, signal) => new Promise((resolve, reject) => {
      if (signal) signal.addEventListener("abort", () => abortedSignals.push(meta.id));
      setTimeout(() => {
        if (meta.id === "FAIL") return reject(new Error("HTTP 500 disco ilegible"));
        resolve(bibles[meta.id]);
      }, delays[meta.id] ?? 10);
    }),
    getLiveScriptureItem: () => items.find(it => it.service === "scripture" && it.visible) || null,
    isInstantAirEnabled: () => true,
    onStateUpdated: (ev) => stateUpdates.push(ev),
    onApplyLiveHit: (liveItem, hit) => {
      liveItem.content.reference = hit.reference;
      liveItem.content.version = hit.version;
      liveItem.content.verse = hit.text;
      liveItem.content.passageMeta = {
        reference: hit.reference, bookName: hit.bookName, bookNum: hit.bookNum,
        chapter: hit.chapter, verseNums: hit.verseNums.slice()
      };
    },
    onNotify: (msg, kind) => notifications.push({ msg, kind })
  });

  // 1. Cambios rapidos A -> B -> C con respuestas desordenadas (C llega primero a 10ms, B a 30ms, A a 55ms)
  const ctxBrowser = { prevBook: { n: "Salmos", num: 19 }, prevChapter: 23, prevVerses: [1] };
  const pA = sess.switchBible("A", ctxBrowser);
  const pB = sess.switchBible("B", ctxBrowser);
  const pC = sess.switchBible("C", ctxBrowser);
  const [rA, rB, rC] = await Promise.all([pA, pB, pC]);

  assert.equal(rA.stale, true, "Solicitud A obsoleta debe descartarse");
  assert.equal(rB.stale, true, "Solicitud B obsoleta debe descartarse");
  assert.equal(rC.ok, true, "Ultima solicitud C debe ganar");
  assert.equal(rC.stale, false);
  assert.equal(sess.getState().activeBibleId, "C");
  assert.equal(sess.getState().activeBibleData.version, "VER_C");
  assert.ok(abortedSignals.includes("A") && abortedSignals.includes("B"), "Las solicitudes en vuelo A y B deben cancelarse via AbortController al elegir C");

  // 2. Verificar que SOLO scLive (EN AIRE) se actualizo a VER_C (preservando [16,18]) y scPrep quedo intacto!
  assert.equal(scLive.visible, true);
  assert.equal(scLive.content.version, "VER_C");
  assert.equal(scLive.content.reference, "Juan 3:16, 18");
  assert.equal(scLive.content.verse, "16 Texto C 3:16 18 Texto C 3:18");
  assert.equal(scPrep.visible, false, "Overlay preparado no debe encenderse al cambiar traduccion");
  assert.equal(scPrep.content.version, "VER_INIT", "Overlay preparado no debe sobrescribirse al cambiar traduccion");
  assert.equal(scPrep.content.reference, "Salmos 23:1");
  assert.equal(scPrep.content.verse, "Salmo INIT 23:1");

  // 3. Fallo de carga durante una proyeccion EN AIRE: conserva Biblia C y proyeccion actual sin pantalla vacia
  notifications.length = 0;
  const rFail = await sess.switchBible("FAIL", ctxBrowser);
  assert.equal(rFail.ok, false);
  assert.equal(rFail.stale, false);
  assert.equal(rFail.livePreserved, true);
  assert.equal(sess.getState().activeBibleId, "C", "Ante error de carga debe conservarse la Biblia anterior C");
  assert.equal(sess.getState().activeBibleData.version, "VER_C");
  assert.equal(scLive.visible, true, "La proyeccion EN AIRE nunca debe vaciarse ni apagarse por un fallo de carga");
  assert.equal(scLive.content.reference, "Juan 3:16, 18");
  assert.equal(scLive.content.verse, "16 Texto C 3:16 18 Texto C 3:18");
  assert.ok(notifications.some(n => n.kind === "warn" && /conserva/i.test(n.msg)), "Debe mostrar aviso comprensible al operador");

  // 4. Fallo tardio de solicitud obsoleta (FAIL a 40ms) despues de una seleccion posterior exitosa (B a 10ms)
  notifications.length = 0;
  delays.FAIL = 40;
  delays.B = 10;
  const pLateFail = sess.switchBible("FAIL", ctxBrowser);
  const pWinB = sess.switchBible("B", ctxBrowser);
  const [rLateFail, rWinB] = await Promise.all([pLateFail, pWinB]);
  assert.equal(rLateFail.stale, true, "Un fallo obsoleto no debe afectar a la seleccion mas reciente");
  assert.equal(rWinB.ok, true);
  assert.equal(sess.getState().activeBibleId, "B");
  assert.equal(scLive.content.version, "VER_B");
  assert.equal(notifications.length, 0, "Un fallo obsoleto no debe emitir avisos falsos");
});

test("Ofrendas / QR Broadcast personalizable, clic para deseleccionar y boton Guardar humano", () => {
  // 1. QR SVG con quiet zone ISO 4 modulos y colores personalizados
  const baseMat = QR.encodeMatrix("https://tuiglesia.org/ofrendas");
  const svgDefault = QR.generateSvg("https://tuiglesia.org/ofrendas");
  const expectedDim = baseMat.size + 8; // quiet=4 en ambos lados
  assert.ok(svgDefault.includes(`viewBox="0 0 ${expectedDim} ${expectedDim}"`), `QR debe incluir quiet zone ISO de 4 modulos (${expectedDim})`);

  const svgCustom = QR.generateSvg("https://tuiglesia.org/ofrendas", { fg: "#1E3A8A", bg: "#FFFBEB", quiet: 5 });
  assert.ok(svgCustom.includes('fill="#1E3A8A"') && svgCustom.includes('fill="#FFFBEB"'), "QR debe soportar colores personalizados sanitizados");
  assert.ok(svgCustom.includes(`viewBox="0 0 ${baseMat.size + 10} ${baseMat.size + 10}"`), "QR debe respetar quiet zone configurable");

  // 2. Renderizado Giving con qrSize, qrPadding, qrRadius, qrCaption y modos qrLayout
  const gv = CAT.createNewOverlayItem("giving", "gv-01");
  gv.content.qrText = "https://tuiglesia.org/dar";
  gv.content.qrSize = 320;
  gv.content.qrPadding = 16;
  gv.content.qrRadius = 18;
  gv.content.qrCaption = "ESCANEA AQUÍ";
  gv.content.qrLayout = "qr-only";
  const htmlOnly = RND.renderInnerCardHtml(gv, { logoUrl: "" }, 0);
  assert.ok(htmlOnly.includes("--jv-qr-size:320px"), "Falta --jv-qr-size en tarjeta Giving");
  assert.ok(htmlOnly.includes("--jv-qr-pad:16px"), "Falta --jv-qr-pad en tarjeta Giving");
  assert.ok(htmlOnly.includes("--jv-qr-radius:18px"), "Falta --jv-qr-radius en tarjeta Giving");
  assert.ok(htmlOnly.includes("jv-gv-qronly") && htmlOnly.includes("ESCANEA AQUÍ"), "Modo Solo QR Gigante debe renderizar .jv-gv-qronly y CTA");

  gv.content.qrLayout = "hide";
  const htmlHide = RND.renderInnerCardHtml(gv, { logoUrl: "" }, 0);
  assert.equal(htmlHide.includes("jv-gv-qrbox"), false, "Modo Ocultar QR no debe renderizar .jv-gv-qrbox");

  // 3. UI Studio: boton Guardar humano, clic para deseleccionar y controles QR
  const studioHtml = fs.readFileSync(path.join(WEB, "studio.html"), "utf8");
  const studioJs = fs.readFileSync(path.join(WEB, "studio-app.js"), "utf8");
  assert.ok(studioHtml.includes('id="btnSaveState"') && studioHtml.includes('id="btnSaveInspector"') && studioHtml.includes('id="factoryResetModal"') && studioHtml.includes("manualSaveNow()"), "Faltan botones Guardar humanos (topbar + inspector) y modal Fabrica por servicio");
  assert.ok(studioJs.includes("openFactoryResetModal") && studioJs.includes("executeFactoryReset") && studioJs.includes("renderVisualFontCardsHtml"), "Falta logica de Fabrica por servicio y selector visual de fuentes");
  assert.ok(studioJs.includes("deselectCurrentOverlay") && studioJs.includes("rundownDeselectTimer") && studioJs.includes("bibDeselectTimer"), "Falta logica de clic para deseleccionar respetando doble clic");
  assert.ok(studioJs.includes("buildGivingQrPreviewAndDiag") && studioJs.includes("__uQrPreset") && studioJs.includes("__uQrLayout"), "Faltan controles broadcast de QR en el inspector de Ofrendas");
});

test("Servidor Wi-Fi seguro: activar/desactivar, cambio PIN con cierre inmediato de sesion y reinicio diferido", () => {
  const srvCpp = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "overlay-server.cpp"), "utf8");
  const studioHtml = fs.readFileSync(path.join(WEB, "studio.html"), "utf8");
  const studioJs = fs.readFileSync(path.join(WEB, "studio-app.js"), "utf8");

  assert.ok(srvCpp.includes("broadcastAuthRevokedToRemoteSse") && srvCpp.includes("event: auth_revoked"), "Falta evento SSE auth_revoked para expulsar sesiones remotas al instante");
  assert.ok(srvCpp.includes("revokeAllRemoteSessions") && srvCpp.includes("restartServer(deferRestart)"), "Cambiar PIN o revocar sesiones debe cerrar sesiones y reiniciar el servidor");
  assert.ok(srvCpp.includes("/api/lan/pin") && srvCpp.includes("/api/lan/logout-all") && srvCpp.includes("/api/lan/restart") && srvCpp.includes("/api/auth/logout"), "Faltan endpoints de seguridad Wi-Fi en overlay-server.cpp");
  assert.ok(srvCpp.includes("setLanAccess(enabled, /*deferRestart=*/true)"), "POST /api/lan debe usar reinicio diferido para no abortar el socket antes de enviar 200 OK");
  assert.ok(srvCpp.includes("Max-Age=0; HttpOnly; SameSite=Strict"), "El servidor debe purgar cookie de sesion al cerrar sesion o responder 401");

  assert.ok(studioHtml.includes('id="btnToggleLan"') && studioHtml.includes('id="customLanPinInput"') && studioHtml.includes('id="btnLogoutAllLan"') && studioHtml.includes('id="btnRestartLan"'), "Faltan controles de servidor Wi-Fi y seguridad en studio.html");
  assert.ok(studioJs.includes('addEventListener("auth_revoked"') && studioJs.includes("forceRemoteLogout") && studioJs.includes("applyCustomLanPin") && studioJs.includes("logoutAllRemoteSessions") && studioJs.includes("restartLanServer"), "Falta cierre inmediato de sesion y controles Wi-Fi en studio-app.js");

  // Opcion A: guardado explicito real + Escaleta limpia anti-accidentes + Dock OBS sin Deck ni ?pin= en URL
  assert.ok(studioJs.includes("hasUnsavedChanges") && studioJs.includes("beforeunload") && studioJs.includes("__jveraOpenCardMenu"), "Falta guardado en borrador real (Opcion A) o menu contextual anti-accidentes");
  assert.ok(studioHtml.includes('id="btnAddOverlayMenu"') && studioHtml.includes('id="rdCardMenu"') && studioHtml.includes('id="stageOptsPopover"'), "Faltan menus limpios de Escaleta y Opciones en studio.html");
  const ovDock = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "ui", "overlays-dock.cpp"), "utf8");
  assert.equal(ovDock.includes("deckBtn_"), false, "overlays-dock.cpp no debe mantener boton Deck eliminado");
  assert.equal(ovDock.includes("studioLanAuthenticatedUrl"), false, "overlays-dock.cpp no debe exponer ?pin= en texto plano en enlaces Wi-Fi");
});

test("Control Remoto IP Wi-Fi completo en Overlays (plantillas + editor + IP picker + logout) y Multi-RTMP Dock compacto", () => {
  const srvCpp = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "overlay-server.cpp"), "utf8");
  const studioHtml = fs.readFileSync(path.join(WEB, "studio.html"), "utf8");
  const studioJs = fs.readFileSync(path.join(WEB, "studio-app.js"), "utf8");
  const studioCss = fs.readFileSync(path.join(WEB, "styles-studio.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  assert.ok(srvCpp.includes('info[QStringLiteral("lanIps")]'), "overlay-server.cpp debe exponer lanIps para seleccion de red/IP en equipos multi-NIC");
  assert.ok(studioHtml.includes('id="mobileOverlayBar"') && studioHtml.includes('id="mobileToolsModal"') && studioHtml.includes('id="btnMobileMoreMenu"') && studioHtml.includes('data-mob-view="templates"') && studioHtml.includes('data-mob-view="edit"'), "Faltan pestañas moviles/remotas de Plantillas, Editor, menu completo movil y selector rapido de capas");
  assert.ok(studioHtml.includes('id="btnRemoteLogoutTop"') && studioHtml.includes('id="btnFullscreenTop"') && studioHtml.includes('id="wifiIpSelect"'), "Faltan botones remotos Salir/Fullscreen o selector multi-IP en studio.html");
  assert.ok(studioJs.includes("QUICK_PALETTES") && studioJs.includes("renderMobileOverlayBar") && studioJs.includes("onWifiIpChanged") && studioJs.includes("toggleFullscreenMode"), "Faltan paletas rapidas, barra movil de capas, selector IP o fullscreen en studio-app.js");
  assert.ok(studioJs.includes('class="adv-details"') && studioJs.includes("__setAdvOpen") && studioJs.includes("__uPreacherTitle"), "El Inspector debe preservar estado de adv-details, sincronizar titulo del predicador y persistir presets");
  assert.ok(studioJs.includes('window.manualSaveNow({ keepDrafts: isSelectedUsingDraft() })'), "Guardar predicador en directorio debe persistir realmente en el servidor");
  assert.equal(/backdrop-filter/i.test(studioCss), false, "styles-studio.css debe mantener 0% backdrop-filter");

  const rtmpDock = fs.readFileSync(path.join(ROOT, "modules", "multi-rtmp", "src", "ui", "multi-rtmp-dock.cpp"), "utf8");
  const rtmpCard = fs.readFileSync(path.join(ROOT, "modules", "multi-rtmp", "src", "ui", "stream-card-widget.cpp"), "utf8");
  const ovDock = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "ui", "overlays-dock.cpp"), "utf8");
  assert.ok(rtmpDock.includes("setMinimumWidth(256)") && rtmpDock.includes("renderQrPixmap"), "MultiRtmpDock debe permitir 256px y mostrar QR nativo sin abrir navegador");
  assert.ok(ovDock.includes("setMinimumWidth(256)") && ovDock.includes("judaservices.com") && ovDock.includes("renderQrPixmap") && ovDock.includes("URL Navegador"), "OverlaysDock debe ser compacto (256px), mostrar QR nativo, ofrecer Escena/Navegador y conservar enlace a JudaServices");
  assert.ok(studioHtml.includes("openStageInBrowser()") && studioJs.includes("window.openStageInBrowser") && studioJs.includes("location.origin}/stage"), "Overlays Studio debe abrir la capa en el origen remoto cuando se accede por Wi-Fi");
  assert.equal(/toggle(?:Mobile|Vertical)?Guide[\s\S]{0,420}\blive\b/.test(studioJs), false, "toggleGuides/Mobile/Vertical no deben referenciar variable inexistente live");
  assert.ok(studioJs.includes("scheduleGalleryRefresh") && studioJs.includes("templateOverrides") && studioJs.includes("recordTemplateOverrideFromItem"), "Las miniaturas de plantillas deben responder en vivo al contenido y conservar personalizaciones restaurables con Fabrica");
  assert.ok(rtmpCard.includes("metricsRowWidget_->setVisible(live)"), "StreamCardWidget debe ocultar la fila de metricas en reposo para ahorrar altura en OBS");
});

test("Cuenta Regresiva (15 compactas + 15 Pantalla Completa 1920x1080 con logo/fondo) y Editor Recorte/Zoom QR Ofrendas", () => {
  const cds = CAT.TEMPLATES_BY_SERVICE.countdown;
  assert.equal(cds.length, 30, "countdown debe tener exactamente 30 plantillas");
  const compact = cds.filter(t => !String(t.variant || "").startsWith("cd-fs-"));
  const fullscreen = cds.filter(t => String(t.variant || "").startsWith("cd-fs-"));
  assert.equal(compact.length, 15, `Esperadas 15 cuentas regresivas compactas, encontradas ${compact.length}`);
  assert.equal(fullscreen.length, 15, `Esperadas 15 cuentas regresivas pantalla completa, encontradas ${fullscreen.length}`);
  const fsVariants = new Set(fullscreen.map(t => t.variant));
  assert.ok(fsVariants.size >= 7, `Esperadas al menos 7 geometrias distintas en pantalla completa, encontradas ${fsVariants.size}`);

  // Verificar renderizado de las 15 pantalla completa con logo de iglesia y fondo opcional + live hooks
  const testBrand = { churchName: "Iglesia Vida Nueva", logoUrl: "data:image/png;base64,iVBORw0KGgo=" };
  for (const t of fullscreen) {
    assert.equal(t.tag, "Pantalla Completa", `${t.id} debe llevar etiqueta Pantalla Completa`);
    const item = CAT.createNewOverlayItem("countdown", t.id);
    assert.equal(RND.isFullscreenCountdownItem(item), true, `${t.id} debe detectarse como pantalla completa`);
    item.content.bgImageUrl = "data:image/png;base64,iVBORw0KGgo=";
    item.content.logoSize = 140;
    const html = RND.renderInnerCardHtml(item, testBrand, 0);
    assert.ok(html.includes("jv-cd-fs"), `${t.id} debe renderizar clase jv-cd-fs`);
    assert.ok(html.includes("jv-cd-logo") && html.includes("Iglesia Vida Nueva"), `${t.id} debe renderizar logo y nombre de la iglesia`);
    assert.ok(html.includes("jv-cd-fs-bgimg") && html.includes("--jv-cd-logo-size:140px"), `${t.id} debe soportar imagen de fondo y tamaño de logo`);
    assert.ok(html.includes('data-jv-live="cd-time"') || html.includes('data-jv-live="cd-min"'), `${t.id} debe exponer hooks live de cuenta regresiva`);
  }

  // Verificar ocultamiento del logo cuando showLogo=false
  const fsHiddenLogo = CAT.createNewOverlayItem("countdown", "cd-16");
  fsHiddenLogo.content.showLogo = false;
  assert.equal(RND.renderInnerCardHtml(fsHiddenLogo, testBrand, 0).includes('class="jv-cd-logo"'), false, "showLogo=false debe ocultar el logo");

  // Verificar applySlotTransform fullscreen vs compacto
  const fakeSlot = {
    style: {},
    classes: new Set(),
    classList: { toggle(cls, on) { if (on) fakeSlot.classes.add(cls); else fakeSlot.classes.delete(cls); } }
  };
  RND.applySlotTransform(fakeSlot, CAT.createNewOverlayItem("countdown", "cd-16"));
  assert.equal(fakeSlot.classes.has("jv-slot-fullscreen"), true, "applySlotTransform debe activar jv-slot-fullscreen para cd-16");
  assert.equal(fakeSlot.style.width, "1920px");
  assert.equal(fakeSlot.style.height, "1080px");
  RND.applySlotTransform(fakeSlot, CAT.createNewOverlayItem("countdown", "cd-01"));
  assert.equal(fakeSlot.classes.has("jv-slot-fullscreen"), false, "applySlotTransform debe desactivar jv-slot-fullscreen para cd-01");

  // Verificar encuadre/zoom/rotacion en QR de Ofrendas + modal interactivo offline
  const gv = CAT.createNewOverlayItem("giving", "gv-01");
  gv.content.qrImageUrl = "data:image/png;base64,iVBORw0KGgo=";
  gv.content.qrImgZoom = 180;
  gv.content.qrImgOffsetX = 12;
  gv.content.qrImgOffsetY = -8;
  gv.content.qrImgRotate = 90;
  const gvHtml = RND.renderInnerCardHtml(gv, testBrand, 0);
  assert.ok(gvHtml.includes("jv-gv-qrimg-clip") && gvHtml.includes("translate(12.0%,-8.0%) scale(1.800) rotate(90deg)"), "Ofrendas QR debe aplicar encuadre zoom/pan/rotacion dentro de jv-gv-qrimg-clip");

  const studioHtml = fs.readFileSync(path.join(WEB, "studio.html"), "utf8");
  const studioJs = fs.readFileSync(path.join(WEB, "studio-app.js"), "utf8");
  assert.ok(studioHtml.includes('id="qrCropModal"') && studioHtml.includes('id="qrCropCanvas"') && studioHtml.includes("applyQrCrop()"), "Falta modal offline #qrCropModal en studio.html");
  assert.ok(studioJs.includes("window.openQrCropModal") && studioJs.includes("window.applyQrCrop") && studioJs.includes("renderQrCropToContext"), "Falta motor offline de recorte/zoom QR en studio-app.js");
});

test("v1.1.0: Letras Pro (Dock 256px + QR + Wi-Fi seguro + Biblia compartida + movil), Backup Suite UI, Marca compartida y Multi-RTMP resiliencia", () => {
  // 1. Nucleo compartido: shared-brand.hpp, suite-backup-ui.hpp y respaldo unificado
  assert.ok(fs.existsSync(path.join(ROOT, "core", "include", "jvera", "core", "shared-brand.hpp")), "Falta core/shared-brand.hpp");
  assert.ok(fs.existsSync(path.join(ROOT, "core", "include", "jvera", "core", "suite-backup-ui.hpp")), "Falta core/suite-backup-ui.hpp");
  const backupHpp = fs.readFileSync(path.join(ROOT, "core", "include", "jvera", "core", "suite-backup.hpp"), "utf8");
  assert.ok(backupHpp.includes("jvera-shared/shared-brand.json"), "suite-backup.hpp debe incluir shared-brand.json en exportacion/restauracion");

  const ovSrv = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "overlay-server.cpp"), "utf8");
  const ovDock = fs.readFileSync(path.join(ROOT, "modules", "overlays", "src", "ui", "overlays-dock.cpp"), "utf8");
  assert.ok(ovSrv.includes("saveSharedBrand") && ovSrv.includes("loadSharedBrand"), "overlay-server.cpp debe sincronizar marca compartida");
  assert.ok(ovDock.includes("showSuiteBackupDialog"), "OverlaysDock debe ofrecer boton de Respaldo Total Suite");

  // 2. Letras & Proyeccion Pro
  const lySrv = fs.readFileSync(path.join(ROOT, "modules", "lyrics", "src", "lyrics-server.cpp"), "utf8");
  const lyDock = fs.readFileSync(path.join(ROOT, "modules", "lyrics", "src", "ui", "lyrics-dock.cpp"), "utf8");
  const lyHtml = fs.readFileSync(path.join(LYRICS_WEB, "lyrics-studio.html"), "utf8");
  const lyJs = fs.readFileSync(path.join(LYRICS_WEB, "lyrics-studio.js"), "utf8");
  const lyCss = fs.readFileSync(path.join(LYRICS_WEB, "lyrics-studio.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  assert.ok(lySrv.includes("broadcastAuthRevokedToRemoteSse") && lySrv.includes("/api/lan/pin") && lySrv.includes("/api/lan/logout-all") && lySrv.includes("/api/auth/logout"), "lyrics-server.cpp debe tener paridad de seguridad Wi-Fi");
  assert.ok(lySrv.includes("/api/bibles") && lySrv.includes("/api/brand") && lySrv.includes("/shared-brand-logo"), "lyrics-server.cpp debe exponer Biblias y Marca compartidas");
  assert.ok(lyDock.includes("setMinimumWidth(256)") && lyDock.includes("renderQrPixmap") && lyDock.includes("showSuiteBackupDialog"), "LyricsDock debe ser compacto (256px), mostrar QR nativo y Respaldo Suite");
  assert.equal(lyDock.includes("studioLanAuthenticatedUrl"), false, "LyricsDock no debe exponer ?pin= en enlaces Wi-Fi");
  assert.ok(lyHtml.includes('id="lTabBib"') && lyHtml.includes('id="leftBiblePane"') && lyHtml.includes('id="lyMobileTabBar"') && lyHtml.includes('id="lyWifiToggleBtn"'), "lyrics-studio.html debe incluir pestaña Biblia, barra movil y controles Wi-Fi seguros");
  assert.ok(lyJs.includes("ensureSharedBibleLoaded") && lyJs.includes("importSongFileList") && lyJs.includes("applySharedBrandToLyrics") && lyJs.includes("setLyricsMobilePane") && lyJs.includes("auth_revoked"), "lyrics-studio.js debe incluir Biblia compartida, lote drag-drop, marca compartida, movil y auth_revoked");
  assert.equal(/backdrop-filter/i.test(lyCss), false, "lyrics-studio.css debe mantener 0% backdrop-filter");

  // 3. Multi-RTMP resiliencia + semaforo de salud
  const rtmpTarget = fs.readFileSync(path.join(ROOT, "modules", "multi-rtmp", "src", "stream-target.cpp"), "utf8");
  const rtmpCard = fs.readFileSync(path.join(ROOT, "modules", "multi-rtmp", "src", "ui", "stream-card-widget.cpp"), "utf8");
  assert.ok(rtmpTarget.includes("autoReconnectTimer_") && rtmpTarget.includes("onAutoReconnectTimeout") && rtmpTarget.includes("transientNetDrop"), "StreamTarget debe implementar reconexion automatica con backoff ante caidas transitorias");
  assert.ok(rtmpCard.includes("nextReconnectSec") && rtmpCard.includes("🔗 Auto"), "StreamCardWidget debe mostrar cuenta atras de reintento, semaforo de salud y badge Auto");
});

test("v1.1.1: Login PIN amigable en pantallas Letras, 0 confirm() nativos, avisador updates en Letras y tally sin solape", () => {
  const lySrv = fs.readFileSync(path.join(ROOT, "modules", "lyrics", "src", "lyrics-server.cpp"), "utf8");
  const lyDock = fs.readFileSync(path.join(ROOT, "modules", "lyrics", "src", "ui", "lyrics-dock.cpp"), "utf8");
  const lyHtml = fs.readFileSync(path.join(LYRICS_WEB, "lyrics-studio.html"), "utf8");
  const lyJs = fs.readFileSync(path.join(LYRICS_WEB, "lyrics-studio.js"), "utf8");
  const lyCss = fs.readFileSync(path.join(LYRICS_WEB, "lyrics-studio.css"), "utf8");

  assert.ok(lySrv.includes("Pantalla Protegida por PIN") && lySrv.includes("/api/auth/login"), "Salidas protegidas de Letras deben servir pantalla HTML de desbloqueo con PIN a navegadores remotos");
  assert.ok(lySrv.includes("checkForUpdates") && lySrv.includes("/api/updates"), "LyricsServer debe comprobar actualizaciones de GitHub Releases");
  assert.ok(lyDock.includes("refreshUpdateBannerVisibility") && lyDock.includes("obs_frontend_streaming_active"), "LyricsDock debe ocultar el banner de actualizaciones mientras OBS transmite o hay letras en aire");
  assert.ok(lyHtml.includes('id="lyConfirmModal"') && lyJs.includes("openLyricsConfirm"), "Letras Studio debe usar modal propio #lyConfirmModal");
  assert.equal(/\b(alert|confirm|prompt)\s*\(/.test(lyJs), false, "lyrics-studio.js no debe usar dialogos nativos alert/confirm/prompt");
  assert.ok(lyCss.includes(".monitor-frame.mode-confidence .mon-tally"), "Vista previa Cantantes debe reubicar .mon-tally para no tapar el titulo");
});

console.log(`\nResultado: ${passed} pruebas aprobadas.`);
if (process.exitCode) {
  process.exit(process.exitCode);
}
