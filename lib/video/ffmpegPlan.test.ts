import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { blackAmount, clampFade } from './fade.mjs';
import { buildRenderPlan, commandsToPowerShell, joinMedia, segmentArgs } from './ffmpegPlan.mjs';
import { parseProject } from './schema.mjs';
import type { VideoClip, VideoProject } from './types.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function project(): VideoProject {
  const parsed = parseProject(
    JSON.parse(readFileSync(join(root, 'examples/video/sample.project.json'), 'utf8')),
  );
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  return parsed.project;
}

function filterOf(args: string[]): string {
  const index = args.indexOf('-filter_complex');
  return index >= 0 ? (args[index + 1] ?? '') : '';
}

function clip(plan: VideoProject, id: string): VideoClip {
  for (const track of plan.tracks) {
    if (track.role !== 'video') continue;
    const found = track.clips.find((item) => item.id === id);
    if (found) return found;
  }
  throw new Error(id);
}

describe('ffmpeg-segmenten', () => {
  it('bouwt het verticale filter, de liggende schaal en loudnorm per kind', () => {
    const current = project();
    const talk = segmentArgs({
      project: current,
      clip: clip(current, 'c1'),
      sourcePath: 'C:\\Video\\bron\\plein-breed.mp4',
      outputPath: 'C:\\Video\\werk\\seg-c1.mp4',
    });
    expect(talk.slice(0, 6)).toEqual([
      '-y',
      '-ss',
      '2',
      '-t',
      '5',
      '-i',
    ]);
    expect(talk).toContain('C:\\Video\\bron\\plein-breed.mp4');
    const talkFilter = filterOf(talk);
    expect(talkFilter).toContain('scale=1920:1080:flags=lanczos');
    expect(talkFilter).not.toContain('boxblur');
    expect(talkFilter).toContain('eq=brightness=0.02:contrast=1.04:saturation=0.96:gamma=1');
    expect(talkFilter).toContain('format=yuv420p,setsar=1,fps=30000/1001');
    expect(talkFilter).toContain('highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11');
    expect(talk).toContain('libx264');
    expect(talk).toContain('18');
    expect(talk).toContain('192k');

    const bed = segmentArgs({
      project: current,
      clip: clip(current, 'c2'),
      sourcePath: 'C:\\Video\\bron\\gevel-verticaal.mp4',
      outputPath: 'C:\\Video\\werk\\seg-c2.mp4',
    });
    const bedFilter = filterOf(bed);
    expect(bedFilter).toContain(
      'split[a][b];[a]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=40:6,eq=brightness=-0.08[bg];[b]scale=-2:1080:flags=lanczos[fg];[bg][fg]overlay=(W-w)/2:0',
    );
    expect(bedFilter).toContain('eq=brightness=0.04:contrast=1.08:saturation=0.9:gamma=1');
    expect(bedFilter).toContain('loudnorm=I=-32:TP=-9:LRA=11');
    expect(bedFilter).not.toContain('highpass');
  });

  it('houdt Windows-paden heel vanaf Linux', () => {
    expect(joinMedia('C:\\Video\\bron', 'plein-breed.mp4')).toBe('C:\\Video\\bron\\plein-breed.mp4');
  });
});

describe('buildRenderPlan', () => {
  it('zet crossfade, tekst, laag en ducking in het plan', () => {
    const plan = buildRenderPlan(project(), {
      workDir: 'C:\\Video\\werk',
      outputPath: 'C:\\Video\\uit.mp4',
      fontFile: 'C:\\Windows\\Fonts\\arial.ttf',
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.duration).toBeCloseTo(9.1, 5);
    expect(plan.warnings).toEqual([]);
    const assemble = plan.steps.find((step) => step.id === 'assemble');
    expect(assemble).toBeTruthy();
    const graph = filterOf(assemble?.args ?? []);
    expect(graph).toContain('xfade=transition=fade:duration=0.4:offset=4.6');
    expect(graph).toContain('acrossfade=d=0.4');

    const finish = plan.steps.find((step) => step.id === 'finish');
    const finishGraph = filterOf(finish?.args ?? []);
    expect(finishGraph).toContain("text='ochtend op het plein'");
    expect(finishGraph).toContain("text='voorbeeld'");
    expect(finishGraph).toContain('fontfile=\'C\\:/Windows/Fonts/arial.ttf\'');
    expect(finishGraph).toContain('overlay=x=(W-w)/2:y=(H-h)/2');
    expect(finishGraph).toContain('between(t\\,0\\,5)');
    expect(finishGraph).toContain('afade=t=in:st=0:d=1.2');
    expect(finishGraph).toContain('afade=t=out:st=10.2:d=1.8');
    expect(finishGraph).toContain('amix=inputs=2:duration=first:dropout_transition=0:normalize=0');

    const layer = plan.steps.find((step) => step.id === 'layer:c3');
    expect(layer?.args).toContain('-an');
    expect(layer?.args).not.toContain('loudnorm');

    const script = commandsToPowerShell(plan.steps);
    expect(script).toContain("$ErrorActionPreference = 'Stop'");
    expect(script).toContain('& ffmpeg ');
    expect(script).toContain('uit.mp4');
  });

  it('gebruikt de concat-demuxer als elke naad een cut is', () => {
    const current = project();
    current.transitions = [];
    const plan = buildRenderPlan(current, {
      workDir: '/tmp/werk',
      outputPath: '/tmp/uit.mp4',
      fontFile: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const assemble = plan.steps.find((step) => step.id === 'assemble');
    expect(assemble?.args.slice(0, 5)).toEqual(['-y', '-f', 'concat', '-safe', '0']);
    expect(assemble?.concatList).toContain("file '");
  });

  it('weigert een project zonder clips', () => {
    const current = project();
    const video = current.tracks.find((track) => track.id === 'video-main');
    if (video?.role === 'video') video.clips = [];
    const plan = buildRenderPlan(current, { workDir: '/tmp/w', outputPath: '/tmp/o.mp4' });
    expect(plan.ok).toBe(false);
  });

  it('dempt een clip en laat het volumeveld staan', () => {
    const current = project();
    const talk = clip(current, 'c1');
    talk.audio = { ...talk.audio, volume: 0.4, muted: true };
    const plan = buildRenderPlan(current, {
      workDir: '/tmp/werk',
      outputPath: '/tmp/uit.mp4',
      fontFile: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const segment = plan.steps.find((step) => step.id === 'segment:c1');
    const filter = filterOf(segment?.args ?? []);
    expect(filter).toContain('volume=0');
    expect(filter).not.toContain('loudnorm');
    expect(talk.audio.volume).toBe(0.4);
    expect(talk.audio.muted).toBe(true);
  });

  it('gebruikt audioSrc met offset in plaats van de clipaudio', () => {
    const current = project();
    const talk = clip(current, 'c1');
    talk.audioSrc = 'mic/0135.aac';
    talk.audioOffset = 1.25;
    const plan = buildRenderPlan(current, {
      workDir: 'C:\\Video\\werk',
      outputPath: 'C:\\Video\\uit.mp4',
      fontFile: 'C:\\Windows\\Fonts\\arial.ttf',
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const segment = plan.steps.find((step) => step.id === 'segment:c1');
    const args = segment?.args ?? [];
    expect(args).toContain('C:\\Video\\bron\\mic\\0135.aac');
    const offsets = args.flatMap((arg, index) => (arg === '-ss' ? [args[index + 1]] : []));
    expect(offsets).toEqual(['2', '1.25']);
    expect(filterOf(args)).toContain('[1:a]');
    expect(filterOf(args)).not.toContain('[0:a]');
  });

  it('zet schaduw en een fontconfig-lettertype in drawtext', () => {
    const current = project();
    for (const track of current.tracks) {
      if (track.role !== 'overlay') continue;
      const item = track.items[0];
      if (!item) continue;
      if (item.id === 'o1') {
        item.shadow = { enabled: true, color: '#000000', blur: 6, x: 3, y: 4 };
      }
      if (item.id === 'o2') item.fontFamily = 'Georgia';
    }
    const plan = buildRenderPlan(current, {
      workDir: '/tmp/werk',
      outputPath: '/tmp/uit.mp4',
      fontFile: 'C:\\Windows\\Fonts\\arial.ttf',
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const graph = filterOf(plan.steps.find((step) => step.id === 'finish')?.args ?? []);
    expect(graph).toContain('shadowcolor=0x000000:shadowx=3:shadowy=4');
    expect(graph).toContain("font='Georgia'");
    expect(graph).toContain("fontfile='C\\:/Windows/Fonts/arial.ttf'");
  });

  it('laat beeld en geluid naar zwart faden', () => {
    const current = project();
    current.fadeToBlack = { in: 0.5, out: 1 };
    const plan = buildRenderPlan(current, {
      workDir: '/tmp/werk',
      outputPath: '/tmp/uit.mp4',
      fontFile: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const graph = filterOf(plan.steps.find((step) => step.id === 'finish')?.args ?? []);
    expect(graph).toContain('fade=t=in:st=0:d=0.5:color=black');
    expect(graph).toContain('fade=t=out:st=8.1:d=1:color=black');
    expect(graph).toContain('afade=t=in:st=0:d=0.5');
    expect(graph).toContain('afade=t=out:st=8.1:d=1');
    expect(clampFade(9.1, { in: 0.5, out: 1 })).toEqual({ in: 0.5, out: 1 });
    expect(blackAmount(0, 9.1, current.fadeToBlack)).toBe(1);
    expect(blackAmount(0.5, 9.1, current.fadeToBlack)).toBe(0);
    expect(blackAmount(9.1, 9.1, current.fadeToBlack)).toBe(1);
  });
});
