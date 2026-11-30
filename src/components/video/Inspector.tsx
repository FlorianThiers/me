import { useState } from 'react';
import { findTransition, isBaseVideoTrack, newId } from '../../../lib/video/index';
import type { Effect, TransitionType, VideoProject } from '../../../lib/video/types';
import {
  patchClip,
  patchGlobalColor,
  patchLoudnorm,
  patchMusic,
  patchOverlay,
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
  onProject: (project: VideoProject) => void;
  onSelection: (selection: Selection | null) => void;
}

export function Inspector({ project, selection, onProject, onSelection }: InspectorProps) {
  return (
    <aside className="flex min-h-0 flex-col overflow-y-auto border-l" style={{ borderColor: STUDIO.line, background: STUDIO.surface }}>
      <div className="space-y-4 p-3 text-sm" style={{ color: STUDIO.text }}>
        <SelectionFields project={project} selection={selection} onProject={onProject} onSelection={onSelection} />
        <section className="space-y-2 border-t pt-3" style={{ borderColor: STUDIO.line }}>
          <h2 className="text-xs uppercase tracking-wide" style={{ color: STUDIO.muted }}>Globale kleur</h2>
          <NumberField label="brightness" value={project.color.brightness} step={0.01} onChange={(value) => onProject(patchGlobalColor(project, { brightness: value }))} />
          <NumberField label="contrast" value={project.color.contrast} step={0.01} onChange={(value) => onProject(patchGlobalColor(project, { contrast: value }))} />
          <NumberField label="saturation" value={project.color.saturation} step={0.01} onChange={(value) => onProject(patchGlobalColor(project, { saturation: value }))} />
          <NumberField label="gamma" value={project.color.gamma} step={0.01} onChange={(value) => onProject(patchGlobalColor(project, { gamma: value }))} />
          <TextField label="LUT (nog niet gerenderd)" value={project.color.lut ?? ''} onChange={(value) => onProject(patchGlobalColor(project, { lut: value || null }))} />
        </section>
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

function SelectionFields({ project, selection, onProject, onSelection }: InspectorProps) {
  if (!selection) {
    return <p style={{ color: STUDIO.muted }}>Kies een blok op de tijdlijn. Delete verwijdert het.</p>;
  }
  switch (selection.kind) {
    case 'clip':
      return <ClipFields project={project} selection={selection} onProject={onProject} onSelection={onSelection} />;
    case 'overlay':
      return <OverlayFields project={project} selection={selection} onProject={onProject} onSelection={onSelection} />;
    case 'music':
      return <MusicFields project={project} selection={selection} onProject={onProject} onSelection={onSelection} />;
    default: {
      const never: never = selection;
      return never;
    }
  }
}

function ClipFields({ project, selection, onProject, onSelection }: InspectorProps) {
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
        <NumberField label="volume" value={clip.audio?.volume ?? 1} step={0.05} min={0} onChange={(volume) => onProject(patchClip(project, track.id, clip.id, { audio: { volume } }))} />
        <NumberField label="fade in" value={clip.audio?.fadeIn ?? 0} step={0.05} min={0} onChange={(fadeIn) => onProject(patchClip(project, track.id, clip.id, { audio: { fadeIn } }))} />
        <NumberField label="fade out" value={clip.audio?.fadeOut ?? 0} step={0.05} min={0} onChange={(fadeOut) => onProject(patchClip(project, track.id, clip.id, { audio: { fadeOut } }))} />
      </div>
      <label className="flex items-center gap-2 text-xs" style={{ color: STUDIO.muted }}>
        <input
          type="checkbox"
          checked={clip.audio?.muted ?? false}
          onChange={(event) => onProject(patchClip(project, track.id, clip.id, { audio: { muted: event.target.checked } }))}
        />
        audio dempen
      </label>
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
      <TextField label="font" value={item.fontFamily ?? 'Arial'} onChange={(fontFamily) => onProject(patchOverlay(project, track.id, item.id, { fontFamily }))} />
      <TextField label="kleur" value={item.color} onChange={(color) => onProject(patchOverlay(project, track.id, item.id, { color }))} />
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
