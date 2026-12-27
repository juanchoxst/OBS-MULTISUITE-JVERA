// Run after building jvera-rtmp-loopback. Requires playwright-core, pngjs, jsqr and Edge on Windows.
const {chromium} = require("playwright-core");
const {spawn} = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const build = path.resolve(__dirname, "../build_x64");
const obs = process.env.OBS_BIN || "C:\\Program Files\\obs-studio\\bin\\64bit";
const stop = path.join(build, "stop-monitor-" + process.pid);
const proc = spawn(path.join(build,"tests/RelWithDebInfo/jvera-rtmp-loopback.exe"), ["--monitor"], {
  cwd:obs, windowsHide:true, env:{...process.env,Path:obs+";"+process.env.Path,JVERA_TEST_STOP:stop}
});
let log = "", browser;
const finished = new Promise(resolve => proc.on("exit",resolve));
proc.stderr.on("data", data => process.stderr.write(data));
async function test(){
  const url = await new Promise((resolve,reject) => {
    proc.stdout.on("data", data => {
      log += data;
      const match = log.match(/MONITOR (\S+) (\d{6})/);
      if (match) resolve(match);
    });
    proc.on("error",reject);
    proc.on("exit", code => reject(new Error("libobs exit "+code)));
  });
  const [,host,pin] = url;
  browser = await chromium.launch({channel:"msedge",headless:true});
  const page = await browser.newPage({viewport:{width:1366,height:850},hasTouch:true});
  page.setDefaultTimeout(9000);
  page.on("pageerror",error => console.error(error));
  await page.goto(host);
  await page.click("#qr");
  await page.waitForSelector("#code svg");
  const image = require("pngjs").PNG.sync.read(await page.locator("#code svg").screenshot());
  const code = require("jsqr")(new Uint8ClampedArray(image.data),image.width,image.height);
  assert.equal(code?.data,host);
  await page.click("#share button");
  await page.fill("#pin",pin);
  await page.click("#login button");
  await page.waitForSelector("#link.ok");
  assert.equal(await page.locator("select").count(),0);
  const state = () => page.evaluate(async () => (await fetch("/state",{headers:{"X-Session":sessionStorage.session}})).json());
  const check = async n => {
    await page.waitForFunction(async n => (await (await fetch("/state",{headers:{"X-Session":sessionStorage.session}})).json()).pan === n,n);
    await page.waitForFunction(n => document.getElementById("output").getContext("2d").getImageData(180,320,1,1).data[n] > 170,n/50);
  };
  await check(50);
  await page.waitForSelector("#mode.live");
  for(const [width,height] of [[1366,850],[768,1024],[390,844],[320,640],[844,390]]) {
    await page.setViewportSize({width,height});
    await page.waitForTimeout(300);
    const rect = await page.locator("#surface").boundingBox();
    await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
    await page.mouse.down();
    await page.mouse.move(rect.x+rect.width-2,rect.y+rect.height/2,{steps:5});
    await page.mouse.up();
    await check(100);
    if (width === 1366) await page.waitForTimeout(1000);
    await page.touchscreen.tap(rect.x+3,rect.y+20);
    await check(0);
    if (width === 1366) await page.waitForTimeout(1000);
    await page.click("#center");
    await check(50);
    await page.screenshot({path:path.join(build,"monitor-"+width+".png"),fullPage:true});
    const layout = await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight]);
    console.log(width,height,"layout",layout,"pan",(await state()).pan);
    assert.ok(layout[0] <= width);
    const crop = await page.locator("#output").boundingBox();
    assert.ok(Math.abs(crop.width/crop.height-9/16)<0.01);
  }
  assert.equal((await state()).channels.length,2);
  assert.equal(await page.textContent("#mode"),"EN VIVO 2/2");
  fs.writeFileSync(stop+".remove","");
  await page.waitForFunction(() => document.getElementById("mode").textContent === "EN VIVO 1/1");
  assert.ok(await page.isVisible("#controls"));
  await page.waitForTimeout(1000);
  assert.equal((await state()).pan,50);
  console.log("Shared 9:16 framing and independent stop OK");
  await page.click("#right");
  await page.waitForTimeout(500);
  assert.equal((await state()).pan,51);
  const second = await browser.newPage();
  await second.goto(host);
  await second.fill("#pin",pin);
  await second.click("#login button");
  await second.waitForSelector("#link.ok");
  await page.click("#center");
  await second.click("#left");
  await second.waitForSelector("#hint.warning",{timeout:3000});
  assert.equal((await state()).pan,50);
  assert.equal(await second.textContent("#value"),"50%");
  await second.click("#logout");
  await second.waitForSelector("#login");
  await page.waitForSelector("#link.ok");
  assert.equal((await state()).pan,50);
  await second.fill("#pin",pin);
  await second.click("#login button");
  await second.waitForSelector("#link.ok");
  await page.context().setOffline(true);
  await page.waitForSelector("#cover");
  assert.ok(await page.isDisabled("#center"));
  assert.equal(await page.textContent("#mode"),"Sin datos");
  await page.waitForTimeout(3300);
  await page.context().setOffline(false);
  await page.waitForSelector("#link.ok");
  await check(50);
  console.log("QR, second operator, disconnect and resume OK");
  fs.writeFileSync(stop+".renew","");
  const disconnected = async p => {
    await p.waitForSelector("#login",{timeout:3500});
    assert.ok(await p.isHidden("main"));
    assert.ok(await p.evaluate(() => ["source","output"].every(id => {
      const c = document.getElementById(id);
      return c.getContext("2d").getImageData(c.width/2,c.height/2,1,1).data[3] === 0;
    })));
  };
  await Promise.all([disconnected(page),disconnected(second)]);
  const fresh = log.match(/RENEWED (\d{6})/);
  assert.ok(fresh && fresh[1] !== pin);
  await page.fill("#pin",fresh[1]);
  await page.click("#login button");
  await page.waitForSelector("#link.ok");
  await check(50);
  await page.waitForSelector("#mode.live");
  fs.writeFileSync(stop+".disable","");
  await disconnected(page);
  await second.close();
  console.log("Logout, PIN rotation, clean canvases, new login and shutdown OK");
}
test().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  fs.writeFileSync(stop,"");
  if(browser) await browser.close();
  const exit = await finished;
  for (const suffix of ["",".renew",".disable",".remove"]) if (fs.existsSync(stop+suffix)) fs.unlinkSync(stop+suffix);
  if(exit !== 0) { console.error("libobs exit",exit); process.exitCode = 1; }
});