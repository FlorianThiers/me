#!/usr/bin/env node
/**
 * Render een *.project.json naar mp4.
 * Windows eerst: argv gaat rechtstreeks naar ffmpeg (geen shell), en --ps1
 * schrijft hetzelfde plan als PowerShell.
 *
 *   node scripts/video/render.mjs project.project.json --out video-projects/film.mp4
 *   node scripts/video/render.mjs project.project.json --dry-run --ps1 video-projects/film.ps1
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { buildRenderPlan, commandsToPowerShell, fontCandidates, joinMedia, quotePowerShell } from '../../lib/video/ffmpegPlan.mjs';
import { FONT_DIRS, FONT_FILES, TEXT_FONTS } from '../../lib/video/fonts.mjs';
import { parseProject } from '../../lib/video/schema.mjs';
import { baseVideoTrack } from '../../lib/video/timeline.mjs';

function parseArgs(argv) {
  const out = { _: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else {
        out[key] = next;
        index += 1;
      }
    } else out._.push(arg);
  }
  return out;
}

function help() {
  return `Gebruik: node scripts/video/render.mjs <project.json> [opties]

Opties:
  --out <bestand.mp4>   uitvoer (standaard video-projects/<titel>.mp4)
  --work <map>          tijdelijke segmenten
  --ps1 <bestand.ps1>   schrijf hetzelfde plan als PowerShell
  --dry-run             toon de commando's, start ffmpeg niet
  --font <ttf>          font voor drawtext
  --ffmpeg <pad>        ffmpeg-binair (of env FFMPEG)

Bronbeelden blijven op de machine. De uitvoer hoort in video-projects/ (gitignored).
`;
}

function slug(title) {
  const value = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return value || 'video';
}

function findFont(explicit) {
  const candidates = [explicit, ...fontCandidates()].filter((item) => typeof item === 'string');
  return candidates.find((file) => fs.existsSync(file)) ?? null;
}

function joinFont(dir, name) {
  const windows = dir.includes('\\') || /^[A-Za-z]:/.test(dir);
  return (windows ? path.win32 : path).join(dir, name);
}

function findFamilyFont(family, explicit) {
  if (family === 'Arial' && explicit && fs.existsSync(explicit)) return explicit;
  const names = FONT_FILES[family] ?? [];
  for (const dir of FONT_DIRS) {
    for (const name of names) {
      const full = joinFont(dir, name);
      if (fs.existsSync(full)) return full;
    }
  }
  return null;
}

function fontMap(explicit) {
  const map = {};
  for (const font of TEXT_FONTS) {
    const file = findFamilyFont(font.family, explicit);
    if (file) map[font.family] = file;
  }
  return map;
}

function ffprobeBin(ffmpeg) {
  if (process.env.FFPROBE) return process.env.FFPROBE;
  if (ffmpeg === 'ffmpeg' || ffmpeg === 'ffmpeg.exe') return 'ffprobe';
  const base = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
  return path.join(path.dirname(ffmpeg), base);
}

function probeHasAudio(ffprobe, file) {
  return new Promise((resolve) => {
    const child = spawn(
      ffprobe,
      ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', file],
      { stdio: ['ignore', 'pipe', 'ignore'] },
    );
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    child.on('error', () => resolve(null));
    child.on('close', (code) => {
      if (code !== 0) resolve(null);
      else resolve(output.trim().length > 0);
    });
  });
}

function runFfmpeg(bin, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: 'inherit' });
    child.on('error', (error) => {
      if (error && error.code === 'ENOENT') {
        reject(new Error(`ffmpeg niet gevonden (${bin}). Zet FFMPEG of plaats ffmpeg op PATH.`));
        return;
      }
      reject(error);
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg stopte met code ${code}`));
    });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args._.length === 0) {
    process.stdout.write(help());
    process.exit(args.help ? 0 : 1);
  }

  const projectPath = path.resolve(args._[0]);
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'project JSON onleesbaar');
    process.exit(1);
  }
  const parsed = parseProject(raw);
  if (!parsed.ok) {
    for (const error of parsed.errors) console.error(error);
    process.exit(1);
  }

  const name = slug(parsed.project.meta.title);
  const outputPath = path.resolve(typeof args.out === 'string' ? args.out : path.join('video-projects', `${name}.mp4`));
  const workDir = path.resolve(
    typeof args.work === 'string' ? args.work : path.join(path.dirname(outputPath), `.work-${path.basename(outputPath, path.extname(outputPath))}`),
  );
  const ffmpeg = typeof args.ffmpeg === 'string' ? args.ffmpeg : process.env.FFMPEG || 'ffmpeg';
  const explicitFont = typeof args.font === 'string' ? args.font : undefined;
  const font = findFont(explicitFont);
  const fonts = fontMap(font ?? explicitFont);

  const audioByClip = new Map();
  if (!args['dry-run']) {
    const base = baseVideoTrack(parsed.project);
    const probe = ffprobeBin(ffmpeg);
    for (const track of parsed.project.tracks) {
      if (track.role === 'music') {
        for (const clip of track.clips) {
          const source = joinMedia(parsed.project.meta.sourceDir, clip.file);
          if (!fs.existsSync(source)) {
            console.error(`Muziek ontbreekt: ${source}`);
            process.exit(1);
          }
        }
        continue;
      }
      if (track.role !== 'video') continue;
      for (const clip of track.clips) {
        const source = joinMedia(parsed.project.meta.sourceDir, clip.file);
        if (!fs.existsSync(source)) {
          console.error(`Bron ontbreekt: ${source}`);
          process.exit(1);
        }
        if (!base || track.id !== base.id) continue;
        const external = typeof clip.audioSrc === 'string' ? clip.audioSrc.trim() : '';
        if (external) {
          const audioSource = joinMedia(parsed.project.meta.sourceDir, external);
          if (!fs.existsSync(audioSource)) {
            console.error(`Audio ontbreekt: ${audioSource}`);
            process.exit(1);
          }
          const has = await probeHasAudio(probe, audioSource);
          audioByClip.set(clip.id, has === null ? true : has);
          continue;
        }
        const has = await probeHasAudio(probe, source);
        audioByClip.set(clip.id, has === null ? true : has);
      }
    }
  }

  const plan = buildRenderPlan(parsed.project, {
    workDir,
    outputPath,
    fontFile: font ?? undefined,
    fontFiles: fonts,
    hasAudio: (clip) => audioByClip.get(clip.id) !== false,
  });
  if (!plan.ok) {
    for (const error of plan.errors) console.error(error);
    process.exit(1);
  }
  for (const warning of plan.warnings) console.error(`waarschuwing: ${warning}`);

  if (typeof args.ps1 === 'string') {
    const ps1Path = path.resolve(args.ps1);
    fs.mkdirSync(path.dirname(ps1Path), { recursive: true });
    fs.writeFileSync(ps1Path, commandsToPowerShell(plan.steps), 'utf8');
    console.error(`PowerShell geschreven: ${ps1Path}`);
  }

  if (args['dry-run']) {
    for (const step of plan.steps) {
      console.log(`# ${step.id}`);
      if (step.concatList) console.log(`# concat ${step.concatPath}`);
      console.log(['ffmpeg', ...step.args.map((part) => quotePowerShell(part))].join(' '));
    }
    console.error(`duur ${plan.duration}s → ${outputPath}`);
    return;
  }

  fs.mkdirSync(workDir, { recursive: true });
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  for (const step of plan.steps) {
    if (step.concatList && step.concatPath) {
      fs.mkdirSync(path.dirname(step.concatPath), { recursive: true });
      fs.writeFileSync(step.concatPath, `${step.concatList}\n`, 'utf8');
    }
    console.error(`→ ${step.id}`);
    await runFfmpeg(ffmpeg, step.args);
  }
  console.error(`klaar: ${outputPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
});
