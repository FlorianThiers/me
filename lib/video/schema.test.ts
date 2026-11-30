import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { applyStyle, parseStyle } from './style.mjs';
import { parseProject } from './schema.mjs';
import { projectDuration, sequencePlacements } from './timeline.mjs';
import type { VideoProject } from './types.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function readJson(relative: string): unknown {
  return JSON.parse(readFileSync(join(root, relative), 'utf8'));
}

function sample(): VideoProject {
  const parsed = parseProject(readJson('examples/video/sample.project.json'));
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  return parsed.project;
}

describe('parseProject', () => {
  it('aanvaardt het fictieve voorbeeld', () => {
    const project = sample();
    expect(project.schemaVersion).toBe(2);
    expect(project.fadeToBlack).toEqual({ in: 0, out: 0 });
    expect(project.markers).toEqual([]);
    const baseClip = project.tracks.find((track) => track.id === 'video-main');
    if (baseClip?.role !== 'video') throw new Error('basis-track');
    expect(baseClip.clips[0]?.audio).toMatchObject({ volume: 1, muted: false, fadeIn: 0.05 });
    expect(baseClip.clips[0]?.note).toBe('opening, ooghoogte');
    expect(project.meta.fps).toEqual({ num: 30000, den: 1001 });
    expect(project.meta.resolution).toEqual({ width: 1920, height: 1080 });
    expect(project.tracks.filter((track) => track.role === 'video')).toHaveLength(2);
    const base = project.tracks.find((track) => track.id === 'video-main');
    if (base?.role !== 'video') throw new Error('basis-track');
    expect(sequencePlacements(base, project.transitions).duration).toBeCloseTo(9.1, 5);
    expect(projectDuration(project)).toBeCloseTo(12, 5);
  });

  it('bewaart onbekende velden zodat het schema kan meegroeien', () => {
    const raw = readJson('examples/video/sample.project.json') as Record<string, unknown>;
    raw.botNote = 'houd dit';
    const parsed = parseProject(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect((parsed.project as VideoProject & { botNote?: string }).botNote).toBe('houd dit');
  });

  it('normaliseert fps-tekst en een vlakke clips/overlays/music-vorm', () => {
    const parsed = parseProject({
      schemaVersion: 1,
      meta: {
        title: 'Vlak',
        resolution: { width: 1920, height: 1080 },
        fps: '30000/1001',
        sourceDir: '',
        proxyDir: '',
      },
      color: { brightness: 0, contrast: 1, saturation: 1 },
      audio: {
        talk: { integrated: -16, truePeak: -1.5, lra: 11 },
        bed: { integrated: -32, truePeak: -9, lra: 11 },
      },
      clips: [{ id: 'a', file: 'a.mp4', in: 0, out: 1, kind: 'talk' }],
      overlays: [
        {
          id: 'o',
          text: 'hoi',
          start: 0,
          duration: 2,
          position: 'bottom',
          fontSize: 40,
          color: '#ffffff',
          fade: 0.2,
        },
      ],
      music: [
        {
          id: 'm',
          file: 'm.wav',
          start: 0,
          duration: 4,
          volume: 0.2,
          fadeIn: 0,
          fadeOut: 0,
          duckUnderTalk: false,
        },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.project.meta.fps).toEqual({ num: 30000, den: 1001 });
    expect(parsed.project.color.gamma).toBe(1);
    expect(parsed.project.tracks.map((track) => track.role)).toEqual(['video', 'overlay', 'music']);
    expect('clips' in parsed.project).toBe(false);
    const video = parsed.project.tracks[0];
    if (video.role !== 'video') throw new Error('video');
    const placed = sequencePlacements(video, parsed.project.transitions);
    expect(placed.duration).toBe(1);
  });

  it('weigert een verkeerde kind, een te korte out en schemaVersion 3', () => {
    const base = readJson('examples/video/sample.project.json') as {
      schemaVersion: number;
      tracks: Array<{ role: string; clips?: Array<{ kind?: string; out?: number }> }>;
    };
    const badKind = structuredClone(base);
    const video = badKind.tracks.find((track) => track.role === 'video');
    if (!video?.clips?.[0]) throw new Error('clip');
    video.clips[0].kind = 'intro';
    expect(parseProject(badKind).ok).toBe(false);

    const badRange = structuredClone(base);
    const videoAgain = badRange.tracks.find((track) => track.role === 'video');
    if (!videoAgain?.clips?.[0]) throw new Error('clip');
    videoAgain.clips[0].out = 2;
    const range = parseProject(badRange);
    expect(range.ok).toBe(false);
    if (!range.ok) expect(range.errors.some((error) => error.includes('out'))).toBe(true);

    const badVersion = structuredClone(base);
    badVersion.schemaVersion = 3;
    expect(parseProject(badVersion).ok).toBe(false);

    const versionTwo = structuredClone(base);
    versionTwo.schemaVersion = 2;
    expect(parseProject(versionTwo).ok).toBe(true);
  });

  it('migreert ⚑-regels naar markeringen en laat het volume staan', () => {
    const raw = readJson('examples/video/sample.project.json') as {
      schemaVersion: number;
      tracks: Array<{ id: string; role: string; clips?: Array<{ note?: string; audio?: { volume: number; fadeIn: number; fadeOut: number } }> }>;
    };
    raw.schemaVersion = 1;
    const video = raw.tracks.find((track) => track.id === 'video-main');
    const clip = video?.clips?.[0];
    if (!clip) throw new Error('clip');
    clip.note = 'opening\n⚑ 3.2 mooi #ff8800\n⚑ 1.5 in de clip\n⚑ zonder tijd\nslot';
    clip.audio = { volume: 0.4, fadeIn: 0.05, fadeOut: 0.1 };

    const parsed = parseProject(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.project.schemaVersion).toBe(2);
    const migrated = parsed.project.tracks.find((track) => track.id === 'video-main');
    if (migrated?.role !== 'video') throw new Error('video');
    expect(migrated.clips[0]?.audio).toEqual({ volume: 0.4, fadeIn: 0.05, fadeOut: 0.1, muted: false });
    expect(migrated.clips[0]?.note).toBe('opening\nslot');
    expect(migrated.clips[0]?.markers).toEqual([
      { t: 3.2, label: 'mooi', color: '#ff8800' },
      { t: 3.5, label: 'in de clip' },
      { t: 2, label: 'zonder tijd' },
    ]);

    const again = parseProject(parsed.project);
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    const twice = again.project.tracks.find((track) => track.id === 'video-main');
    if (twice?.role !== 'video') throw new Error('video');
    expect(twice.clips[0]?.markers).toEqual(migrated.clips[0]?.markers);
    expect(twice.clips[0]?.note).toBe('opening\nslot');
  });

  it('aanvaardt audioSrc, schaduw en fade op schema 2', () => {
    const raw = readJson('examples/video/sample.project.json') as {
      schemaVersion: number;
      fadeToBlack?: { in: number; out: number };
      markers?: Array<{ t: number; label: string }>;
      tracks: Array<{
        role: string;
        clips?: Array<{ audioSrc?: string; audioOffset?: number }>;
        items?: Array<{ shadow?: { enabled: boolean; color: string; blur: number; x: number; y: number }; fontFamily?: string }>;
      }>;
    };
    raw.schemaVersion = 2;
    raw.fadeToBlack = { in: 0.5, out: 0.8 };
    raw.markers = [{ t: 1, label: 'start' }];
    const video = raw.tracks.find((track) => track.role === 'video');
    if (video?.clips?.[0]) {
      video.clips[0].audioSrc = 'mic/0135.aac';
      video.clips[0].audioOffset = 1.25;
    }
    const overlay = raw.tracks.find((track) => track.role === 'overlay');
    if (overlay?.items?.[0]) {
      overlay.items[0].fontFamily = 'Georgia';
      overlay.items[0].shadow = { enabled: true, color: '#000000', blur: 6, x: 2, y: 3 };
    }
    const parsed = parseProject(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.project.fadeToBlack).toEqual({ in: 0.5, out: 0.8 });
    expect(parsed.project.markers).toEqual([{ t: 1, label: 'start' }]);
    const clip = parsed.project.tracks.find((track) => track.role === 'video');
    if (clip?.role !== 'video') throw new Error('video');
    expect(clip.clips[0]?.audioSrc).toBe('mic/0135.aac');
    expect(clip.clips[0]?.audioOffset).toBe(1.25);
  });
});

describe('stijl', () => {
  it('leest de neutrale preset en kopieert die op het project', () => {
    const style = parseStyle(readJson('examples/video/styles/neutral.style.json'));
    expect(style.ok).toBe(true);
    if (!style.ok) return;
    const next = applyStyle(sample(), style.style);
    expect(next.styleId).toBe('neutral');
    expect(next.color.brightness).toBe(0);
    expect(next.audio.talk.integrated).toBe(-16);
    expect(next.defaults?.transition).toEqual({ type: 'crossfade', duration: 0.4 });
    const video = next.tracks.find((track) => track.id === 'video-main');
    expect(video?.role).toBe('video');
    if (video?.role === 'video') expect(video.clips.map((clip) => clip.id)).toEqual(['c1', 'c2']);
    expect(parseProject(next).ok).toBe(true);
  });
});
