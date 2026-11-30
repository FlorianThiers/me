import path from 'node:path';
import { clampFade } from './fade.mjs';
import { isTalkKind, isVerticalKind, parseProject } from './schema.mjs';
import { baseVideoTrack, clipDuration, sequencePlacements, talkIntervals } from './timeline.mjs';
import { joinMedia } from './mediaPath.mjs';

export function fmt(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

export function fontCandidates() {
  return [
    process.env.VIDEO_FONT,
    'C:\\Windows\\Fonts\\arial.ttf',
    'C:\\Windows\\Fonts\\segoeui.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
    '/Library/Fonts/Arial.ttf',
    '/System/Library/Fonts/Supplemental/Arial.ttf',
  ].filter((item) => typeof item === 'string' && item.length > 0);
}

export function escapeFilterPath(filePath) {
  return filePath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

export function escapeDrawtext(text) {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, '\u2019')
    .replace(/%/g, '\\%')
    .replace(/\r?\n/g, ' ');
}

function safeId(id) {
  return String(id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'clip';
}

function resolvedColor(project, clip) {
  const global = project.color;
  const local = clip.color && typeof clip.color === 'object' ? clip.color : {};
  return {
    brightness: local.brightness ?? global.brightness ?? 0,
    contrast: local.contrast ?? global.contrast ?? 1,
    saturation: local.saturation ?? global.saturation ?? 1,
    gamma: local.gamma ?? global.gamma ?? 1,
  };
}

function eqFilter(color) {
  return `eq=brightness=${fmt(color.brightness)}:contrast=${fmt(color.contrast)}:saturation=${fmt(color.saturation)}:gamma=${fmt(color.gamma)}`;
}

export function videoFilterChain(project, clip) {
  const { width, height } = project.meta.resolution;
  const grade = eqFilter(resolvedColor(project, clip));
  const tail = `${grade},format=yuv420p,setsar=1,fps=${project.meta.fps.num}/${project.meta.fps.den}`;
  if (isVerticalKind(clip.kind)) {
    return `[0:v]split[a][b];[a]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=40:6,eq=brightness=-0.08[bg];[b]scale=-2:${height}:flags=lanczos[fg];[bg][fg]overlay=(W-w)/2:0,${tail}[v]`;
  }
  return `[0:v]scale=${width}:${height}:flags=lanczos,${tail}[v]`;
}

function audioChain(project, clip, inputLabel, duration, hasAudio) {
  if (!hasAudio || clip.audio?.muted) {
    return `[${inputLabel}]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=0[a]`;
  }
  const target = isTalkKind(clip.kind) ? project.audio.talk : project.audio.bed;
  const parts = ['aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo'];
  if (isTalkKind(clip.kind)) parts.push('highpass=f=80');
  parts.push(`loudnorm=I=${fmt(target.integrated)}:TP=${fmt(target.truePeak)}:LRA=${fmt(target.lra)}`);
  const volume = clip.audio?.volume ?? 1;
  if (volume !== 1) parts.push(`volume=${fmt(volume)}`);
  const fadeIn = clip.audio?.fadeIn ?? 0;
  const fadeOut = clip.audio?.fadeOut ?? 0;
  if (fadeIn > 0) parts.push(`afade=t=in:st=0:d=${fmt(fadeIn)}`);
  if (fadeOut > 0) parts.push(`afade=t=out:st=${fmt(Math.max(0, duration - fadeOut))}:d=${fmt(Math.min(fadeOut, duration))}`);
  return `[${inputLabel}]${parts.join(',')}[a]`;
}

function encodeTail(outputPath, { audio }) {
  const args = ['-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p'];
  if (audio === 'aac') args.push('-c:a', 'aac', '-b:a', '192k');
  else if (audio === 'copy') args.push('-c:a', 'copy');
  else args.push('-an');
  args.push('-movflags', '+faststart', outputPath);
  return args;
}

/**
 * @param {{ project: object, clip: object, sourcePath: string, outputPath: string, hasAudio?: boolean, videoOnly?: boolean }} input
 */
function externalAudioFile(clip) {
  return typeof clip.audioSrc === 'string' && clip.audioSrc.trim() ? clip.audioSrc.trim() : '';
}

export function segmentArgs(input) {
  const duration = clipDuration(input.clip);
  const video = videoFilterChain(input.project, input.clip);
  if (input.videoOnly) {
    return [
      '-y',
      '-ss',
      fmt(input.clip.in),
      '-t',
      fmt(duration),
      '-i',
      input.sourcePath,
      '-filter_complex',
      video,
      '-map',
      '[v]',
      ...encodeTail(input.outputPath, { audio: 'none' }),
    ];
  }
  const hasAudio = input.hasAudio !== false;
  const external = externalAudioFile(input.clip);
  const args = [
    '-y',
    '-ss',
    fmt(input.clip.in),
    '-t',
    fmt(duration),
    '-i',
    input.sourcePath,
  ];
  let audioLabel = '0:a';
  if (external) {
    if (hasAudio) {
      const offset = Number.isFinite(input.clip.audioOffset) ? Math.max(0, input.clip.audioOffset) : 0;
      args.push('-ss', fmt(offset), '-t', fmt(duration), '-i', input.audioPath || external);
    } else {
      args.push('-f', 'lavfi', '-t', fmt(duration), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
    }
    audioLabel = '1:a';
  } else if (!hasAudio) {
    args.push('-f', 'lavfi', '-t', fmt(duration), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
    audioLabel = '1:a';
  }
  const audio = audioChain(input.project, input.clip, audioLabel, duration, hasAudio);
  args.push('-filter_complex', `${video};${audio}`, '-map', '[v]', '-map', '[a]');
  args.push(...encodeTail(input.outputPath, { audio: 'aac' }));
  return args;
}

function fadeFilterPair(duration, fade) {
  const clamped = clampFade(duration, fade);
  if (clamped.in <= 0 && clamped.out <= 0) return null;
  const video = [];
  const audio = [];
  if (clamped.in > 0) {
    video.push(`fade=t=in:st=0:d=${fmt(clamped.in)}:color=black`);
    audio.push(`afade=t=in:st=0:d=${fmt(clamped.in)}`);
  }
  if (clamped.out > 0) {
    const start = Math.max(0, duration - clamped.out);
    const length = Math.min(clamped.out, Math.max(0, duration - start));
    video.push(`fade=t=out:st=${fmt(start)}:d=${fmt(length)}:color=black`);
    audio.push(`afade=t=out:st=${fmt(start)}:d=${fmt(length)}`);
  }
  if (!video.length) return null;
  return { video: video.join(','), audio: audio.join(',') };
}

function concatList(files) {
  return files
    .map((file) => {
      const normalized = file.replace(/\\/g, '/').replace(/'/g, "'\\''");
      return `file '${normalized}'`;
    })
    .join('\n');
}

function activeTransition(transition) {
  if (!transition || transition.type === 'cut' || !(transition.duration > 0)) return null;
  return transition;
}

function assembleArgs(files, placed, outputPath, concatPath, fadePair) {
  const joins = [];
  for (let index = 0; index < placed.items.length - 1; index += 1) {
    joins.push(activeTransition(placed.items[index].transitionOut));
  }
  if (joins.every((join) => join === null)) {
    const list = concatList(files);
    if (!fadePair) {
      return {
        id: 'assemble',
        concatList: list,
        concatPath,
        args: ['-y', '-f', 'concat', '-safe', '0', '-i', concatPath, '-c', 'copy', outputPath],
      };
    }
    return {
      id: 'assemble',
      concatList: list,
      concatPath,
      args: [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        concatPath,
        '-vf',
        fadePair.video,
        '-af',
        fadePair.audio,
        ...encodeTail(outputPath, { audio: 'aac' }),
      ],
    };
  }

  const parts = [];
  let videoLabel = '0:v';
  let audioLabel = '0:a';
  let accumulated = placed.items[0].duration;
  const last = placed.items.length - 1;
  for (let index = 1; index < placed.items.length; index += 1) {
    const join = joins[index - 1];
    const videoOut = index === last ? 'v' : `vx${index}`;
    const audioOut = index === last ? 'a' : `ax${index}`;
    if (join) {
      const offset = Math.max(0, accumulated - join.duration);
      const name = join.type === 'dip-to-black' ? 'fadeblack' : 'fade';
      parts.push(
        `[${videoLabel}][${index}:v]xfade=transition=${name}:duration=${fmt(join.duration)}:offset=${fmt(offset)}[${videoOut}]`,
      );
      parts.push(`[${audioLabel}][${index}:a]acrossfade=d=${fmt(join.duration)}:c1=tri:c2=tri[${audioOut}]`);
      accumulated += placed.items[index].duration - join.duration;
    } else {
      parts.push(`[${videoLabel}][${index}:v]concat=n=2:v=1:a=0[${videoOut}]`);
      parts.push(`[${audioLabel}][${index}:a]concat=n=2:v=0:a=1[${audioOut}]`);
      accumulated += placed.items[index].duration;
    }
    videoLabel = videoOut;
    audioLabel = audioOut;
  }
  let mapVideo = '[v]';
  let mapAudio = '[a]';
  if (fadePair) {
    parts.push(`[v]${fadePair.video}[vf]`);
    parts.push(`[a]${fadePair.audio}[af]`);
    mapVideo = '[vf]';
    mapAudio = '[af]';
  }
  const args = ['-y'];
  for (const file of files) args.push('-i', file);
  args.push('-filter_complex', parts.join(';'), '-map', mapVideo, '-map', mapAudio);
  args.push(...encodeTail(outputPath, { audio: 'aac' }));
  return { id: 'assemble', args };
}

function fontColor(color) {
  if (typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color)) return `0x${color.slice(1)}`;
  return color || 'white';
}

function positionOptions(position) {
  if (position === 'top') return 'x=(w-text_w)/2:y=72';
  if (position === 'center') return 'x=(w-text_w)/2:y=(h-text_h)/2';
  if (position === 'bottom' || position === undefined) return 'x=(w-text_w)/2:y=h-text_h-72';
  const x = position.x ?? 0;
  const y = position.y ?? 0;
  const relative = x >= 0 && x <= 1 && y >= 0 && y <= 1;
  if (relative) return `x=w*${fmt(x)}-text_w/2:y=h*${fmt(y)}-text_h/2`;
  return `x=${fmt(x)}:y=${fmt(y)}`;
}

function alphaOption(item, opacity) {
  const start = item.start;
  const end = item.start + item.duration;
  const fade = Math.min(item.fade ?? 0, Math.max(0, (item.duration - 0.01) / 2));
  if (fade <= 0) return `alpha=${fmt(opacity)}`;
  const expr = [
    `if(lt(t\\,${fmt(start)})\\,0\\,`,
    `if(lt(t\\,${fmt(start + fade)})\\,(t-${fmt(start)})/${fmt(fade)}\\,`,
    `if(lt(t\\,${fmt(end - fade)})\\,1\\,`,
    `if(lt(t\\,${fmt(end)})\\,(${fmt(end)}-t)/${fmt(fade)}\\,0))))`,
  ].join('');
  if (opacity === 1) return `alpha='${expr}'`;
  return `alpha='${fmt(opacity)}*(${expr})'`;
}

function fontOption(item, fontFile, fontFiles) {
  const family = (typeof item.fontFamily === 'string' && item.fontFamily.trim()) || 'Arial';
  const mapped = fontFiles && typeof fontFiles[family] === 'string' ? fontFiles[family] : '';
  if (mapped) return `fontfile='${escapeFilterPath(mapped)}'`;
  if (fontFile && family.toLowerCase() === 'arial') return `fontfile='${escapeFilterPath(fontFile)}'`;
  return `font='${escapeDrawtext(family)}'`;
}

function shadowOption(item) {
  const shadow = item.shadow;
  if (!shadow || shadow.enabled !== true) return '';
  const x = Math.round(Number(shadow.x) || 0);
  const y = Math.round(Number(shadow.y) || 0);
  return `:shadowcolor=${fontColor(shadow.color)}:shadowx=${x}:shadowy=${y}`;
}

function drawtextFilter(item, opacity, fontFile, fontFiles) {
  const enable = `enable='between(t\\,${fmt(item.start)}\\,${fmt(item.start + item.duration)})'`;
  return [
    'drawtext=',
    fontOption(item, fontFile, fontFiles),
    `:text='${escapeDrawtext(item.text)}'`,
    `:fontsize=${fmt(item.fontSize)}`,
    `:fontcolor=${fontColor(item.color)}`,
    `:${positionOptions(item.position)}`,
    shadowOption(item),
    `:${alphaOption(item, opacity)}`,
    `:${enable}`,
  ].join('');
}

function duckExpression(clip, intervals) {
  if (!clip.duckUnderTalk) return null;
  const duck = clip.duckTo ?? 0.25;
  const pieces = [];
  for (const interval of intervals) {
    const start = Math.max(0, interval.start - clip.start);
    const end = Math.min(clip.duration, interval.end - clip.start);
    if (end <= start) continue;
    pieces.push(`between(t\\,${fmt(start)}\\,${fmt(end)})`);
  }
  if (!pieces.length) return null;
  return `volume='if(${pieces.join('+')}\\,${fmt(duck)}\\,1)'`;
}

function musicFilter(clip, intervals) {
  const parts = [
    'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo',
    `volume=${fmt(clip.volume)}`,
  ];
  if (clip.fadeIn > 0) parts.push(`afade=t=in:st=0:d=${fmt(Math.min(clip.fadeIn, clip.duration))}`);
  if (clip.fadeOut > 0) {
    const fade = Math.min(clip.fadeOut, clip.duration);
    parts.push(`afade=t=out:st=${fmt(Math.max(0, clip.duration - fade))}:d=${fmt(fade)}`);
  }
  const duck = duckExpression(clip, intervals);
  if (duck) parts.push(duck);
  if (clip.start > 0) {
    const ms = Math.round(clip.start * 1000);
    parts.push(`adelay=${ms}|${ms}`);
  }
  return parts.join(',');
}

function collectWarnings(project) {
  const warnings = [];
  if (project.color?.lut) warnings.push(`LUT ${project.color.lut} wordt in v1 niet toegepast.`);
  const effects = [...(project.effects ?? [])];
  for (const track of project.tracks) {
    if (track.role !== 'video') continue;
    for (const clip of track.clips) {
      if (clip.color?.lut) warnings.push(`LUT op ${clip.id} wordt in v1 niet toegepast.`);
      if (clip.effects) effects.push(...clip.effects);
    }
  }
  for (const effect of effects) {
    if (effect.enabled === false) continue;
    warnings.push(`Effect "${effect.type}" (${effect.id}) wordt in v1 niet gerenderd.`);
  }
  return warnings;
}

function layerClips(project, base) {
  const layers = [];
  for (const track of project.tracks) {
    if (track.role !== 'video' || track.id === base.id) continue;
    const trackOpacity = track.opacity ?? 1;
    for (const clip of track.clips) {
      const start = clip.start ?? 0;
      const duration = clipDuration(clip);
      layers.push({
        clip,
        start,
        end: start + duration,
        opacity: trackOpacity * (clip.opacity ?? 1),
      });
    }
  }
  layers.sort((a, b) => a.start - b.start);
  return layers;
}

function textItems(project) {
  const items = [];
  const tracks = project.tracks
    .filter((track) => track.role === 'overlay')
    .slice()
    .sort((a, b) => a.z - b.z);
  for (const track of tracks) {
    const trackOpacity = track.opacity ?? 1;
    for (const item of track.items) {
      if (!item.text) continue;
      items.push({ item, opacity: trackOpacity * (item.opacity ?? 1) });
    }
  }
  return items;
}

function musicClips(project) {
  const clips = [];
  for (const track of project.tracks) {
    if (track.role !== 'music') continue;
    clips.push(...track.clips);
  }
  return clips;
}

function finishArgs({ project, picture, layers, layerFiles, texts, music, musicFiles, outputPath, fontFile, fontFiles, fadePair }) {
  const intervals = talkIntervals(project);
  const args = ['-y', '-i', picture];
  for (const file of layerFiles) args.push('-i', file);
  for (let index = 0; index < music.length; index += 1) {
    args.push('-t', fmt(music[index].duration), '-i', musicFiles[index]);
  }

  const parts = [];
  let videoLabel = '0:v';
  layers.forEach((layer, index) => {
    const input = index + 1;
    const local = `lg${index}`;
    const output = texts.length === 0 && index === layers.length - 1 ? 'v' : `lv${index}`;
    parts.push(
      `[${input}:v]setpts=PTS-STARTPTS+${fmt(layer.start)}/TB,format=yuva420p,colorchannelmixer=aa=${fmt(layer.opacity)}[${local}]`,
    );
    parts.push(
      `[${videoLabel}][${local}]overlay=x=(W-w)/2:y=(H-h)/2:enable='between(t\\,${fmt(layer.start)}\\,${fmt(layer.end)})'[${output}]`,
    );
    videoLabel = output;
  });
  texts.forEach((entry, index) => {
    const output = index === texts.length - 1 ? 'v' : `tv${index}`;
    parts.push(`[${videoLabel}]${drawtextFilter(entry.item, entry.opacity, fontFile, fontFiles)}[${output}]`);
    videoLabel = output;
  });

  const musicStart = 1 + layers.length;
  if (music.length) {
    parts.push('[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[pa]');
    const mix = ['[pa]'];
    music.forEach((clip, index) => {
      const label = `m${index}`;
      parts.push(`[${musicStart + index}:a]${musicFilter(clip, intervals)}[${label}]`);
      mix.push(`[${label}]`);
    });
    parts.push(
      `${mix.join('')}amix=inputs=${mix.length}:duration=first:dropout_transition=0:normalize=0[a]`,
    );
  }

  let videoOut = videoLabel;
  let audioOut = music.length ? 'a' : '0:a';
  if (fadePair) {
    parts.push(`[${videoOut === '0:v' ? '0:v' : videoOut}]${fadePair.video}[vf]`);
    parts.push(`[${audioOut === '0:a' ? '0:a' : audioOut}]${fadePair.audio}[af]`);
    videoOut = 'vf';
    audioOut = 'af';
  }

  args.push('-filter_complex', parts.join(';'));
  if (videoOut === '0:v') args.push('-map', '0:v');
  else args.push('-map', `[${videoOut}]`);
  if (audioOut === '0:a') args.push('-map', '0:a');
  else args.push('-map', `[${audioOut}]`);
  args.push(...encodeTail(outputPath, { audio: music.length || fadePair ? 'aac' : 'copy' }));
  return { id: 'finish', args };
}

/**
 * @param {unknown} projectInput
 * @param {{ workDir: string, outputPath: string, fontFile?: string, hasAudio?: (clip: object) => boolean }} options
 */
export function buildRenderPlan(projectInput, options) {
  const parsed = parseProject(projectInput);
  if (!parsed.ok) return parsed;
  const project = parsed.project;
  const base = baseVideoTrack(project);
  if (!base || base.clips.length === 0) {
    return { ok: false, errors: ['Geen clips op de basis-videotrack.'] };
  }
  const placed = sequencePlacements(base, project.transitions);
  for (const item of placed.items) {
    const join = activeTransition(item.transitionOut);
    if (!join) continue;
    const next = placed.items[placed.items.indexOf(item) + 1];
    if (!next) continue;
    if (join.duration >= item.duration || join.duration >= next.duration) {
      return {
        ok: false,
        errors: [`Overgang ${join.id} is langer dan een van de clips.`],
      };
    }
  }

  const workDir = options.workDir;
  const steps = [];
  const segmentFiles = [];
  const extraWarnings = [];
  for (const item of placed.items) {
    const outputPath = path.join(workDir, `seg-${safeId(item.clip.id)}.mp4`);
    segmentFiles.push(outputPath);
    const external = externalAudioFile(item.clip);
    const hasAudio = options.hasAudio ? options.hasAudio(item.clip) : true;
    if (external && options.hasAudio && hasAudio === false) {
      extraWarnings.push(`Geen audiostream in ${external} (${item.clip.id}).`);
    }
    steps.push({
      id: `segment:${item.clip.id}`,
      args: segmentArgs({
        project,
        clip: item.clip,
        sourcePath: joinMedia(project.meta.sourceDir, item.clip.file),
        outputPath,
        hasAudio,
        audioPath: external ? joinMedia(project.meta.sourceDir, external) : undefined,
      }),
    });
  }

  const layers = layerClips(project, base);
  const layerFiles = layers.map((layer) => path.join(workDir, `layer-${safeId(layer.clip.id)}.mp4`));
  layers.forEach((layer, index) => {
    steps.push({
      id: `layer:${layer.clip.id}`,
      args: segmentArgs({
        project,
        clip: layer.clip,
        sourcePath: joinMedia(project.meta.sourceDir, layer.clip.file),
        outputPath: layerFiles[index],
        videoOnly: true,
      }),
    });
  });

  const texts = textItems(project);
  const music = musicClips(project);
  const needsFinish = layers.length > 0 || texts.length > 0 || music.length > 0;
  const fadePair = fadeFilterPair(placed.duration, project.fadeToBlack);
  let picture = segmentFiles[0];

  for (const layer of layers) {
    if (externalAudioFile(layer.clip)) {
      extraWarnings.push(`audioSrc op laagclip ${layer.clip.id} wordt niet gemixt; lagen blijven beeld.`);
    }
  }

  if (segmentFiles.length > 1) {
    picture = needsFinish ? path.join(workDir, 'base.mp4') : options.outputPath;
    steps.push(
      assembleArgs(segmentFiles, placed, picture, path.join(workDir, 'concat.txt'), needsFinish ? null : fadePair),
    );
  } else if (!needsFinish) {
    if (fadePair) {
      steps.push({
        id: 'fade',
        args: [
          '-y',
          '-i',
          picture,
          '-vf',
          fadePair.video,
          '-af',
          fadePair.audio,
          ...encodeTail(options.outputPath, { audio: 'aac' }),
        ],
      });
    } else {
      steps.push({
        id: 'copy',
        args: ['-y', '-i', picture, '-c', 'copy', options.outputPath],
      });
    }
  }

  if (needsFinish) {
    const musicFiles = music.map((clip) => joinMedia(project.meta.sourceDir, clip.file));
    steps.push(
      finishArgs({
        project,
        picture,
        layers,
        layerFiles,
        texts,
        music,
        musicFiles,
        outputPath: options.outputPath,
        fontFile: options.fontFile,
        fontFiles: options.fontFiles,
        fadePair,
      }),
    );
  }

  return {
    ok: true,
    steps,
    warnings: [...collectWarnings(project), ...extraWarnings],
    duration: placed.duration,
    outputPath: options.outputPath,
  };
}

export function quotePowerShell(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

export function commandsToPowerShell(steps) {
  const lines = [
    "$ErrorActionPreference = 'Stop'",
    '# Gegenereerd door scripts/video/render.mjs',
  ];
  for (const step of steps) {
    lines.push(`# ${step.id}`);
    if (step.concatList && step.concatPath) {
      lines.push(`@'`);
      lines.push(step.concatList);
      lines.push(`'@ | Set-Content -LiteralPath ${quotePowerShell(step.concatPath)} -Encoding ascii`);
    }
    const args = step.args.map(quotePowerShell).join(' ');
    lines.push(`& ffmpeg ${args}`);
    lines.push(`if ($LASTEXITCODE -ne 0) { throw ${quotePowerShell(`ffmpeg faalde bij ${step.id}`)} }`);
  }
  return `${lines.join('\n')}\n`;
}

export { joinMedia };
