"use strict";
const $ = id => document.getElementById(id);
const main = document.querySelector("main");
const src = $("source"), dst = $("output"), box = $("surface"), crop = $("crop");
const source = src.getContext("2d"), output = dst.getContext("2d");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const instructions = $("hint").textContent;
let token = sessionStorage.getItem("session"), rows = [], position = 50;
let dragging = null, offset = 0, pending, sending = false, revision = 0;
let connected = false, lastFrame = 0, warningUntil = 0, lastState = 0;

let timerId;
const requests = new Set();

async function request(path, data, key = token, frame = "") {
  const controller = new AbortController();
  requests.add(controller);
  const timer = setTimeout(() => controller.abort(), path === "/presence" ? 25000 : 2500);
  try {
    const response = await fetch(path, {
      method: data ? "POST" : "GET",
      headers: {"X-Session": key || "", "Content-Type":"application/json", ...(frame ? {"X-Frame":frame} : {})},
      body: data ? JSON.stringify(data) : undefined, signal:controller.signal
    });
    if (response.status === 401 && key && key === token) endSession("Sesión cerrada. Consulta el PIN actual en OBS.");
    if (response.status === 409 && path === "/pan") throw {busy:true, pan:await response.json()};
    if (!response.ok) throw response.status;
    if (path === "/frame") return {blob:await response.blob(), id:response.headers.get("X-Frame")};
    return await response.text();
  } finally { clearTimeout(timer); requests.delete(controller); }
}

function blankVideo() {
  source.clearRect(0,0,src.width,src.height);
  output.clearRect(0,0,dst.width,dst.height);
  lastFrame = lastState = 0;
  connected = false;
  dragging = pending = null;
  revision++;
}

function endSession(message) {
  token = null;
  sending = false;
  sessionStorage.removeItem("session");
  clearInterval(timerId);
  for (const controller of requests) controller.abort();
  blankVideo();
  rows = [];
  $("destinations").textContent = "";
  warningUntil = 0;
  $("share").close();
  $("logout").hidden = main.hidden = true;
  $("login").hidden = false;
  $("pin").value = "";
  $("error").textContent = message;
  $("link").textContent = "Sin sesión";
  $("link").classList.remove("ok");
}

$("logout").onclick = async () => {
  const key = token;
  endSession("");
  try {
    await request("/logout", {}, key);
  } catch {
    if (!token) $("error").textContent = "Sesión local cerrada. Sin confirmación del servidor. Para cerrar todos los accesos, renueva el PIN en OBS.";
  }
};

async function watch(key) {
  while (key === token) {
    try { await request("/presence", undefined, key); }
    catch { await sleep(1000); }
  }
}

$("qr").onclick = () => {
  $("url").textContent = location.origin;
  $("code").innerHTML = JVERA_QR.generateSvg(location.origin);
  $("share").showModal();
};
$("full").hidden = !document.fullscreenEnabled;
$("full").onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
$("login").onsubmit = async event => {
  event.preventDefault();
  const submit = event.target.querySelector("button");
  submit.disabled = true;
  try {
    token = await request("/login", {pin:$("pin").value});
    sessionStorage.setItem("session", token);
    $("pin").value = "";
    start();
  } catch (e) {
    $("error").textContent = e === 401 ? "PIN incorrecto. Comprueba el PIN en OBS." :
      e === 429 ? "Demasiados intentos. Espera un minuto." : "No se pudo conectar al monitor.";
  } finally { submit.disabled = false; }
};

function geometry() {
  const ratio = 9/16;
  const w = Math.min(src.width, src.height * ratio);
  const h = Math.min(src.height, src.width / ratio);
  return {x:(src.width-w)*position/100, y:(src.height-h)/2, w, h};
}
function draw() {
  if (!rows.length) return;
  const {x,y,w,h} = geometry();
  crop.style.left = 100*x/src.width+"%";
  crop.style.width = 100*w/src.width+"%";
  crop.style.top = 100*y/src.height+"%";
  crop.style.height = 100*h/src.height+"%";
  output.drawImage(src,x,y,w,h,0,0,dst.width,dst.height);
  $("slider").value = position;
  $("value").textContent = position+"%";
}

function updateMode() {
  const count = rows.length;
  const live = rows.filter(row => row.live).length;
  $("mode").textContent = !connected ? "Sin datos" : live ? "EN VIVO "+live+"/"+count :
    rows.find(r => r.state !== "Vista previa")?.state || "Vista previa";
  $("mode").classList.toggle("live",connected && live > 0);
}

function showGroup() {
  const active = rows.length > 0;
  for (const id of ["mode","controls","portrait","crop","destinations"]) $(id).hidden = !active;
  $("empty").hidden = active;
  $("program").style.gridColumn = active ? "" : "1/-1";
  $("destinations").textContent = rows.map(r => r.name).join(" · ");
  $("destinations").title = rows.map(r => r.name+" · "+r.width+"×"+r.height+" · "+r.state).join("\n");
  if (!active) {
    dragging = pending = null;
    output.clearRect(0,0,dst.width,dst.height);
  }
  updateMode();
  draw();
}

async function sync(key) {
  while (key === token) {
    if (!document.hidden) {
      const current = revision;
      try {
        const response = await request("/state");
        if (key !== token || document.hidden) continue;
        const state = JSON.parse(response);
        lastState = performance.now();
        rows = state.channels;
        if (revision === current && !sending && !pending && dragging === null) position = state.pan;
        showGroup();
      } catch { if (key === token) lastState = 0; }
    }
    await sleep(400);
  }
}

async function preview(key) {
  let count = 0, then = performance.now(), frame = "";
  const image = new Image();
  while (key === token) {
    const before = performance.now();
    if (document.hidden) { await sleep(400); continue; }
    try {
      const {blob,id} = await request("/frame",undefined,key,frame);
      if (blob.size) {
        const url = URL.createObjectURL(blob);
        try {
          image.src = url;
          await image.decode();
          if (key !== token || document.hidden) continue;
          if (src.width !== image.width || src.height !== image.height) {
            src.width = image.width;
            src.height = image.height;
          }
          box.style.setProperty("--aspect", src.width/src.height);
          frame = id;
          source.drawImage(image,0,0);
          draw();
          lastFrame = performance.now();
          count++;
          if (lastFrame - then >= 1000) {
            $("fps").textContent = Math.round(1000*count/(lastFrame-then))+" fps · monitor";
            then = lastFrame;
            count = 0;
          }
        } finally { URL.revokeObjectURL(url); }
      }
    } catch { await sleep(500); }
    await sleep(Math.max(0,84-(performance.now()-before)));
  }
}

function status() {
  const now = performance.now();
  connected = !!lastFrame && !!lastState && now-lastFrame < 1800 && now-lastState < 2300;
  updateMode();
  $("link").textContent = connected ? "Conectado" : "Sin señal";
  $("link").classList.toggle("ok",connected);
  $("cover").hidden = connected;
  $("cover").textContent = lastFrame ? "Sin señal · Reconectando…" : "Esperando vídeo de OBS…";
  dst.style.opacity = connected ? 1 : 0;
  src.style.opacity = connected ? 1 : 0;
  if (!connected) { pending = null; dragging = null; $("fps").textContent = ""; }
  const fixed = geometry().w >= src.width - 1;
  for (const id of ["slider","center","left","right"]) $(id).disabled = !connected || fixed;
  if (now > warningUntil) {
    $("hint").classList.remove("warning");
    $("hint").textContent = fixed ? "El programa ya ocupa todo el ancho del recorte." : instructions;
  }
}
function move(value) {
  if (!connected || !rows.length || $("slider").disabled || !Number.isFinite(value)) return;
  position = Math.round(Math.max(0,Math.min(100,value)));
  draw();
  pending = {pan:position};
  revision++;
  if (!sending) flush(token);
}
async function flush(key) {
  sending = true;
  while (key === token && pending && connected) {
    const command = pending;
    pending = null;
    try {
      await request("/pan",command);
      await sleep(30);
    } catch (e) {
      if (key === token && rows.length) {
        pending = null;
        dragging = null;
        if (e.busy) {
          position = e.pan;
          draw();
        }
        $("hint").classList.add("warning");
        $("hint").textContent = e.busy ? "Otro operador está encuadrando este canal." : "Movimiento sin confirmar. Comprueba la conexión.";
        warningUntil = performance.now()+2300;
      }
    }
  }
  if (key === token) { revision++; sending = false; }
}

function pointer(event) {
  const r = box.getBoundingClientRect();
  const span = 1-geometry().w/src.width;
  if (span > 0) move(100*((event.clientX-r.left)/r.width-offset)/span);
}
box.onpointerdown = event => {
  if (!connected || !rows.length || $("slider").disabled || event.button !== 0 || dragging !== null) return;
  const r = box.getBoundingClientRect(), c = crop.getBoundingClientRect();
  offset = event.clientX >= c.left && event.clientX <= c.right ? (event.clientX-c.left)/r.width : c.width/(2*r.width);
  dragging = event.pointerId;
  box.setPointerCapture(dragging);
  pointer(event);
};
box.onpointermove = event => { if (dragging === event.pointerId) pointer(event); };
box.onlostpointercapture = () => { dragging = null; };
$("slider").oninput = e => move(+e.target.value);
$("center").onclick = () => move(50);
$("left").onclick = () => move(position-1);
$("right").onclick = () => move(position+1);
document.addEventListener("keydown", e => {
  if (e.target.matches("input,select") || $("share").open) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    move(position+(e.key === "ArrowLeft" ? -1 : 1)*(e.shiftKey ? 5 : 1));
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && token) {
    blankVideo();
    status();
  }
});
function start() {
  $("login").hidden = true;
  $("logout").hidden = main.hidden = false;
  showGroup();
  status();
  timerId = setInterval(status,250);
  watch(token);
  sync(token);
  preview(token);
}
if (token) start();
else $("login").hidden = false;
