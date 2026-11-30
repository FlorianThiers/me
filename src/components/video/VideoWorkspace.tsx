import { useEffect, useMemo, useState } from 'react';
import { applyDefaultTransitions, applyStyle, baseVideoTrack, emptyProject, parseProject, parseStyle } from '../../../lib/video/index';
import type { VideoClip, VideoProject } from '../../../lib/video/types';
import {
  addBlock,
  movePlacedStart,
  patchMeta,
  removeSelection,
  reorderClip,
  trimClip,
  trimPlacedEdge,
  type Selection,
} from '../../video/edits';
import { findMedia, proxySrc, saveProjectText, slugTitle } from '../../video/files';
import { layoutTracks } from '../../video/layout';
import { neutralStyle, sampleProject } from '../../video/sample';
import { STUDIO } from '../../video/studio';
import { Inspector } from './Inspector';
import { PreviewPane } from './PreviewPane';
import { ProjectBar } from './ProjectBar';
import { Timeline } from './Timeline';

type PlayState = { mode: 'idle' } | { mode: 'clip' } | { mode: 'timeline'; index: number };

export function VideoWorkspace() {
  const [project, setProject] = useState<VideoProject>(() => structuredClone(sampleProject));
  const [selection, setSelection] = useState<Selection | null>({ kind: 'clip', trackId: 'video-main', clipId: 'c1' });
  const [pxPerSecond, setPxPerSecond] = useState(72);
  const [media, setMedia] = useState<Map<string, File>>(() => new Map());
  const [message, setMessage] = useState('Voorbeeldproject. Bronbeelden blijven op je machine.');
  const [play, setPlay] = useState<PlayState>({ mode: 'idle' });
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [planText, setPlanText] = useState<string | null>(null);

  const layout = useMemo(() => layoutTracks(project), [project]);
  const base = baseVideoTrack(project);
  const preview = previewTarget(project, selection, play);
  const previewClip = preview ? findClip(project, preview.trackId, preview.clipId) : null;
  const previewBlock = preview
    ? layout.rows.flatMap((row) => row.blocks).find((block) => block.trackId === preview.trackId && block.id === preview.clipId) ?? null
    : null;
  const previewFile = previewClip ? findMedia(media, previewClip.file) ?? null : null;
  const remoteUrl = !previewFile && previewClip && project.meta.proxyDir
    ? proxySrc(project.meta.proxyDir, previewClip.file)
    : null;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selection) {
        event.preventDefault();
        setProject((current) => removeSelection(current, selection));
        setSelection(null);
        setPlay({ mode: 'idle' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selection]);

  const openText = (text: string) => {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      setMessage('Dit is geen JSON.');
      return;
    }
    const parsed = parseProject(data);
    if (!parsed.ok) {
      setMessage(parsed.errors.slice(0, 3).join(' · '));
      return;
    }
    setProject(parsed.project);
    setSelection(null);
    setPlay({ mode: 'idle' });
    setPlayhead(null);
    setMessage(`Geopend: ${parsed.project.meta.title}`);
  };

  const save = () => {
    const json = `${JSON.stringify(project, null, 2)}\n`;
    void saveProjectText(json, `${slugTitle(project.meta.title)}.project.json`).then((result) => {
      if (result === 'cancel') return;
      setMessage(result === 'bestand' ? 'Opgeslagen.' : 'Download gestart. Zet het bestand in video-projects/, niet in git.');
    });
  };

  const showPlan = () => {
    const slug = slugTitle(project.meta.title);
    const file = `${slug}.project.json`;
    setPlanText(
      [
        `node scripts/video/render.mjs video-projects/${file} --out video-projects/${slug}.mp4 --ps1 video-projects/${slug}.ps1`,
        '',
        'Sla het project eerst op in video-projects/. Het script leest die JSON en bouwt de ffmpeg-segmenten',
        '(knippen, verticale blur, eq, crossfade, tekst, lagen, muziek met fades en ducking).',
        'Voeg --dry-run toe om de commando\'s te zien zonder te renderen.',
      ].join('\n'),
    );
    setMessage('Rendercommando klaar. ffmpeg draait op je laptop, niet in de browser.');
  };

  return (
    <div className="flex h-full min-h-0 flex-col" style={{ background: STUDIO.bg, color: STUDIO.text }}>
      <ProjectBar
        title={project.meta.title}
        sourceDir={project.meta.sourceDir}
        proxyDir={project.meta.proxyDir}
        message={message}
        playing={play.mode !== 'idle'}
        onTitle={(title) => setProject((current) => patchMeta(current, { title }))}
        onSourceDir={(sourceDir) => setProject((current) => patchMeta(current, { sourceDir }))}
        onProxyDir={(proxyDir) => setProject((current) => patchMeta(current, { proxyDir }))}
        onOpenText={openText}
        onSave={save}
        onNew={() => {
          setProject(emptyProject('Naamloos'));
          setSelection(null);
          setPlay({ mode: 'idle' });
          setMessage('Leeg project.');
        }}
        onNeutralStyle={() => {
          setProject((current) => applyStyle(current, neutralStyle));
          setMessage('Stijl Neutraal toegepast op kleur, loudnorm en defaults.');
        }}
        onStyleText={(text) => {
          let data: unknown;
          try {
            data = JSON.parse(text);
          } catch {
            setMessage('Stijl is geen JSON.');
            return;
          }
          const parsed = parseStyle(data);
          if (!parsed.ok) {
            setMessage(parsed.errors.slice(0, 3).join(' · '));
            return;
          }
          setProject((current) => applyStyle(current, parsed.style));
          setMessage(`Stijl “${parsed.style.name}” toegepast.`);
        }}
        onApplyTransitions={() => {
          setProject((current) => applyDefaultTransitions(current));
          setMessage('Standaardovergang gezet tussen de clips op de basis-track.');
        }}
        onMediaMap={(files) => {
          setMedia((current) => {
            const next = new Map(current);
            for (const [key, file] of files) next.set(key, file);
            return next;
          });
          setMessage(`${files.size} bestandspaden gekoppeld voor de preview.`);
        }}
        onCopyJson={() => {
          const json = JSON.stringify(project, null, 2);
          void navigator.clipboard.writeText(json).then(
            () => setMessage('JSON op het klembord.'),
            () => setMessage('Klembord geweigerd. Gebruik Opslaan.'),
          );
        }}
        onShowPlan={showPlan}
        onPlayClip={() => {
          if (play.mode !== 'idle') {
            setPlay({ mode: 'idle' });
            return;
          }
          if (selection?.kind === 'clip') setPlay({ mode: 'clip' });
          else if (base?.clips[0]) {
            setSelection({ kind: 'clip', trackId: base.id, clipId: base.clips[0].id });
            setPlay({ mode: 'clip' });
          }
        }}
        onPlayTimeline={() => {
          if (!base?.clips.length) {
            setMessage('Geen clips op de basis-track.');
            return;
          }
          setSelection({ kind: 'clip', trackId: base.id, clipId: base.clips[0].id });
          setPlay({ mode: 'timeline', index: 0 });
        }}
      />
      {planText && (
        <div className="max-h-36 overflow-auto border-b" style={{ borderColor: STUDIO.line, background: '#0a0a0a' }}>
          <div className="flex justify-end px-2 pt-1">
            <button type="button" className="text-xs" style={{ color: STUDIO.accent }} onClick={() => setPlanText(null)}>sluit plan</button>
          </div>
          <pre className="whitespace-pre-wrap px-3 pb-2 font-mono text-[10px]" style={{ color: STUDIO.muted }}>{planText}</pre>
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px]">
        <PreviewPane
          file={previewFile}
          remoteUrl={remoteUrl}
          inPoint={previewBlock?.inPoint ?? 0}
          outPoint={previewBlock?.outPoint ?? 0}
          autoPlay={play.mode !== 'idle'}
          label={previewClip?.file ?? 'deze clip'}
          detail={previewDetail(previewClip, previewBlock?.start ?? 0)}
          onMediaTime={(time) => {
            if (!previewBlock) return;
            setPlayhead(previewBlock.start + (time - previewBlock.inPoint));
          }}
          onEnded={() => {
            if (play.mode !== 'timeline' || !base) {
              setPlay({ mode: 'idle' });
              return;
            }
            const next = play.index + 1;
            const clip = base.clips[next];
            if (!clip) {
              setPlay({ mode: 'idle' });
              setMessage('Einde van de basis-track. Overgangen zie je pas in de render.');
              return;
            }
            setSelection({ kind: 'clip', trackId: base.id, clipId: clip.id });
            setPlay({ mode: 'timeline', index: next });
          }}
        />
        <Inspector project={project} selection={selection} onProject={setProject} onSelection={setSelection} />
      </div>
      <Timeline
        rows={layout.rows}
        duration={layout.duration}
        pxPerSecond={pxPerSecond}
        playhead={playhead}
        selectedTrackId={selection?.trackId ?? null}
        selectedId={selection ? (selection.kind === 'overlay' ? selection.itemId : selection.clipId) : null}
        onPxPerSecond={setPxPerSecond}
        onSelect={setSelection}
        onAdd={(trackId) => {
          const added = addBlock(project, trackId);
          if (!added) return;
          setProject(added.project);
          setSelection(added.selection);
        }}
        onReorder={(trackId, clipId, beforeId) => setProject((current) => reorderClip(current, trackId, clipId, beforeId))}
        onTrimClip={(trackId, clipId, edge, originIn, originOut, delta) => {
          setProject((current) => trimClip(current, trackId, clipId, edge, originIn, originOut, delta));
        }}
        onTrimPlaced={(selected, edge, originStart, originDuration, delta) => {
          setProject((current) => trimPlacedEdge(current, selected, edge, originStart, originDuration, delta));
        }}
        onMove={(selected, originStart, delta) => {
          setProject((current) => movePlacedStart(current, selected, originStart, delta));
        }}
      />
    </div>
  );
}

function previewTarget(project: VideoProject, selection: Selection | null, play: PlayState): { trackId: string; clipId: string } | null {
  const base = baseVideoTrack(project);
  if (play.mode === 'timeline' && base?.clips[play.index]) {
    return { trackId: base.id, clipId: base.clips[play.index].id };
  }
  if (selection?.kind === 'clip') return { trackId: selection.trackId, clipId: selection.clipId };
  if (base?.clips[0]) return { trackId: base.id, clipId: base.clips[0].id };
  return null;
}

function findClip(project: VideoProject, trackId: string, clipId: string): VideoClip | null {
  const track = project.tracks.find((item) => item.id === trackId);
  if (!track || track.role !== 'video') return null;
  return track.clips.find((item) => item.id === clipId) ?? null;
}

function previewDetail(clip: VideoClip | null, start: number): string {
  if (!clip) return 'geen clip';
  return `${clip.file}  ·  ${clip.kind}  ·  bron ${clip.in}–${clip.out}s  ·  tijdlijn ${Math.round(start * 10) / 10}s`;
}
