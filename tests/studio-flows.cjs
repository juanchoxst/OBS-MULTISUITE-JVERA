const { chromium } = require("playwright-core");
const path = require("node:path");
const assert = require("node:assert/strict");
const web = path.resolve(__dirname, "../modules/lyrics/data/web");

// Run with Node, playwright-core and Edge. No running OBS instance required.
async function testLyrics(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  let library = { songs: [{id:"one", title:"Prueba", slides:[{lines:"Texto", label:"Inicio"}]}] };
  const state = {songId:"one", slideIndex:0, setlist:["one"], live:false};
  let fail = true;
  let rejectState = false;
  const patches = [];
  let releaseFirst;
  const firstResponse = new Promise(resolve => { releaseFirst = resolve; });
  await page.addInitScript(() => {
    window.EventSource = class {
      constructor() { window.events = this; }
      close() {}
      addEventListener() {}
    };
  });
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (!url.pathname.startsWith("/api/")) {
      return route.fulfill({ path: path.join(web, url.pathname) });
    }
    const post = req.method() === "POST";
    if (url.pathname.endsWith("/library")) {
      if (post && fail) return route.fulfill({status:500, json:{error:"disk"}});
      if (post) library = req.postDataJSON();
      return route.fulfill({json:post ? {ok:true} : library});
    }
    if (url.pathname.endsWith("/state")) {
      if (post) {
        if (rejectState) return route.fulfill({status:500, json:{}});
        const patch = req.postDataJSON();
        patches.push(patch);
        if (patches.length === 1) await firstResponse;
        Object.assign(state, patch);
      }
      return route.fulfill({json:state});
    }
    return route.fulfill({json:{}});
  });
  await page.goto("http://studio.test/lyrics-studio.html");
  await page.waitForFunction(() => window.events, null, {timeout:3000}).catch(() => {throw Error(errors.join() || "boot");});
  assert.equal(await page.textContent("#activeSongSub"), "Cancionero local • 1 estrofa");
  await page.evaluate(() => openEditor("one"));
  for (const width of [320,390,768,1024,1280,1440,1920]) {
    await page.setViewportSize({width,height:720});
    const overflow = await page.evaluate(async () => {
      await document.fonts.ready;
      const containers = "body,main,header,.col,.modal,.transport-bar,.tabs-row,.scroll,.col-hdr,.search-bar,.brand,.topbar-right";
      return [...document.querySelectorAll(containers)]
        .filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
        .map(e => e.id || e.className || e.tagName);
    });
    assert.deepEqual(overflow, [], "Horizontal overflow at " + width + "px: " + overflow);
  }
  await page.keyboard.press("b");
  await page.keyboard.press("Space");
  await page.evaluate(() => {
    const body = document.querySelector("#edBody");
    body.setSelectionRange(0,0);
    insertTag("[Inicio]");
  });
  assert.ok((await page.inputValue("#edBody")).startsWith("[Inicio]"));
  await page.fill("#edTitle","Cambio");
  await page.fill("#edBody","Texto de prueba");
  await page.evaluate(() => saveEditor());
  assert.ok(await page.isVisible("#edModal"));
  assert.ok(await page.isVisible("#toast.err"));
  assert.equal(patches.length,0);
  fail = false;
  const saved = page.waitForResponse(r => r.url().endsWith("/state") && patches.length === 2, {timeout:3000});
  await page.evaluate(() => saveEditor());
  assert.equal(library.songs.length,1);
  assert.equal(library.songs[0].title,"Cambio");
  assert.ok(!await page.isVisible("#edModal"));
  await page.keyboard.press("Control+c");
  await page.evaluate(() => {toggleAir(); toggleAir(); toggleAir();});
  releaseFirst();
  await saved;
  await page.waitForSelector("#statusPill.air", {timeout:3000});
  assert.equal(state.live,true);
  assert.equal(patches.length,2);
  rejectState = true;
  await page.evaluate(() => toggleAir());
  await page.waitForSelector("#toast.err", {timeout:3000});
  await page.waitForSelector("#statusPill.air", {timeout:3000});
  library.songs[0].title = "Cambio remoto";
  await page.evaluate(() => {
    window.oldEvents = window.events;
    window.events.onerror();
  });
  await page.waitForSelector("#connLostBar", {timeout:3000});
  await page.waitForFunction(() => window.events !== window.oldEvents, null, {timeout:6000});
  await page.evaluate(() => events.onopen());
  await page.waitForFunction(() => document.querySelector("#activeSongHdr").textContent.includes("Cambio remoto"), null, {timeout:3000});
  assert.deepEqual(errors,[]);
  await page.close();
  console.log("Lyrics layout, editing, retry and live controls OK");
}

async function testOverlays(browser) {
  const page = await browser.newPage();
  const dir = path.resolve(__dirname, "../modules/overlays/data/web");
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/")) return route.fulfill({status:503, json:{}});
    return route.fulfill({path:path.join(dir, url.pathname)});
  });
  await page.goto("http://studio.test/studio.html");
  await page.evaluate(() => {
    window.calls = [];
    window.undoAction = () => calls.push("undo");
    window.clearAllLive = () => calls.push("clear");
    document.querySelector("#aboutModal").classList.add("open");
  });
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Shift+Escape");
  assert.ok(!await page.isVisible("#aboutModal"));
  await page.evaluate(() => {
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
  });
  await page.keyboard.type("texto");
  await page.keyboard.press("Control+z");
  assert.equal(await page.evaluate(() => document.activeElement.value), "");
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("Control+z");
  assert.deepEqual(await page.evaluate(() => calls), ["undo"]);
  assert.deepEqual(errors, []);
  await page.close();
  console.log("Overlay dialogs and native undo OK");
}

(async () => {
  const browser = await chromium.launch({channel:"msedge",headless:true});
  try {
    await testLyrics(browser);
    await testOverlays(browser);
  } finally { await browser.close(); }
})().catch(err => {console.error(err); process.exitCode = 1;});

