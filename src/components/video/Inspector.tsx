import { useState } from 'react';
import { findTransition, isBaseVideoTrack, newId, sequencePlacements, TEXT_FONTS } from '../../../lib/video/index';
import type { Effect, Marker, TextShadow, TransitionType, VideoClip, VideoProject } from '../../../lib/video/types';
import {
  patchClip,
  patchFadeToBlack,
  patchGlobalColor,
  patchLoudnorm,
  patchMusic,
  patchOverlay,
  patchProjectMarkers,
  removeSelection,
  setClipEffects,
  setGlobalEffects,
  setOutgoingTransition,
  type Selection,
} from '../../video/edits';
import { KIND_LABEL, STUDIO } from '../../video/studio';

interface InspectorProps {
  project: VideoProject;
  selection: Selection | null;
  playhead: number | null;
  onProject: (project: VideoProject) => void;
  onSelection: (selection: Selection | null) => void;
}

const SHADOW_ON: TextShadow = { enabled: true, color: '#000000', blur: 4, x: 2, y: 2 };

export function Inspector({ project, selection, playhead, onProject, onSelection }: InspectorProps) {
  return (
    <aside className="flex min-h-0 flex-col overflow-y-auto border-l" style={{ borderColor: STUDIO.line, background: STUDIO.surface }}>
      <div className="space-y-4 p-3 text-sm" style={{ color: STUDIO.text }}>
        <SelectionFields project={project} selection={selection} playhead={playhead} onProject={onProject} onSelection={onSelection} />
        <section className="space-y-2 border-t pt-3" style={{ borderColor: STUDIO.line }}>
          <h2 className="text-xs uppercase tracking-wide" style={{ color: STUDIO.muted }}>Globale kleur</h2>
          <NumberField label="brightness" value={project.color.brightness} step={0.01} onChange={(value) => onProject(patchGlobalColor(project, { brightness: value }))} />
          <NumberField label="contrast" value={project.color.contrast} step={0.01} onChange={(value) => onProject(patchGlobalColor(project, { contrast: value }))} />
          <NumberField label="saturation" value={project.color.saturation} step={0.01} onChange={(value) => onProject(patchGlobalColor(project, { saturation: value }))} />
          <NumberField label="gamma" value={project.color.gamma} step={0.01} onChange={(value) => onProject(patchGlobalColor(project, { gamma: value }))} />
          <TextField label="LUT (nog niet gerenderd)" value={project.color.lut ?? ''} onChange={(value) => onProject(patchGlobalColor(project, { lut: value || null }))} />
        </section>
        <section className="space-y-2 border-t pt-3" style={{ borderColor: STUDIO.line }}>
          <h2 className="text-xs uppercase tracking-wide" style={{ color: STUDIO.muted }}>Fade naar zwart</h2>
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="begin (s)" value={project.fadeToBlack.in} step={0.1} min={0} onChange={(value) => onProject(patchFadeToBlack(project, { in: value }))} />
            <NumberField label="einde (s)" value={project.fadeToBlack.out} step={0.1} min={0} onChange={(value) => onProject(patchFadeToBlack(project, { out: value }))} />
          </div>
          <p className="text-[11px]" style={{ color: STUDIO.muted }}>Beeld en geluid faden mee. 0 zet die kant uit.</p>
        </section>
        <MarkerEditor
          title="Tijdlijnmarkeringen"
          markers={project.markers}
          addAt={playhead ?? 0}
          onChange={(markers) => onProject(patchProjectMarkers(project, markers))}
        />
        <section className="space-y-2 border-t pt-3" style={{ borderColor: STUDIO.line }}>
          <h2 className="text-xs uppercase tracking-wide" style={{ color: STUDIO.muted }}>Loudnorm</h2>
          <LoudnessFields label="talk" target={project.audio.talk} onChange={(patch) => onProject(patchLoudnorm(project, 'talk', patch))} />
          <LoudnessFields label="bed" target={project.audio.bed} onChange={(patch) => onProject(patchLoudnorm(project, 'bed', patch))} />
        </section>
        <EffectList
          effects={project.effects}
          onChange={(effects) => onProject(setGlobalEffects(project, effects))}
          title="Globale effecten"
        />
      </div>
    </aside>
  );
}

function SelectionFields({ project, selection, playhead, onProject, onSelection }: InspectorProps) {
  if (!selection) {
    return <p style={{ color: STUDIO.muted }}>Kies een blok op de tijdlijn. Delete verwijdert het.</p>;
  }
  switch (selection.kind) {
    case 'clip':
      return <ClipFields project={project} selection={selection} playhead={playhead} onProject={onProject} onSelection={onSelection} />;
    case 'overlay':
      return <OverlayFields project={project} selection={selection} playhead={playhead} onProject={onProject} onSelection={onSelection} />;
    case 'music':
      return <MusicFields project={project} selection={selection} playhead={playhead} onProject={onProject} onSelection={onSelection} />;
    default: {
      const never: never = selection;
      return never;
    }
  }
}

function ClipFields({ project, selection, playhead, onProject, onSelection }: InspectorProps) {
  if (!selection || selection.kind !== 'clip') return null;
  const track = project.tracks.find((item) => item.id === selection.trackId);
  const clip = track?.role === 'video' ? track.clips.find((item) => item.id === selection.clipId) : undefined;
  if (!track || track.role !== 'video' || !clip) return <p>Clip niet gevonden.</p>;
  const base = isBaseVideoTrack(project, track.id);
  const index = track.clips.findIndex((item) => item.id === clip.id);
  const next = track.clips[index + 1];
  const transition = next ? findTransition(project.transitions, clip.id, next.id) : null;
  const ownColor = clip.color != null;

  return (
    <div className="space-y-2">
      <Header title={clip.file} onRemove={() => { onProject(removeSelection(project, selection)); onSelection(null); }} />
      <TextField label="bestand" value={clip.file} onChange={(file) => onProject(patchClip(project, track.id, clip.id, { file }))} />
      <label className="block text-xs" style={{ color: STUDIO.muted }}>
        kind
        <select
          className={fieldClass}
          value={clip.kind}
          onChange={(event) => {
            const kind = event.target.value;
            if (kind === 'talk' || kind === 'bed' || kind === 'vtalk' || kind === 'vbed') {
              onProject(patchClip(project, track.id, clip.id, { kind }));
            }
          }}
        >
          {(Object.keys(KIND_LABEL) as Array<keyof typeof KIND_LABEL>).map((kind) => (
            <option key={kind} value={kind}>{KIND_LABEL[kind]}</option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="in (s)" value={clip.in} step={0.1} min={0} onChange={(value) => onProject(patchClip(project, track.id, clip.id, { in: value }))} />
        <NumberField label="out (s)" value={clip.out} step={0.1} min={0} onChange={(value) => onProject(patchClip(project, track.id, clip.id, { out: value }))} />
      </div>
      {!base && (
        <NumberField label="start op tijdlijn" value={clip.start ?? 0} step={0.1} min={0} onChange={(start) => onProject(patchClip(project, track.id, clip.id, { start }))} />
      )}
      <NumberField label="opacity" value={clip.opacity ?? 1} step={0.05} min={0} max={1} onChange={(opacity) => onProject(patchClip(project, track.id, clip.id, { opacity }))} />
      <TextField label="notitie" value={clip.note ?? ''} onChange={(note) => onProject(patchClip(project, track.id, clip.id, { note }))} />
      <div className="grid grid-cols-3 gap-2">
        <NumberField label="volume" value={clip.audio.volume} step={0.05} min={0} onChange={(volume) => onProject(patchClip(project, track.id, clip.id, { audio: { volume } }))} />
        <NumberField label="fade in" value={clip.audio.fadeIn} step={0.05} min={0} onChange={(fadeIn) => onProject(patchClip(project, track.id, clip.id, { audio: { fadeIn } }))} />
        <NumberField label="fade out" value={clip.audio.fadeOut} step={0.05} min={0} onChange={(fadeOut) => onProject(patchClip(project, track.id, clip.id, { audio: { fadeOut } }))} />
      </div>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="border px-2 py-1 text-xs"
          style={{ borderColor: clip.audio.muted ? STUDIO.accent : STUDIO.line, color: clip.audio.muted ? STUDIO.accent : STUDIO.text }}
          onClick={() => onProject(patchClip(project, track.id, clip.id, { audio: { muted: !clip.audio.muted } }))}
        >
          {clip.audio.muted ? 'Geluid aan' : 'Mute'}
        </button>
        <span className="text-[11px]" style={{ color: STUDIO.muted }}>volume {clip.audio.volume} blijft staan</span>
      </div>
      <TextField
        label="apart audiobestand"
        value={clip.audioSrc ?? ''}
        onChange={(audioSrc) => onProject(patchClip(project, track.id, clip.id, { audioSrc }))}
      />
      <NumberField
        label="audio-offset (s)"
        value={clip.audioOffset ?? 0}
        step={0.05}
        min={0}
        onChange={(audioOffset) => onProject(patchClip(project, track.id, clip.id, { audioOffset }))}
      />
      <p className="text-[11px]" style={{ color: STUDIO.muted }}>
        Leeg veld: de audio van de clip zelf. Een pad vervangt die, vanaf de offset.
      </p>
      <MarkerEditor
        title="Markeringen op deze clip"
        markers={clip.markers}
        addAt={clipMarkerTime(project, track.id, clip, playhead)}
        onChange={(markers) => onProject(patchClip(project, track.id, clip.id, { markers }))}
      />
      <label className="flex items-center gap-2 text-xs" style={{ color: STUDIO.muted }}>
        <input
          type="checkbox"
          checked={ownColor}
          onChange={(event) => {
            onProject(patchClip(project, track.id, clip.id, {
              color: event.target.checked
                ? { brightness: project.color.brightness, contrast: project.color.contrast, saturation: project.color.saturation, gamma: project.color.gamma }
                : null,
            }));
          }}
        />
        eigen kleur
      </label>
      {ownColor && clip.color && (
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="brightness" value={clip.color.brightness ?? project.color.brightness} step={0.01} onChange={(brightness) => onProject(patchClip(project, track.id, clip.id, { color: { ...clip.color, brightness } }))} />
          <NumberField label="contrast" value={clip.color.contrast ?? project.color.contrast} step={0.01} onChange={(contrast) => onProject(patchClip(project, track.id, clip.id, { color: { ...clip.color, contrast } }))} />
          <NumberField label="saturation" value={clip.color.saturation ?? project.color.saturation} step={0.01} onChange={(saturation) => onProject(patchClip(project, track.id, clip.id, { color: { ...clip.color, saturation } }))} />
          <NumberField label="gamma" value={clip.color.gamma ?? project.color.gamma} step={0.01} onChange={(gamma) => onProject(patchClip(project, track.id, clip.id, { color: { ...clip.color, gamma } }))} />
        </div>
      )}
      {base && next && (
        <TransitionFields
          type={transition?.type ?? 'cut'}
          duration={transition?.duration ?? project.defaults?.transition.duration ?? 0.4}
          onChange={(type, duration) => onProject(setOutgoingTransition(project, clip.id, next.id, type, duration))}
        />
      )}
      <EffectList
        effects={clip.effects ?? []}
        title="Effecten op deze clip"
        onChange={(effects) => onProject(setClipEffects(project, track.id, clip.id, effects))}
      />
    </div>
  );
}

function OverlayFields({ project, selection, onProject, onSelection }: InspectorProps) {
  if (!selection || selection.kind !== 'overlay') return null;
  const track = project.tracks.find((item) => item.id === selection.trackId);
  const item = track?.role === 'overlay' ? track.items.find((entry) => entry.id === selection.itemId) : undefined;
  if (!track || track.role !== 'overlay' || !item) return <p>Tekst niet gevonden.</p>;
  const position = item.position;

  return (
    <div className="space-y-2">
      <Header title="Tekst" onRemove={() => { onProject(removeSelection(project, selection)); onSelection(null); }} />
      <TextField label="tekst" value={item.text} onChange={(text) => onProject(patchOverlay(project, track.id, item.id, { text }))} />
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="start" value={item.start} step={0.1} min={0} onChange={(start) => onProject(patchOverlay(project, track.id, item.id, { start }))} />
        <NumberField label="duur" value={item.duration} step={0.1} min={0.1} onChange={(duration) => onProject(patchOverlay(project, track.id, item.id, { duration }))} />
      </div>
      {typeof position === 'string' ? (
        <label className="block text-xs" style={{ color: STUDIO.muted }}>
          positie
          <select
            className={fieldClass}
            value={position}
            onChange={(event) => {
              const next = event.target.value;
              if (next === 'top' || next === 'center' || next === 'bottom') {
                onProject(patchOverlay(project, track.id, item.id, { position: next }));
              }
            }}
          >
            <option value="top">boven</option>
            <option value="center">midden</option>
            <option value="bottom">onder</option>
          </select>
        </label>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="x" value={position.x} step={0.05} onChange={(x) => onProject(patchOverlay(project, track.id, item.id, { position: { x, y: position.y } }))} />
          <NumberField label="y" value={position.y} step={0.05} onChange={(y) => onProject(patchOverlay(project, track.id, item.id, { position: { x: position.x, y } }))} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="fontgrootte" value={item.fontSize} step={1} min={1} onChange={(fontSize) => onProject(patchOverlay(project, track.id, item.id, { fontSize }))} />
        <NumberField label="fade" value={item.fade} step={0.05} min={0} onChange={(fade) => onProject(patchOverlay(project, track.id, item.id, { fade }))} />
      </div>
      <label className="block text-xs" style={{ color: STUDIO.muted }}>
        lettertype
        <select
          className={fieldClass}
          value={item.fontFamily ?? 'Arial'}
          onChange={(event) => onProject(patchOverlay(project, track.id, item.id, { fontFamily: event.target.value }))}
        >
          {TEXT_FONTS.map((font) => (
            <option key={font.family} value={font.family}>{font.family}</option>
          ))}
          {item.fontFamily && !TEXT_FONTS.some((font) => font.family === item.fontFamily) && (
            <option value={item.fontFamily}>{item.fontFamily}</option>
          )}
        </select>
      </label>
      <TextField label="kleur" value={item.color} onChange={(color) => onProject(patchOverlay(project, track.id, item.id, { color }))} />
      <label className="flex items-center gap-2 text-xs" style={{ color: STUDIO.muted }}>
        <input
          type="checkbox"
          checked={item.shadow?.enabled ?? false}
          onChange={(event) => {
            if (!event.target.checked) {
              onProject(patchOverlay(project, track.id, item.id, { shadow: item.shadow ? { ...item.shadow, enabled: false } : null }));
              return;
            }
            onProject(patchOverlay(project, track.id, item.id, { shadow: { ...(item.shadow ?? SHADOW_ON), enabled: true } }));
          }}
        />
        schaduw
      </label>
      {item.shadow?.enabled && (
        <ShadowFields
          shadow={item.shadow}
          onChange={(shadow) => onProject(patchOverlay(project, track.id, item.id, { shadow }))}
        />
      )}
      <NumberField label="opacity" value={item.opacity ?? 1} step={0.05} min={0} max={1} onChange={(opacity) => onProject(patchOverlay(project, track.id, item.id, { opacity }))} />
    </div>
  );
}

function MusicFields({ project, selection, onProject, onSelection }: InspectorProps) {
  if (!selection || selection.kind !== 'music') return null;
  const track = project.tracks.find((item) => item.id === selection.trackId);
  const clip = track?.role === 'music' ? track.clips.find((item) => item.id === selection.clipId) : undefined;
  if (!track || track.role !== 'music' || !clip) return <p>Muziek niet gevonden.</p>;
  return (
    <div className="space-y-2">
      <Header title="Muziek" onRemove={() => { onProject(removeSelection(project, selection)); onSelection(null); }} />
      <TextField label="bestand" value={clip.file} onChange={(file) => onProject(patchMusic(project, track.id, clip.id, { file }))} />
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="start" value={clip.start} step={0.1} min={0} onChange={(start) => onProject(patchMusic(project, track.id, clip.id, { start }))} />
        <NumberField label="duur" value={clip.duration} step={0.1} min={0.1} onChange={(duration) => onProject(patchMusic(project, track.id, clip.id, { duration }))} />
      </div>
      <NumberField label="volume" value={clip.volume} step={0.05} min={0} onChange={(volume) => onProject(patchMusic(project, track.id, clip.id, { volume }))} />
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="fade in" value={clip.fadeIn} step={0.1} min={0} onChange={(fadeIn) => onProject(patchMusic(project, track.id, clip.id, { fadeIn }))} />
        <NumberField label="fade out" value={clip.fadeOut} step={0.1} min={0} onChange={(fadeOut) => onProject(patchMusic(project, track.id, clip.id, { fadeOut }))} />
      </div>
      <label className="flex items-center gap-2 text-xs" style={{ color: STUDIO.muted }}>
        <input
          type="checkbox"
          checked={clip.duckUnderTalk}
          onChange={(event) => onProject(patchMusic(project, track.id, clip.id, { duckUnderTalk: event.target.checked }))}
        />
        zachter onder talk
      </label>
      <NumberField label="duck naar" value={clip.duckTo ?? 0.25} step={0.05} min={0} onChange={(duckTo) => onProject(patchMusic(project, track.id, clip.id, { duckTo }))} />
    </div>
  );
}

function TransitionFields({
  type,
  duration,
  onChange,
}: {
  type: TransitionType;
  duration: number;
  onChange: (type: TransitionType, duration: number) => void;
}) {
  return (
    <div className="space-y-2">
      <label className="block text-xs" style={{ color: STUDIO.muted }}>
        overgang naar de volgende clip
        <select
          className={fieldClass}
          value={type}
          onChange={(event) => {
            const next = event.target.value;
            if (next === 'cut' || next === 'crossfade' || next === 'dip-to-black') onChange(next, next === 'cut' ? 0 : duration || 0.4);
          }}
        >
          <option value="cut">cut</option>
          <option value="crossfade">crossfade</option>
          <option value="dip-to-black">dip-to-black</option>
        </select>
      </label>
      {type !== 'cut' && (
        <NumberField label="duur overgang" value={duration} step={0.05} min={0.05} onChange={(value) => onChange(type, value)} />
      )}
    </div>
  );
}

function EffectList({ effects, onChange, title }: { effects: Effect[]; onChange: (effects: Effect[]) => void; title: string }) {
  return (
    <section className="space-y-2 border-t pt-3" style={{ borderColor: STUDIO.line }}>
      <div className="flex items-center justify-between">
        <h2 className="text-xs uppercase tracking-wide" style={{ color: STUDIO.muted }}>{title}</h2>
        <button
          type="button"
          className="text-xs"
          style={{ color: STUDIO.accent }}
          onClick={() => onChange([...effects, { id: newId('fx'), type: 'blur', enabled: false, params: {} }])}
        >
          + effect
        </button>
      </div>
      <p className="text-[11px]" style={{ color: STUDIO.muted }}>Opgeslagen voor later. v1 rendert ze nog niet.</p>
      {effects.map((effect) => (
        <EffectRow
          key={effect.id}
          effect={effect}
          onChange={(next) => onChange(effects.map((item) => (item.id === effect.id ? next : item)))}
          onRemove={() => onChange(effects.filter((item) => item.id !== effect.id))}
        />
      ))}
    </section>
  );
}

function EffectRow({ effect, onChange, onRemove }: { effect: Effect; onChange: (effect: Effect) => void; onRemove: () => void }) {
  const [params, setParams] = useState(() => JSON.stringify(effect.params));
  return (
    <div className="space-y-1 border p-2" style={{ borderColor: STUDIO.line }}>
      <TextField label="type" value={effect.type} onChange={(type) => onChange({ ...effect, type })} />
      <label className="flex items-center gap-2 text-xs" style={{ color: STUDIO.muted }}>
        <input type="checkbox" checked={effect.enabled !== false} onChange={(event) => onChange({ ...effect, enabled: event.target.checked })} />
        aan (nog zonder render)
      </label>
      <label className="block text-xs" style={{ color: STUDIO.muted }}>
        params JSON
        <textarea
          className={`${fieldClass} font-mono`}
          rows={2}
          value={params}
          onChange={(event) => setParams(event.target.value)}
          onBlur={() => {
            try {
              const parsed: unknown = JSON.parse(params);
              if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
              const next: Effect['params'] = {};
              for (const [key, value] of Object.entries(parsed)) {
                if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
                  next[key] = value;
                }
              }
              onChange({ ...effect, params: next });
            } catch {
              setParams(JSON.stringify(effect.params));
            }
          }}
        />
      </label>
      <button type="button" className="text-xs" style={{ color: '#ff5a6a' }} onClick={onRemove}>verwijder effect</button>
    </div>
  );
}

function ShadowFields({ shadow, onChange }: { shadow: TextShadow; onChange: (shadow: TextShadow) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <TextField label="schaduwkleur" value={shadow.color} onChange={(color) => onChange({ ...shadow, color })} />
      <NumberField label="blur" value={shadow.blur} step={1} min={0} onChange={(blur) => onChange({ ...shadow, blur })} />
      <NumberField label="offset x" value={shadow.x} step={1} onChange={(x) => onChange({ ...shadow, x })} />
      <NumberField label="offset y" value={shadow.y} step={1} onChange={(y) => onChange({ ...shadow, y })} />
    </div>
  );
}

function MarkerEditor({
  title,
  markers,
  addAt,
  onChange,
}: {
  title: string;
  markers: Marker[];
  addAt: number;
  onChange: (markers: Marker[]) => void;
}) {
  return (
    <section className="space-y-2 border-t pt-3" style={{ borderColor: STUDIO.line }}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs uppercase tracking-wide" style={{ color: STUDIO.muted }}>{title}</h2>
        <button
          type="button"
          className="text-xs"
          style={{ color: STUDIO.accent }}
          onClick={() => onChange([...markers, { t: round3(Math.max(0, addAt)), label: 'markering', color: '#ff8c00' }])}
        >
          + markering
        </button>
      </div>
      {markers.map((marker, index) => (
        <div key={index} className="space-y-1 border p-2" style={{ borderColor: STUDIO.line }}>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              label="t (s)"
              value={marker.t}
              step={0.1}
              min={0}
              onChange={(t) => onChange(markers.map((item, itemIndex) => (itemIndex === index ? { ...item, t } : item)))}
            />
            <TextField
              label="kleur"
              value={marker.color ?? ''}
              onChange={(color) => onChange(markers.map((item, itemIndex) => {
                if (itemIndex !== index) return item;
                const next = { ...item };
                if (color.trim()) next.color = color.trim();
                else delete next.color;
                return next;
              }))}
            />
          </div>
          <TextField
            label="label"
            value={marker.label}
            onChange={(label) => onChange(markers.map((item, itemIndex) => (itemIndex === index ? { ...item, label } : item)))}
          />
          <button
            type="button"
            className="text-xs"
            style={{ color: '#ff5a6a' }}
            onClick={() => onChange(markers.filter((_, itemIndex) => itemIndex !== index))}
          >
            verwijder markering
          </button>
        </div>
      ))}
    </section>
  );
}

function clipMarkerTime(project: VideoProject, trackId: string, clip: VideoClip, playhead: number | null): number {
  if (playhead === null) return round3(clip.in);
  const track = project.tracks.find((item) => item.id === trackId);
  if (!track || track.role !== 'video') return round3(clip.in);
  let start = clip.start ?? 0;
  let duration = clip.out - clip.in;
  if (isBaseVideoTrack(project, track.id)) {
    const placed = sequencePlacements(track, project.transitions);
    const item = placed.items.find((entry) => entry.clip.id === clip.id);
    if (!item) return round3(clip.in);
    start = item.start;
    duration = item.duration;
  }
  const local = playhead - start;
  if (local < 0 || local > duration) return round3(clip.in);
  return round3(clip.in + local);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function LoudnessFields({
  label,
  target,
  onChange,
}: {
  label: string;
  target: VideoProject['audio']['talk'];
  onChange: (patch: Partial<VideoProject['audio']['talk']>) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      <NumberField label={`${label} LUFS`} value={target.integrated} step={0.5} onChange={(integrated) => onChange({ integrated })} />
      <NumberField label="TP" value={target.truePeak} step={0.1} onChange={(truePeak) => onChange({ truePeak })} />
      <NumberField label="LRA" value={target.lra} step={0.5} min={0} onChange={(lra) => onChange({ lra })} />
    </div>
  );
}

function Header({ title, onRemove }: { title: string; onRemove: () => void }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <h2 className="truncate text-sm">{title}</h2>
      <button type="button" className="shrink-0 text-xs" style={{ color: '#ff5a6a' }} onClick={onRemove}>
        verwijder
      </button>
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
  step,
  min,
  max,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step: number;
  min?: number;
  max?: number;
}) {
  return (
    <label className="block text-xs" style={{ color: STUDIO.muted }}>
      {label}
      <input className={`${fieldClass} font-mono`} type="number" value={Number.isFinite(value) ? value : 0} step={step} min={min} max={max} onChange={(event) => { if (Number.isFinite(event.target.valueAsNumber)) onChange(event.target.valueAsNumber); }} />
    </label>
  );
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-xs" style={{ color: STUDIO.muted }}>
      {label}
      <input className={fieldClass} type="text" value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

const fieldClass = 'mt-1 w-full border bg-[#101010] px-2 py-1 text-sm text-[#d4d4d4]';
