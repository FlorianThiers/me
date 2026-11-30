import { isPlainObject, newId } from './schema.mjs';
import { baseVideoTrack } from './timeline.mjs';

const TRANSITIONS = new Set(['cut', 'crossfade', 'dip-to-black']);
const ANCHORS = new Set(['top', 'center', 'bottom']);

function fail(errors, path, message) {
  errors.push(`${path}: ${message}`);
}

function finite(value, path, errors, min) {
  if (typeof value !== 'number' || !Number.isFinite(value) || (min !== undefined && value < min)) {
    fail(errors, path, 'moet een geldig getal zijn');
    return false;
  }
  return true;
}

/**
 * @param {unknown} input
 */
export function parseStyle(input) {
  const errors = [];
  if (!isPlainObject(input)) return { ok: false, errors: ['stijl: moet een JSON-object zijn'] };
  const style = structuredClone(input);
  if (typeof style.id !== 'string' || !style.id.trim()) fail(errors, 'id', 'ontbreekt');
  if (typeof style.name !== 'string' || !style.name.trim()) fail(errors, 'name', 'ontbreekt');
  if (!isPlainObject(style.color)) fail(errors, 'color', 'moet een object zijn');
  else {
    for (const key of ['brightness', 'contrast', 'saturation']) {
      finite(style.color[key], `color.${key}`, errors);
    }
    if (style.color.gamma === undefined) style.color.gamma = 1;
    else finite(style.color.gamma, 'color.gamma', errors);
    if (style.color.lut === undefined) style.color.lut = null;
    else if (style.color.lut !== null && typeof style.color.lut !== 'string') {
      fail(errors, 'color.lut', 'moet een pad of null zijn');
    }
  }
  if (!isPlainObject(style.text)) fail(errors, 'text', 'moet een object zijn');
  else {
    if (typeof style.text.fontFamily !== 'string') fail(errors, 'text.fontFamily', 'moet tekst zijn');
    finite(style.text.fontSize, 'text.fontSize', errors, 1);
    if (typeof style.text.color !== 'string') fail(errors, 'text.color', 'moet tekst zijn');
    finite(style.text.fade, 'text.fade', errors, 0);
    if (!ANCHORS.has(style.text.position)) fail(errors, 'text.position', 'moet top, center of bottom zijn');
  }
  if (!isPlainObject(style.transition)) fail(errors, 'transition', 'moet een object zijn');
  else {
    if (!TRANSITIONS.has(style.transition.type)) fail(errors, 'transition.type', 'onbekend type');
    finite(style.transition.duration, 'transition.duration', errors, 0);
    if (style.transition.type === 'cut' && style.transition.duration !== 0) {
      fail(errors, 'transition.duration', 'een cut heeft duur 0');
    }
    if (style.transition.type !== 'cut' && style.transition.duration <= 0) {
      fail(errors, 'transition.duration', 'moet langer dan 0 zijn');
    }
  }
  if (!isPlainObject(style.music)) fail(errors, 'music', 'moet een object zijn');
  else {
    finite(style.music.volume, 'music.volume', errors, 0);
    finite(style.music.fadeIn, 'music.fadeIn', errors, 0);
    finite(style.music.fadeOut, 'music.fadeOut', errors, 0);
    if (typeof style.music.duckUnderTalk !== 'boolean') fail(errors, 'music.duckUnderTalk', 'moet true of false zijn');
    finite(style.music.duckTo, 'music.duckTo', errors, 0);
  }
  if (!isPlainObject(style.audio)) fail(errors, 'audio', 'moet een object zijn');
  else {
    for (const bus of ['talk', 'bed']) {
      const target = style.audio[bus];
      if (!isPlainObject(target)) fail(errors, `audio.${bus}`, 'moet een object zijn');
      else {
        finite(target.integrated, `audio.${bus}.integrated`, errors);
        finite(target.truePeak, `audio.${bus}.truePeak`, errors);
        finite(target.lra, `audio.${bus}.lra`, errors, 0);
      }
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, style };
}

/** Kopieert kleur, loudnorm en defaults. Clips blijven staan. */
export function applyStyle(project, style) {
  const next = structuredClone(project);
  next.styleId = style.id;
  next.color = {
    brightness: style.color.brightness,
    contrast: style.color.contrast,
    saturation: style.color.saturation,
    gamma: style.color.gamma ?? 1,
    lut: style.color.lut ?? null,
  };
  next.audio = structuredClone(style.audio);
  next.defaults = {
    text: { ...style.text },
    transition: { ...style.transition },
    music: { ...style.music },
  };
  return next;
}

/**
 * Zet de standaardovergang uit `defaults` tussen opeenvolgende clips
 * op de basis-track. Andere overgangen blijven staan.
 */
export function applyDefaultTransitions(project) {
  const next = structuredClone(project);
  const base = baseVideoTrack(next);
  const preset = next.defaults?.transition ?? { type: 'cut', duration: 0 };
  if (!base) return next;
  const pairs = new Set();
  for (let index = 0; index < base.clips.length - 1; index += 1) {
    pairs.add(`${base.clips[index].id}\0${base.clips[index + 1].id}`);
  }
  next.transitions = next.transitions.filter(
    (item) => !pairs.has(`${item.fromClipId}\0${item.toClipId}`),
  );
  if (preset.type === 'cut') return next;
  for (let index = 0; index < base.clips.length - 1; index += 1) {
    const from = base.clips[index];
    const to = base.clips[index + 1];
    const limit = Math.min(from.out - from.in, to.out - to.in);
    const duration = Math.min(preset.duration, Math.max(0, limit - 0.05));
    if (duration <= 0) continue;
    next.transitions.push({
      id: newId('tr'),
      type: preset.type,
      duration,
      fromClipId: from.id,
      toClipId: to.id,
    });
  }
  return next;
}
