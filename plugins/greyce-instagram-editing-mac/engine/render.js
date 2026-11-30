// Render quadro a quadro no Chrome headless (Puppeteer) + mixagem e MP4 com ffmpeg.
//   node render.js <projeto>                       → <projeto>/saida/<output>.mp4
//   node render.js <projeto> --preview 0 2.5 10    → <projeto>/build/preview/t*.png (+ folha preview.jpg)
//   node render.js <projeto> --audio               → refaz só mixagem + MP4 (frames já renderizados)
//   node render.js <projeto> --draft               → MP4 rápido para conferir (encoder de rascunho, se houver)
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { execFileSync } = require("child_process");
const { ENGINE, RUNTIME, chromePath, runtimeRequire, loadConfig } = require("./lib/common");
const puppeteer = runtimeRequire("puppeteer-core");

const args = process.argv.slice(2);
const PROJ = path.resolve(args[0] && !args[0].startsWith("--") ? args.shift() : ".");
let C = {};
try { C = loadConfig(PROJ); } catch { /* o render não usa o upscale; sem config, vale o padrão */ }
const B = path.join(PROJ, "build");
const T = JSON.parse(fs.readFileSync(path.join(B, "timeline.json"), "utf8"));
const WEB = path.join(ENGINE, "web"), THREE = path.join(RUNTIME, "node_modules", "three", "build");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2" };

function serve() {
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(req.url.split("?")[0]);
      const f = u.startsWith("/p/") ? path.join(PROJ, u.slice(3)) : u.startsWith("/three/") ? path.join(THREE, u.slice(7)) : path.join(WEB, u === "/" ? "index.html" : u);
      if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" });
      fs.createReadStream(f).pipe(res);
    }).listen(0, "127.0.0.1", () => ok(srv));
  });
}

// Quantos Chrome renderizam ao mesmo tempo. Cada quadro só depende do tempo t (renderAt é puro), então o
// vídeo é dividido em pedaços contínuos, um por Chrome. config "renderWorkers": número ou "auto"; padrão 1.
function workerCount(n) {
  const w = process.env.RENDER_WORKERS || C.renderWorkers || 1;
  const auto = Math.max(1, Math.min(8, Math.floor((os.availableParallelism?.() || os.cpus().length) * 0.6)));
  return Math.max(1, Math.min(n, w === "auto" ? auto : +w || 1));
}
// WebGL do Chrome: "swiftshader" (CPU, igual em qualquer máquina) ou "metal" (GPU do Mac). config "chromeGL".
const GL = process.env.CHROME_GL || C.chromeGL || "swiftshader";
const GL_ARGS = GL === "metal" ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]
  : ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"];
// captura do quadro com compressão mais rápida (config "fastCapture")
const FAST = process.env.FAST_CAPTURE != null ? process.env.FAST_CAPTURE === "1" : !!C.fastCapture;

async function frames(times, outDir, type) {
  const srv = await serve();
  fs.mkdirSync(outDir, { recursive: true });
  const nameOf = (i) => (type === "png" ? `t${times[i].toFixed(2)}.png` : `${String(i).padStart(5, "0")}.jpg`);
  const todo = [];
  for (let i = +(process.env.RESUME_FROM || 0); i < times.length; i++) todo.push(i);
  const W = workerCount(todo.length), size = Math.ceil(todo.length / W);
  const chunks = Array.from({ length: W }, (_, k) => todo.slice(k * size, (k + 1) * size)).filter((c) => c.length);
  if (W > 1) console.log(`${todo.length} quadros em ${chunks.length} Chrome em paralelo (WebGL: ${GL})`);
  const t0 = Date.now();
  let done = 0, next = 150;
  await Promise.all(chunks.map(async (idx) => {
    const browser = await puppeteer.launch({ executablePath: chromePath(), headless: true,
      args: [...GL_ARGS, "--force-device-scale-factor=1", "--hide-scrollbars"] });
    try {
      const page = await browser.newPage();
      page.on("pageerror", (e) => console.error("PÁGINA:", e.message));
      page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && console.error("CONSOLE:", m.text()));
      await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
      await page.goto(`http://127.0.0.1:${srv.address().port}/index.html`, { waitUntil: "networkidle0" });
      await page.waitForFunction("window.READY === true", { timeout: 60000 });
      await page.evaluate(() => document.fonts.ready);
      for (const i of idx) {
        await page.evaluate((t) => window.renderAt(t), times[i]);
        await page.screenshot({ path: path.join(outDir, nameOf(i)), type, optimizeForSpeed: FAST,
          ...(type === "jpeg" ? { quality: +(process.env.JPEG_Q || 95) } : {}) });
        if (type === "jpeg" && ++done >= next) { next += 150; console.log(`frame ${done}/${todo.length}  ${((Date.now() - t0) / 1000).toFixed(0)} s`); }
      }
    } finally {  // às vezes um Chrome não fecha sozinho: espera 10 s e encerra à força, para o render nunca ficar pendurado
      await Promise.race([browser.close().catch(() => {}), new Promise((r) => setTimeout(r, 10000))]);
      try { browser.process()?.kill("SIGKILL"); } catch {}
    }
  }));
  if (type === "jpeg") console.log(`${todo.length} quadros em ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  srv.closeAllConnections?.(); srv.close();
}

function sheet(times) {  // folha de prévia: 8 por linha, com o tempo escrito
  const ins = times.flatMap((t) => ["-i", path.join(B, "preview", `t${t.toFixed(2)}.png`)]);
  const fc = times.map((t, i) => `[${i}]scale=270:-1,drawtext=text='${t.toFixed(1)}s':x=6:y=6:fontsize=22:fontcolor=yellow:box=1:boxcolor=black[v${i}]`).join(";")
    + ";" + times.map((_, i) => `[v${i}]`).join("") + `xstack=inputs=${times.length}:layout=` + times.map((_, i) => `${(i % 8) * 270}_${Math.floor(i / 8) * 480}`).join("|") + ":fill=black";
  if (times.length === 1) return fs.copyFileSync(path.join(B, "preview", `t${times[0].toFixed(2)}.png`), path.join(B, "preview.jpg"));
  execFileSync("ffmpeg", ["-v", "error", "-y", ...ins, "-filter_complex", fc, path.join(B, "preview.jpg")], { stdio: "inherit" });
}

function mixAudio() {
  // narração na frente; falas/ambiente dos vídeos; música baixinha que abaixa quando alguém fala; efeitos
  const inputs = ["-i", path.join(B, "narracao.wav")], parts = [];
  // falas dos vídeos também abaixam a música (antes só a narração abaixava e a fala do vídeo sumia)
  T.ambient.forEach((a, i) => { inputs.push("-i", a.f); parts.push(`[${i + 1}]adelay=${Math.round(a.at * 1000)}:all=1,asplit=2[a${i}][k${i}]`); });
  const nA = T.ambient.length, iM = nA + 1, iS = nA + 2;
  inputs.push("-i", path.join(B, "music.wav"), "-i", path.join(B, "sfx.wav"));
  parts.push(`[0]asplit=2[voz][vozsc]`, `[${iM}]volume=${T.music.gain ?? 0.32}[mus]`,
    `[vozsc]${T.ambient.map((_, i) => `[k${i}]`).join("")}amix=inputs=${T.ambient.length + 1}:normalize=0[key]`, `[mus][key]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=400:makeup=1[musd]`, `[${iS}]volume=0.7[sfx]`,
    `[voz]${T.ambient.map((_, i) => `[a${i}]`).join("")}[musd][sfx]amix=inputs=${nA + 3}:normalize=0,atrim=0:${T.duration},` +
      `afade=t=out:st=${T.duration - 0.4}:d=0.4,loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000[out]`);
  execFileSync("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", parts.join(";"), "-map", "[out]", "-ac", "2", path.join(B, "audio_final.wav")], { stdio: "inherit" });
}

// Final sempre em libx264 (melhor qualidade por tamanho). Rascunho (--draft) usa o encoder de hardware do
// config "draftEncoder" (ex.: "h264_videotoolbox" no Mac, ~6x mais rápido) e ganha "_rascunho" no nome.
function encode(draft = false) {
  const out = path.join(PROJ, "saida"); fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, T.output.replace(/\.mp4$/, "") + (draft ? "_rascunho" : "") + ".mp4");
  const hw = draft && C.draftEncoder;
  const vcodec = hw ? ["-c:v", C.draftEncoder, "-q:v", "65"] : ["-c:v", "libx264", "-preset", draft ? "veryfast" : "slow", "-crf", draft ? "20" : "17", "-profile:v", "high"];
  execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", String(T.fps), "-i", path.join(B, "frames", "%05d.jpg"), "-i", path.join(B, "audio_final.wav"),
    ...vcodec, "-pix_fmt", "yuv420p",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-shortest", "-movflags", "+faststart", file], { stdio: "inherit" });
  console.log("pronto:", file);
}

(async () => {
  const draft = args.includes("--draft");
  if (args.includes("--audio")) { mixAudio(); return encode(draft); }
  if (process.env.BENCH_STEP) {  // teste de velocidade: só 1 a cada N quadros, sem áudio nem MP4
    const n = Math.round(T.duration * T.fps), st = +process.env.BENCH_STEP;
    fs.rmSync(path.join(B, "bench"), { recursive: true, force: true });
    return frames(Array.from({ length: Math.ceil(n / st) }, (_, i) => (i * st) / T.fps), path.join(B, "bench"), "jpeg");
  }
  const pv = args.indexOf("--preview");
  if (pv > -1) {
    const times = args.slice(pv + 1).map(Number).filter((x) => !isNaN(x));
    fs.rmSync(path.join(B, "preview"), { recursive: true, force: true });
    await frames(times, path.join(B, "preview"), "png");
    sheet(times); return console.log("prévia:", path.join(B, "preview.jpg"));
  }
  const n = Math.round(T.duration * T.fps);
  if (!process.env.RESUME_FROM) fs.rmSync(path.join(B, "frames"), { recursive: true, force: true });
  await frames(Array.from({ length: n }, (_, i) => i / T.fps), path.join(B, "frames"), "jpeg");
  mixAudio(); encode(draft);
})().then(
  // sai ao terminar: com vários Chrome às vezes sobram conexões abertas que deixariam o processo pendurado
  () => process.exit(0),
  (e) => { console.error(e); process.exit(1); });
