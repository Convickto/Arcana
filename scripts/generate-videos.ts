import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { GoogleGenAI } from '@google/genai';
import { CARD_MAP } from '../src/data/cards';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'public', 'assets', 'videos');
const TMP_DIR = path.join(os.tmpdir(), 'arcana-video-gen');

// HARD LOCK (2027-01-01): Paid Gemini API usage is strictly blocked unless the user
// explicitly says "Quero usar a API paga" AND sets both guards below.
if (
  process.env.ALLOW_PAID_GEMINI_API !== 'true' ||
  !process.argv.includes('--confirm-paid-api')
) {
  console.error(
    '🔒 BLOQUEADO: O uso da API paga do Gemini está congelado por regra do projeto (2027-01-01).\n' +
      '   Só execute este script após autorização explícita ("Quero usar a API paga") com:\n' +
      '   ALLOW_PAID_GEMINI_API=true npx tsx scripts/generate-videos.ts --confirm-paid-api --only ...'
  );
  process.exit(1);
}

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error('Missing GEMINI_API_KEY in environment.');
  process.exit(1);
}

const mediaBetaAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    timeout: 300_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

interface JobSpec {
  id: string;
  mode: 'evo' | 'action';
  fromCardId: string;
  toCardId?: string;
  outFile: string;
  prompt: string;
}

const EVOLUTION_PROMPTS: Record<string, string> = {
  'ignis_001->ignis_003':
    'Use the first image strictly as the exact starting frame and the second image strictly as the exact ending frame. A seamless, continuous 4-second dark-fantasy painterly animated evolution morphing the small basalt ember lizard Ignis into the heavily armored magma reptile Ignis Bastião. Smooth constant motion with no sudden cuts or static frames: glowing molten fissures crack open across its back as dark igneous stone plates grow, thicken, and fuse seamlessly over its shoulders, chest, and legs while its silhouette expands into a sturdy guardian stance. Keep the camera smoothly tracking the transformation, evolving the volcanic ember cavern background continuously from narrow glowing cracks into a dramatic molten stone bastion bathed in warm amber rim lighting, swirling embers, drifting ash, and volumetric heat haze. Zero text, zero UI, zero borders, zero watermarks, fluid cinematic motion.',
  'ignis_001->ignis_004':
    'Use the first image strictly as the exact starting frame and the second image strictly as the exact ending frame. A seamless, continuous 4-second dark-fantasy painterly animated evolution morphing the small basalt ember lizard Ignis into the radiant zenith fire creature Ignis Solarion. Smooth constant motion with no cuts or abrupt jumps: the dormant ember inside its chest ignites brightly, golden solar fire streams across its scales, its anatomy elongates and rises with sleek solar-crested fins and blazing energy arcs as the surrounding volcanic darkness continuously transitions into a blazing solar zenith sky with drifting golden sparks and radiant light shafts. Preserve the painterly fantasy card art style throughout. Zero text, zero UI, zero borders, zero watermarks, fluid cinematic motion.',
  'ignis_002->ignis_009':
    'Use the first image strictly as the exact starting frame and the second image strictly as the exact ending frame. A seamless, continuous 4-second dark-fantasy painterly animated evolution morphing the fierce obsidian-clawed dragon Ignis Draconar into the majestic golden-winged eclipse sovereign Soberano Ignis-Sol. Smooth constant motion with no cuts or pops: incandescent obsidian energy flares across its body as its silhouette rises majestically, colossal radiant golden wings unfold gracefully from its shoulders, molten armor plates refine into regal solar-forged scales, and the volcanic cavern environment smoothly ascends into a dramatic fiery eclipse sky illuminated by glowing golden corona rays and swirling ember particles. Preserve the painterly fantasy card art style throughout. Zero text, zero UI, zero borders, zero watermarks, fluid cinematic motion.',
  'ignis_004->ignis_009':
    'Use the first image strictly as the exact starting frame and the second image strictly as the exact ending frame. A seamless, continuous 4-second dark-fantasy painterly animated evolution morphing the radiant fire creature Ignis Solarion into the supreme golden-winged eclipse sovereign Soberano Ignis-Sol. Smooth constant motion with no cuts or sudden transitions: zenith flames spiral tightly around its crest and torso, expanding into grand solar armor and sweeping majestic golden wings as its stance elevates into sovereign dominance while the bright fiery sky continuously deepens into a monumental cosmic solar eclipse crowned with blazing rim light, drifting embers, and golden ash. Preserve the painterly fantasy card art style throughout. Zero text, zero UI, zero borders, zero watermarks, fluid cinematic motion.',
};

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * Pads a 4:3 card artwork into a 1280x720 16:9 canvas using a blurred matching-color
 * background so the central 960x720 area holds 100% of the original card art with zero distortion.
 */
function prepare16x9Canvas(srcPath: string, outPath: string) {
  const filter = [
    '[0:v]split=2[bg][fg]',
    '[bg]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,gblur=sigma=28,eq=brightness=-0.12:saturation=0.9[bg2]',
    '[fg]scale=960:720:force_original_aspect_ratio=decrease[fg2]',
    '[bg2][fg2]overlay=(W-w)/2:(H-h)/2[out]',
  ].join(';');

  execFileSync(
    'ffmpeg',
    ['-y', '-i', srcPath, '-filter_complex', filter, '-map', '[out]', '-frames:v', '1', '-q:v', '2', outPath],
    { stdio: 'pipe' }
  );
}

function cropTo4x3Mp4(rawMp4: string, outMp4: string) {
  // Verify whether audio stream exists
  const audioProbe = execFileSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', rawMp4],
    { encoding: 'utf8' }
  ).trim();
  const hasAudio = audioProbe.length > 0;

  const args = [
    '-y',
    '-i',
    rawMp4,
    '-vf',
    'crop=ih*4/3:ih:(iw-ih*4/3)/2:0,scale=960:720:flags=lanczos,fps=24',
    '-t',
    '4',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '22',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
  ];

  if (hasAudio) {
    args.push('-c:a', 'aac', '-b:a', '128k', '-shortest');
  } else {
    args.push('-an');
  }
  args.push(outMp4);

  execFileSync('ffmpeg', args, { stdio: 'pipe' });
}

function extractContactSheet(mp4Path: string, sheetPath: string) {
  // 4-frame strip at 0.1s, 1.3s, 2.6s, 3.85s
  const filter = "select='eq(n\\,2)+eq(n\\,32)+eq(n\\,64)+eq(n\\,92)',scale=320:240,tile=4x1";
  execFileSync('ffmpeg', ['-y', '-i', mp4Path, '-vf', filter, '-frames:v', '1', '-q:v', '2', sheetPath], {
    stdio: 'pipe',
  });
}

async function downloadVideoBuffer(interaction: any): Promise<Buffer> {
  const videoPart = interaction.output_video;
  if (videoPart?.data) {
    return Buffer.from(videoPart.data, 'base64');
  }
  if (videoPart?.uri) {
    const parsedUri = new URL(videoPart.uri);
    if (
      parsedUri.protocol !== 'https:' ||
      parsedUri.hostname !== 'generativelanguage.googleapis.com'
    ) {
      throw new Error(`Unexpected video output host: ${parsedUri.origin}`);
    }
    const res = await fetch(parsedUri, {
      headers: { 'x-goog-api-key': apiKey! },
    });
    if (!res.ok) {
      throw new Error(`Video download failed: HTTP ${res.status}`);
    }
    return Buffer.from(await res.arrayBuffer());
  }
  throw new Error(`No output_video returned (status: ${interaction.status ?? 'unknown'})`);
}

function buildEvoJob(fromId: string, toId: string): JobSpec {
  const key = `${fromId}->${toId}`;
  const fromCard = CARD_MAP[fromId];
  const toCard = CARD_MAP[toId];
  if (!fromCard || !toCard) throw new Error(`Invalid card pair: ${key}`);
  const prompt =
    EVOLUTION_PROMPTS[key] ??
    `Use the first image strictly as the exact starting frame and the second image strictly as the exact ending frame. A seamless, continuous 4-second dark-fantasy painterly animated evolution morphing ${fromCard.name} into ${toCard.name}. Smooth constant flow of motion, posture, anatomy, lighting, and surrounding scenery with zero sudden cuts. Zero text, zero UI, zero borders, zero watermarks.`;
  return {
    id: key,
    mode: 'evo',
    fromCardId: fromId,
    toCardId: toId,
    outFile: path.join(OUT_DIR, `${fromId}_para_${toId}.mp4`),
    prompt,
  };
}

function buildActionJob(cardId: string): JobSpec {
  const card = CARD_MAP[cardId];
  if (!card) throw new Error(`Invalid card id: ${cardId}`);
  const prompt =
    card.category === 'spell'
      ? `Animate this dark-fantasy painterly card illustration as a seamless, dynamic 4-second spell cast animation for "${card.name}". Constant cinematic motion, glowing arcane energy surge, flying particles, subtle dramatic camera push-in, rich atmosphere matching the illustration's colors. Zero text, zero UI, zero borders, zero watermarks.`
      : card.category === 'relic'
      ? `Animate this dark-fantasy painterly card illustration as a seamless, dramatic 4-second relic awakening animation for "${card.name}". Magical energy pulses through the artifact with orbiting runes, soft light rays, swirling particles, gentle camera drift, constant fluid motion. Zero text, zero UI, zero borders, zero watermarks.`
      : `Animate this dark-fantasy painterly card illustration as a seamless, visceral 4-second creature attack animation for "${card.name}". Smooth anticipation, dynamic elemental strike toward the viewer, billowing dust/sparks/aura, responsive environment motion, subtle camera impact shake at the climax. Preserve exact character design and painterly style. Zero text, zero UI, zero borders, zero watermarks.`;
  return {
    id: cardId,
    mode: 'action',
    fromCardId: cardId,
    outFile: path.join(OUT_DIR, `${cardId}.mp4`),
    prompt,
  };
}

async function runJob(job: JobSpec) {
  console.log(`\n▶ Generating ${job.id} (${job.mode})...`);
  const started = Date.now();
  const fromCard = CARD_MAP[job.fromCardId];
  if (!fromCard.imagePath) throw new Error(`Missing imagePath for ${job.fromCardId}`);
  const fromAbs = path.join(ROOT, 'public', fromCard.imagePath);
  const startCanvas = path.join(TMP_DIR, `${job.fromCardId}_start.jpg`);
  prepare16x9Canvas(fromAbs, startCanvas);

  const inputBlocks: any[] = [
    {
      type: 'image',
      mime_type: 'image/jpeg',
      data: fs.readFileSync(startCanvas).toString('base64'),
    },
  ];

  if (job.mode === 'evo' && job.toCardId) {
    const toCard = CARD_MAP[job.toCardId];
    if (!toCard.imagePath) throw new Error(`Missing imagePath for ${job.toCardId}`);
    const toAbs = path.join(ROOT, 'public', toCard.imagePath);
    const endCanvas = path.join(TMP_DIR, `${job.toCardId}_end.jpg`);
    prepare16x9Canvas(toAbs, endCanvas);
    inputBlocks.push({
      type: 'image',
      mime_type: 'image/jpeg',
      data: fs.readFileSync(endCanvas).toString('base64'),
    });
  }

  inputBlocks.push({ type: 'text', text: job.prompt });

  const interaction = await mediaBetaAi.interactions.create(
    {
      model: 'gemini-omni-1.2-flash',
      input: inputBlocks,
      background: false,
      store: false,
      stream: false,
      response_format: {
        type: 'video',
        aspect_ratio: '16:9',
        duration: '4s',
        resolution: '720p',
      },
    },
    { timeout: 300_000 }
  );

  const videoBuffer = await downloadVideoBuffer(interaction);
  const rawPath = path.join(TMP_DIR, `${job.id.replace('->', '_para_')}_raw.mp4`);
  fs.writeFileSync(rawPath, videoBuffer);

  cropTo4x3Mp4(rawPath, job.outFile);

  const sheetPath = path.join(TMP_DIR, `${job.id.replace('->', '_para_')}_sheet.jpg`);
  extractContactSheet(job.outFile, sheetPath);

  const stats = fs.statSync(job.outFile);
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`✅ Saved ${path.relative(ROOT, job.outFile)} (${(stats.size / 1024 / 1024).toFixed(2)} MB) in ${elapsed}s`);
  console.log(`   Contact sheet: ${sheetPath}`);
}

async function main() {
  ensureDir(OUT_DIR);
  ensureDir(TMP_DIR);

  const args = process.argv.slice(2);
  const onlyIdx = args.indexOf('--only');
  if (onlyIdx === -1 || !args[onlyIdx + 1]) {
    console.error('Usage: npx tsx scripts/generate-videos.ts --only id1->id2,id3');
    process.exit(1);
  }

  const targets = args[onlyIdx + 1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const target of targets) {
    const job = target.includes('->')
      ? (() => {
          const [fromId, toId] = target.split('->').map((s) => s.trim());
          return buildEvoJob(fromId, toId);
        })()
      : buildActionJob(target);
    await runJob(job);
  }
}

main().catch((err) => {
  console.error('❌ Video generation failed:', err?.message || err);
  if (err?.status) console.error('   HTTP status:', err.status);
  if (err?.error) console.error('   Details:', JSON.stringify(err.error));
  process.exit(1);
});
