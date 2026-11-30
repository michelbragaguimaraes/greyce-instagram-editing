// Trilha e efeitos sintetizados em JavaScript puro (sem samples externos).
//   node music.js <pasta-do-projeto>   → build/music.wav + build/sfx.wav
// Música leve (marimba + baixo + palmas + shaker), progressão C–G–Am–F; "style": "natal" troca por celesta + sininhos de trenó + sino. Efeitos: whoosh automático
// em toda transição com bichinho, bolhas na tartaruga, e os que o roteiro pedir em "sfx".
// Regra: nenhum efeito (exceto whoosh) cai em cima de palavra falada — é empurrado para o fim dela.
const fs = require("fs");
const path = require("path");
const PROJ = path.resolve(process.argv[2] || ".");
const T = JSON.parse(fs.readFileSync(path.join(PROJ, "build", "timeline.json"), "utf8"));
const MU = { bpm: 120, energy: 0.6, ...T.music };

const SR = 48000, LEN = Math.ceil((T.duration + 0.5) * SR), BEAT = 60 / MU.bpm;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const track = () => [new Float32Array(LEN), new Float32Array(LEN)];
function add(tr, t0, fn, dur, pan = 0) {
  const i0 = Math.floor(t0 * SR), n = Math.floor(dur * SR);
  const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < n && i0 + i < LEN; i++) { if (i0 + i < 0) continue; const v = fn(i / SR); tr[0][i0 + i] += v * gl; tr[1][i0 + i] += v * gr; }
}
function bandNoise(lo, hi) {
  let a = 0, b = 0; const ka = 1 - Math.exp(-2 * Math.PI * hi / SR), kb = 1 - Math.exp(-2 * Math.PI * lo / SR);
  return () => { const x = rnd(); a += ka * (x - a); b += kb * (a - b); return a - b; };
}
const marimba = (f, amp) => (t) => amp * Math.exp(-t * 9) * (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 4 * t) * Math.exp(-t * 30)) * Math.min(1, t * 400);
const bass = (f, amp) => (t) => amp * Math.exp(-t * 4) * Math.sin(2 * Math.PI * f * t + 0.6 * Math.sin(2 * Math.PI * f * t)) * Math.min(1, t * 200);
const kick = (amp) => (t) => amp * Math.exp(-t * 18) * Math.sin(2 * Math.PI * (48 + 90 * Math.exp(-t * 40)) * t);
const clap = (amp) => { const n = bandNoise(900, 3200); return (t) => amp * n() * (Math.exp(-t * 35) + 0.5 * Math.exp(-Math.abs(t - 0.012) * 300)); };
const shaker = (amp) => { const n = bandNoise(5000, 11000); return (t) => amp * n() * Math.exp(-t * 60) * Math.min(1, t * 300); };

// natal: celesta, sininhos de trenó e sino de igreja
const celesta = (f, amp) => (t) => amp * Math.min(1, t * 600) * Math.exp(-t * 3.5) * (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 8) + 0.12 * Math.sin(2 * Math.PI * f * 3.01 * t) * Math.exp(-t * 14));
const jingle = (amp) => { const fq = [0, 1, 2, 3].map(() => 2800 + Math.abs(rnd()) * 5200), n = bandNoise(6000, 14000); return (t) => amp * Math.min(1, t * 2000) * (Math.exp(-t * 22) * fq.reduce((s, f) => s + Math.sin(2 * Math.PI * f * t), 0) / 4 + 0.6 * n() * Math.exp(-t * 45)); };
const bell = (f, amp) => (t) => amp * Math.min(1, t * 800) * Math.exp(-t * 1.4) * (0.5 * Math.sin(Math.PI * f * t) + Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.19 * t) + 0.35 * Math.sin(2 * Math.PI * f * 1.5 * t) + 0.3 * Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 3) + 0.2 * Math.sin(2 * Math.PI * f * 2.74 * t) * Math.exp(-t * 5)) / 2;
const multi = (parts) => (t) => { let s = 0; for (const p of parts) if (t >= p.o) s += p.fn(t - p.o); return s; };
const shake = (dur, amp) => { const parts = []; for (let k = 0; k < dur * 38; k++) { const o = k / 38 + Math.abs(rnd()) * 0.012; parts.push({ o, fn: jingle(amp * Math.sin(Math.PI * Math.min(1, o / dur)) * (0.6 + 0.4 * Math.abs(rnd()))) }); } return multi(parts); };
const sparkle = (amp) => multi([84, 88, 91, 96, 100, 103].map((m, k) => ({ o: k * 0.045, fn: celesta(hz(m), amp * (1 - k * 0.08)) })));
const NATAL = MU.style === "natal";

// ---------- música ----------
const M = track();
const chords = [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]], roots = [36, 43, 45, 41], motif = [0, 2, 1, 3, 2, 1, 3, 2];
const quiet = (MU.quiet || []).map(([a, b]) => [T.marks[a] ?? a, T.marks[b] ?? b]);
const energy = (t) => MU.energy * (quiet.some(([a, b]) => t >= a && t < b) ? 0.6 : 1);
if (MU.style === "natal-animado") {
  // "Jingle Bells" (James Lord Pierpont, 1857 — domínio público), arranjo próprio: glockenspiel + piano, baixo oom-pah,
  // bombo 1/3, palmas 2/4, sininhos de trenó em semicolcheia. 16 compassos; bpm ajustado no roteiro para caber no vídeo.
  const glock = (f, amp) => (t) => amp * Math.min(1, t * 900) * (Math.exp(-t * 4) * Math.sin(2 * Math.PI * f * t) + 0.4 * Math.exp(-t * 9) * Math.sin(2 * Math.PI * f * 2.76 * t) + 0.25 * Math.exp(-t * 14) * Math.sin(2 * Math.PI * f * 5.4 * t));
  const piano = (f, amp) => (t) => amp * Math.min(1, t * 500) * Math.exp(-t * 5) * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 3) + 0.2 * Math.sin(2 * Math.PI * f * 3 * t) * Math.exp(-t * 6));
  const E5 = 76, G5 = 79, C5 = 72, D5 = 74, F5 = 77, G4 = 67;
  const A1 = [[E5, 1], [E5, 1], [E5, 2]], A3 = [[E5, 1], [G5, 1], [C5, 1.5], [D5, .5]], A4 = [[E5, 4]];
  const mel = [...A1, ...A1, ...A3, ...A4, [F5, 1], [F5, 1], [F5, 1.5], [F5, .5], [F5, 1], [E5, 1], [E5, 1], [E5, .5], [E5, .5],
    [E5, 1], [D5, 1], [D5, 1], [E5, 1], [D5, 2], [G5, 2],
    ...A1, ...A1, ...A3, ...A4, [F5, 1], [F5, 1], [F5, 1.5], [F5, .5], [F5, 1], [E5, 1], [E5, 1], [E5, .5], [E5, .5],
    [G5, 1], [G5, 1], [F5, 1], [D5, 1], [C5, 4]];
  // acordes por compasso (C F G D)
  const CH = { C: [[48, 55], [60, 64, 67]], F: [[41, 48], [60, 65, 69]], G: [[43, 50], [59, 62, 67]], D: [[38, 45], [57, 62, 66]] };
  const prog16 = ["C", "C", "C", "C", "F", "C", "D", "G", "C", "C", "C", "C", "F", "C", "G", "C"];
  let tb = 0; for (const [n, d] of mel) { add(M, tb * BEAT, glock(hz(n + 12), 0.13 * MU.energy), Math.min(1.6, d * BEAT + 0.6), 0.15); add(M, tb * BEAT, piano(hz(n), 0.07 * MU.energy), d * BEAT + 0.3, -0.1); tb += d; }
  const bars = Math.ceil(T.duration / (BEAT * 4));
  for (let bar = 0; bar < bars; bar++) {
    const [bs, tri] = CH[prog16[bar % 16]];
    for (let b = 0; b < 4; b++) {
      const t = (bar * 4 + b) * BEAT; if (t >= T.duration - 0.3) break; const en = energy(t);
      add(M, t, bass(hz(bs[b % 2]), 0.26 * en), BEAT * 0.9);
      if (b % 2 === 0) add(M, t, kick(0.55 * en), 0.3); else { add(M, t, clap(0.26 * en), 0.2, -0.1); for (const n of tri) add(M, t, piano(hz(n), 0.035 * en), BEAT * 0.8, 0.25); }
      for (let k = 0; k < 4; k++) add(M, t + k * BEAT / 4, jingle((k === 0 ? 0.07 : k === 2 ? 0.05 : 0.03) * en), 0.12, 0.45);
    }
  }
  const tE = T.duration - 1.0; add(M, tE, shake(1.0, 0.07), 1.2, 0.4);
} else if (NATAL) {
  // C–Am–F–G com arpejo de celesta, sininhos de trenó em toda colcheia, baixo macio e sino a cada 4 compassos
  const nc = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]], nr = [36, 45, 41, 43], arp = [0, 1, 2, 3, 2, 1, 2, 3];
  for (let bar = 0; bar < Math.ceil(T.duration / (BEAT * 4)); bar++) {
    const c = nc[bar % 4], r = nr[bar % 4];
    if (bar % 4 === 0) add(M, bar * 4 * BEAT, bell(hz(c[0] + 12), 0.09 * MU.energy), 2.5, -0.2);
    for (let e = 0; e < 8; e++) {
      const t = (bar * 4 + e / 2) * BEAT; if (t >= T.duration - 0.4) break;
      const en = energy(t);
      add(M, t, celesta(hz(c[arp[e]] + 12), 0.13 * en), 1.0, e % 2 ? 0.3 : -0.3);
      for (let k = 0; k < 3; k++) add(M, t + k * 0.018, jingle((e % 2 ? 0.035 : 0.06) * en), 0.12, 0.45);
      if (e % 4 === 0) { add(M, t, kick(0.25 * en), 0.3); add(M, t, bass(hz(r), 0.22 * en), 0.9); }
    }
  }
  const tE = T.duration - 1.2;
  for (const n of [60, 64, 67, 72, 76]) add(M, tE, celesta(hz(n + 12), 0.12), 1.2);
  add(M, tE, bell(hz(72), 0.12), 1.2);
  add(M, tE - 0.4, shake(1.2, 0.08), 1.4, 0.4);
} else {
for (let bar = 0; bar < Math.ceil(T.duration / (BEAT * 4)); bar++) {
  const c = chords[bar % 4], r = roots[bar % 4];
  for (let e = 0; e < 8; e++) {
    const t = (bar * 4 + e / 2) * BEAT; if (t >= T.duration - 0.4) break;
    const en = energy(t);
    add(M, t, marimba(hz(c[motif[e]] + 12), 0.16 * en), 0.6, e % 2 ? 0.35 : -0.35);
    add(M, t, shaker(0.05 * en), 0.08, 0.5);
    if (e % 4 === 0) { add(M, t, kick(0.5 * en), 0.3); add(M, t, bass(hz(r), 0.28 * en), 0.7); }
    if (e % 4 === 2) add(M, t, clap(0.22 * en), 0.2, -0.1);
  }
}
const tEnd = T.duration - 0.6;
for (const n of [48, 60, 64, 67, 72]) add(M, tEnd, marimba(hz(n), 0.18), 1.2);
}

// ---------- efeitos ----------
const S = track();
const whoosh = (dur, amp) => { const n = bandNoise(300, 4000); return (t) => amp * n() * Math.sin(Math.PI * Math.min(1, t / dur)) ** 2; };
const pop = (amp) => (t) => amp * Math.exp(-t * 40) * Math.sin(2 * Math.PI * (300 + 900 * Math.exp(-t * 60)) * t);
const ding = (f, amp) => (t) => amp * Math.exp(-t * 3) * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 2.76 * t) * Math.exp(-t * 6));
const thump = (amp) => (t) => amp * Math.exp(-t * 25) * Math.sin(2 * Math.PI * (70 + 60 * Math.exp(-t * 50)) * t);
const KINDS = {
  pop: (g) => [pop(0.4 * g), 0.15], thump: (g) => [thump(0.5 * g), 0.3], ding: (g) => [ding(1568, 0.12 * g), 1.0],
  chime: (g) => [ding(2093, 0.1 * g), 1.0], click: (g) => [pop(0.5 * g), 0.12],
  // natal
  jingle: (g) => [shake(0.35, 0.16 * g), 0.5], sleigh: (g) => [shake(1.2, 0.14 * g), 1.4],
  bell: (g) => [bell(1047, 0.22 * g), 2.5], sparkle: (g) => [sparkle(0.1 * g), 1.5],
};
// fora das palavras faladas
const words = T.words;
const free = (t, len = 0.25) => { for (const w of words) if (t < w.e + 0.03 && t + len > w.s - 0.03) t = w.e + 0.05; return t; };

// dissolve (fade) e transições de Natal: sem whoosh (as de Natal ganham sininho/brilho próprios abaixo)
for (const sc of T.scenes.filter((x) => x.trans && x.D && !["fade", "neve", "presente", "estrela"].includes(x.trans))) add(S, sc.in - 0.05, whoosh(sc.D + 0.1, 0.2), sc.D + 0.1, rnd() * 0.6);
for (const sc of T.scenes.filter((x) => ["neve", "presente", "estrela"].includes(x.trans))) {
  if (sc.trans === "neve") add(S, sc.in, shake(sc.D, 0.12), sc.D + 0.2, 0.3);
  if (sc.trans === "estrela") add(S, sc.in + 0.1, sparkle(0.11), 1.5, -0.2);
  if (sc.trans === "presente") { add(S, sc.in + 0.05, pop(0.35), 0.15); add(S, sc.in + sc.D * 0.42, sparkle(0.11), 1.5); add(S, sc.in + sc.D * 0.42, bell(1319, 0.12), 2.0); }
}
const tu = T.scenes.find((x) => x.trans === "turtle");
if (tu) for (let k = 0; k < 6; k++) add(S, tu.in + k * 0.08, pop(0.1), 0.1, 0.4 - k * 0.15);
for (const f of T.overlays.filter((o) => o.type === "follow")) { const p = f.press ?? f.at + 1.2; add(S, free(p), pop(0.45), 0.12); add(S, free(p) + 0.05, ding(1760, 0.18), 1.0); }
for (const x of T.sfx || []) {
  const k = KINDS[x.kind]; if (!k) { console.warn("efeito desconhecido:", x.kind); continue; }
  const [fn, dur] = k(x.gain ?? 1), at = x.overVoice ? x.at : free(x.at, Math.min(dur, 0.3));
  if (at - x.at > 0.8) { console.log(`  efeito "${x.kind}" em ${x.at.toFixed(2)}s descartado: cairia em cima de fala (mova a âncora para uma pausa)`); continue; }
  if (Math.abs(at - x.at) > 0.01) console.log(`  efeito "${x.kind}" movido de ${x.at.toFixed(2)}s para ${at.toFixed(2)}s (estava em cima de fala)`);
  add(S, at, fn, dur);
}

function writeWav(file, tr) {
  const buf = Buffer.alloc(44 + LEN * 4);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + LEN * 4, 4); buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(LEN * 4, 40);
  for (let i = 0; i < LEN; i++) for (let ch = 0; ch < 2; ch++) buf.writeInt16LE(Math.round(Math.tanh(tr[ch][i]) * 32000), 44 + i * 4 + ch * 2);
  fs.writeFileSync(file, buf);
}
writeWav(path.join(PROJ, "build", "music.wav"), M);
writeWav(path.join(PROJ, "build", "sfx.wav"), S);
console.log("music.wav + sfx.wav", (LEN / SR).toFixed(2), "s");
