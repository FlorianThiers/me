/** Tijdlijn: aaneengesloten basis-track, lagen met eigen start. */

export function clipDuration(clip) {
  return clip.out - clip.in;
}

export function videoTracks(project) {
  return project.tracks.filter((track) => track.role === 'video');
}

/** Laagste z wint; bij gelijke z de eerste in de lijst. */
export function baseVideoTrack(project) {
  const tracks = videoTracks(project);
  if (!tracks.length) return null;
  let best = tracks[0];
  for (let index = 1; index < tracks.length; index += 1) {
    if (tracks[index].z < best.z) best = tracks[index];
  }
  return best;
}

export function isBaseVideoTrack(project, trackId) {
  const base = baseVideoTrack(project);
  return base !== null && base.id === trackId;
}

export function findTransition(transitions, fromId, toId) {
  return transitions.find((item) => item.fromClipId === fromId && item.toClipId === toId) ?? null;
}

export function sequencePlacements(track, transitions) {
  const items = [];
  let cursor = 0;
  for (let index = 0; index < track.clips.length; index += 1) {
    const clip = track.clips[index];
    const duration = clipDuration(clip);
    const next = track.clips[index + 1];
    const transitionOut = next ? findTransition(transitions, clip.id, next.id) : null;
    items.push({ clip, start: cursor, duration, transitionOut });
    const overlap =
      transitionOut && transitionOut.type !== 'cut' && transitionOut.duration > 0
        ? transitionOut.duration
        : 0;
    cursor += duration - overlap;
  }
  return { items, duration: cursor };
}

export function talkIntervals(project) {
  const base = baseVideoTrack(project);
  if (!base) return [];
  const { items } = sequencePlacements(base, project.transitions ?? []);
  return items
    .filter((item) => item.clip.kind === 'talk' || item.clip.kind === 'vtalk')
    .map((item) => ({
      start: item.start,
      end: item.start + item.duration,
      clipId: item.clip.id,
    }));
}

export function projectDuration(project) {
  let duration = 0;
  const base = baseVideoTrack(project);
  if (base) duration = Math.max(duration, sequencePlacements(base, project.transitions ?? []).duration);
  for (const track of project.tracks) {
    if (track.role === 'video' && (!base || track.id !== base.id)) {
      for (const clip of track.clips) {
        duration = Math.max(duration, (clip.start ?? 0) + clipDuration(clip));
      }
    } else if (track.role === 'overlay') {
      for (const item of track.items) duration = Math.max(duration, item.start + item.duration);
    } else if (track.role === 'music') {
      for (const clip of track.clips) duration = Math.max(duration, clip.start + clip.duration);
    }
  }
  return duration;
}
