import { describe, expect, it } from 'vitest';
import { emptyProject } from '../../lib/video/index';
import { addBlock, reorderClip, trimClip } from './edits';

describe('tijdlijn-edits', () => {
  it('trimt in vanaf de oorspronkelijke waarde, niet cumulatief', () => {
    const created = addBlock(emptyProject('trim'), 'video-main');
    if (!created || created.selection.kind !== 'clip') throw new Error('clip');
    const once = trimClip(created.project, 'video-main', created.selection.clipId, 'in', 0, 3, 0.5);
    const twice = trimClip(created.project, 'video-main', created.selection.clipId, 'in', 0, 3, 0.5);
    const clipOf = (project: typeof once) => {
      const track = project.tracks.find((item) => item.id === 'video-main');
      if (track?.role !== 'video') throw new Error('track');
      return track.clips[0];
    };
    expect(clipOf(once)?.in).toBe(0.5);
    expect(clipOf(once)?.out).toBe(3);
    expect(clipOf(twice)?.in).toBe(0.5);
  });

  it('sleept een clip vóór een andere', () => {
    let current = emptyProject('volgorde');
    const first = addBlock(current, 'video-main');
    if (!first || first.selection.kind !== 'clip') throw new Error('eerste');
    current = first.project;
    const second = addBlock(current, 'video-main');
    if (!second || second.selection.kind !== 'clip') throw new Error('tweede');
    current = second.project;
    const moved = reorderClip(current, 'video-main', second.selection.clipId, first.selection.clipId);
    const track = moved.tracks.find((item) => item.id === 'video-main');
    if (track?.role !== 'video') throw new Error('track');
    expect(track.clips.map((clip) => clip.id)).toEqual([second.selection.clipId, first.selection.clipId]);
  });
});
