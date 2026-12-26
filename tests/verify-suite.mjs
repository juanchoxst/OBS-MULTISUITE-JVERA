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
  window: {}, globalThis: {}, Date, Math, Number, String, Boolean, Array, Object, Set, Map, JSON, RegExp, Error,
  Int8Array, Uint8Array, TextEncoder, parseInt, parseFloat, isNaN, encodeURIComponent, unescape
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
    assert.ok(html.includes("/api/lyrics/state") && html.includes('addEventListener("lyrics"'), `${outFile} debe conectarse a SSE lyrics`);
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
  assert.ok(ciTxt.includes("MANUAL-USUARIO.md"), "CI/CD debe incluir MANUAL-USUARIO.md en el ZIP portable");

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

console.log(`\nResultado: ${passed} pruebas aprobadas.`);
if (process.exitCode) {
  process.exit(process.exitCode);
}
