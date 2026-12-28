// Makes the still pictures for the loading, result and radio screens with Google's image model.
// Usage: node scripts/generate-art.mjs [name ...]   Needs GEMINI_API_KEY in .env. Each picture is a paid request.
// REUSE=1 only compresses pictures that were already made, without a request.
// Raw pictures go to assets-raw/art; the game's compressed copies go to public/assets/art.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const ROOT = new URL('..', import.meta.url).pathname, RAW = `${ROOT}assets-raw/art/`, OUT = `${ROOT}public/assets/art/`;
const REUSE = !!process.env.REUSE;
const MODEL = process.env.MODEL ?? 'gemini-3-pro-image';
const key = readFileSync(`${ROOT}.env`, 'utf8').match(/^\s*GEMINI_API_KEY\s*=\s*["']?([^"'\s]+)/m)?.[1];
if (!key) throw new Error('GEMINI_API_KEY is missing from .env');

const STYLE = 'Cinematic key art for a realistic desert video game. One single continuous scene that fills the whole picture. Muted natural colours, light haze, fine film grain. Painterly realism, crisp detail. No text, no letters, no captions, no logos, no watermark, no flags, no insignia, no border, no split screen.';
const LOOK = `${STYLE} Late afternoon sun from the left, warm golden sand, long violet-blue shadows, pale blue sky with thin streaked clouds.`;
const JOBS = {
  loading: { ratio: '16:9', size: [1920, 1080], quality: 66, prompt: `${LOOK} Wide shot from behind and slightly above a lone sniper lying prone on the crest of a sandy ridge at the right third of the picture, in a ragged ghillie hood and cape of olive and tan cloth strips with camouflage trousers, holding a long bolt-action rifle with a scope that points toward the valley. Far below, a straight desert road crosses the picture with five tiny old rusty pickup trucks in a line, one with a canvas cover, each trailing dust. Low wooden power poles follow the road. The left third is calm open sand and sky, darker and with little detail.` },
  won: { ratio: '16:9', size: [1920, 1080], quality: 64, prompt: `${LOOK} Six rescued aid workers walk together toward the viewer along an empty desert road, unhurt and relieved, some with arms around each other. Three men wear pale grey-white shirts and dark grey trousers, three women wear dusty salmon-pink tunics and cream headscarves. Far behind them stand two abandoned old pickup trucks. The group is in the right half of the picture. The left half is calm sand and hazy sky with little detail. Hopeful mood. No weapons.` },
  lost: { ratio: '16:9', size: [1920, 1080], quality: 70, prompt: `${STYLE} Dusk just after sunset, a dim ember-orange glow along the horizon, cold blue shade over the sand. An unmarked empty desert road runs from the lower right to the horizon, with fresh tyre tracks and a long cloud of settling dust far away. In the right foreground a cream headscarf lies flat on the sand at the roadside, one end lifted by the wind. Nobody is there. The left half is dark, quiet sand and sky with little detail. Sombre mood.` },
  oda: { ratio: '1:1', size: [240, 240], quality: 80, crop: [0.3, 0.12, 0.52], prompt: `${LOOK} Head and shoulders portrait of an invented radio operator in their fifties, short greying hair, weathered kind face, focused eyes, an old military-surplus radio headset with a boom microphone, plain olive work shirt with no badges. Dim plaster room, warm lamp light from the left, dark plain background. The face fills most of the picture and reads clearly at a very small size.` },
  icon: { ratio: '1:1', size: [128, 128], quality: 90, prompt: 'Flat app icon, bold and simple, readable at 16 pixels. One solid cream-coloured silhouette of a kite bird of prey seen from below with wings spread and a forked tail, centred over a thin cream crosshair circle. Solid burnt-orange square background filling the whole picture to the edges. Two colours only, sharp edges, no gradient, no shadow, no text, no rounded corners, no border.' },
};

async function make(name) {
  const j = JOBS[name], t = Date.now(), had = REUSE && readdirSync(RAW).find((f) => f.startsWith(`${name}.`));
  if (had) return save(name, j, readFileSync(RAW + had), t);
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(110_000),
    body: JSON.stringify({ contents: [{ parts: [{ text: j.prompt }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: j.ratio, ...(j.size[0] > 1024 ? { imageSize: '2K' } : {}) } } }),
  });
  const d = await res.json();
  if (!res.ok) throw new Error(`${res.status} ${d.error?.status}: ${(d.error?.message ?? '').replaceAll(key, '<key>').slice(0, 300)}`);
  const part = d.candidates?.[0]?.content?.parts?.find((p) => p.inlineData && !p.thought);
  if (!part) throw new Error(`no picture returned (${d.candidates?.[0]?.finishReason ?? d.promptFeedback?.blockReason})`);
  const raw = Buffer.from(part.inlineData.data, 'base64'); writeFileSync(`${RAW}${name}.${part.inlineData.mimeType.split('/')[1]}`, raw);
  return save(name, j, raw, t);
}

async function save(name, j, raw, t) {
  let src = sharp(raw); // crop: left, top and side of a square, as parts of the width
  if (j.crop) { const { width: w } = await src.metadata(), [x, y, k] = j.crop.map((v) => Math.round(v * w)); src = src.extract({ left: x, top: y, width: k, height: k }); }
  const img = src.resize(...j.size, { fit: 'cover' }), out = await (name === 'icon' ? img.png({ palette: true }) : img.webp({ quality: j.quality })).toBuffer();
  writeFileSync(`${OUT}${name}.${name === 'icon' ? 'png' : 'webp'}`, out);
  return `${(out.length / 1024).toFixed(0)} KB, ${((Date.now() - t) / 1000).toFixed(0)} s`;
}

mkdirSync(RAW, { recursive: true }); mkdirSync(OUT, { recursive: true });
const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(JOBS);
for (const n of names) if (!JOBS[n]) throw new Error(`Unknown picture "${n}". Choose from: ${Object.keys(JOBS).join(', ')}`);
const done = await Promise.allSettled(names.map(make));
done.forEach((r, i) => console.log(names[i], r.status === 'fulfilled' ? r.value : `FAILED ${r.reason.message}`));
if (done.some((r) => r.status === 'rejected')) process.exitCode = 1;
