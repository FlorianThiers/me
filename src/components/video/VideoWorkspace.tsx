import { useEffect, useMemo, useRef, useState } from 'react';
import {
  applyDefaultTransitions,
  applyStyle,
  baseVideoTrack,
  emptyProject,
  parseProject,
  parseStyle,
  sequencePlacements,
} from '../../../lib/video/index';
import type { TextOverlay, VideoClip, VideoProject } from '../../../lib/video/types';
import {
  addBlock,
  movePlacedStart,
  patchClip,
  patchMeta,
  removeSelection,
  reorderClip,
  trimClip,
  trimPlacedEdge,
  type Selection,
} from '../../video/edits';
import { clearDraft, readDraft, readFileHandle, writeDraft, writeFileHandle, type VideoDraft } from '../../video/draft';
import { findMedia, openProjectFile, proxySrc, saveProjectAs, slugTitle, writeProjectHandle, type ProjectFileHandle } from '../../video/files';
import { layoutTracks } from '../../video/layout';
import type { TimelineMarker } from '../../video/layout';
import { neutralStyle, sampleProject } from '../../video/sample';
import { STUDIO } from '../../video/studio';
import { Inspector } from './Inspector';
import { PreviewPane, type PreviewText } from './PreviewPane';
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
  const [dirty, setDirty] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [offer, setOffer] = useState<VideoDraft | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const cleanJson = useRef(JSON.stringify(sampleProject));
  const handleRef = useRef<ProjectFileHandle | null>(null);
  const session = useRef(false);

  const layout = useMemo(() => layoutTracks(project), [project]);
  const base = baseVideoTrack(project);
  const videoDuration = base ? sequencePlacements(base, project.transitions).duration : 0;
  const preview = previewTarget(project, selection, play);
  const previewClip = preview ? findClip(project, preview.trackId, preview.clipId) : null;
  const previewBlock = preview
    ? layout.rows.flatMap((row) => row.blocks).find((block) => block.trackId === preview.trackId && block.id === preview.clipId) ?? null
    : null;
  const previewFile = previewClip ? findMedia(media, previewClip.file) ?? null : null;
  const remoteUrl = !previewFile && previewClip && project.meta.proxyDir
    ? proxySrc(project.meta.proxyDir, previewClip.file)
    : null;
  const externalFile = previewClip?.audioSrc ? findMedia(media, previewClip.audioSrc) ?? null : null;
  const externalUrl = previewClip?.audioSrc && !externalFile && project.meta.proxyDir
    ? proxySrc(project.meta.proxyDir, previewClip.audioSrc)
    : null;
  const parkedTime = playhead ?? previewBlock?.start ?? 0;

  useEffect(() => {
    setDirty(JSON.stringify(project) !== cleanJson.current);
  }, [project]);

  useEffect(() => {
    let cancel = false;
    void readDraft().then((draft) => {
      if (cancel) return;
      setOffer(draft);
      setDraftReady(true);
    });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (!draftReady || offer) return;
    if (dirty) session.current = true;
    if (!session.current) return;
    const timer = window.setTimeout(() => {
      void writeDraft({ project, savedAt: Date.now(), dirty, fileName });
      void writeFileHandle(handleRef.current);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [draftReady, dirty, fileName, offer, project]);

  useEffect(() => {
    if (!dirty) return;
    const onLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [dirty]);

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

  const confirmDiscard = () => {
    if (!dirty) return true;
    return window.confirm('Dit project heeft wijzigingen die nog niet in het bestand staan. Doorgaan en die wijzigingen laten vallen?');
  };

  const loadText = (text: string, handle: ProjectFileHandle | null, name: string | null) => {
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
    session.current = true;
    handleRef.current = handle;
    setFileName(name);
    cleanJson.current = JSON.stringify(parsed.project);
    setProject(parsed.project);
    setDirty(false);
    setSelection(null);
    setPlay({ mode: 'idle' });
    setPlayhead(null);
    setMessage(`Geopend: ${parsed.project.meta.title}`);
    void writeFileHandle(handle);
  };

  const requestOpen = async (): Promise<'fallback' | 'done'> => {
    if (!confirmDiscard()) return 'done';
    const opened = await openProjectFile();
    if (opened === 'unsupported') return 'fallback';
    if (opened === 'cancel') return 'done';
    loadText(opened.text, opened.handle, opened.name);
    return 'done';
  };

  const finishSave = (
    result: Awaited<ReturnType<typeof saveProjectAs>>,
    saved: VideoProject,
  ) => {
    if (result.result === 'cancel') return;
    session.current = true;
    cleanJson.current = JSON.stringify(saved);
    setDirty(false);
    if (result.result === 'bestand') {
      handleRef.current = result.handle;
      setFileName(result.name);
      setMessage(`Opgeslagen in ${result.name}.`);
      void writeFileHandle(result.handle);
      return;
    }
    setMessage('Download gestart. Zet het bestand in video-projects/, niet in git.');
  };

  const save = () => {
    const json = `${JSON.stringify(project, null, 2)}\n`;
    const suggested = fileName ?? `${slugTitle(project.meta.title)}.project.json`;
    const handle = handleRef.current;
    const saved = project;
    if (handle) {
      void writeProjectHandle(handle, json).then((result) => {
        if (result === 'ok') {
          session.current = true;
          cleanJson.current = JSON.stringify(saved);
          setDirty(false);
          setMessage(`Opgeslagen in ${fileName ?? 'het geopende bestand'}.`);
          return;
        }
        setMessage(result === 'denied'
          ? 'Geen toestemming om het bestand te overschrijven. Gebruik Opslaan als.'
          : 'Opslaan mislukt. Gebruik Opslaan als.');
      });
      return;
    }
    void saveProjectAs(json, suggested).then((result) => finishSave(result, saved));
  };

  const saveAs = () => {
    const json = `${JSON.stringify(project, null, 2)}\n`;
    const saved = project;
    void saveProjectAs(json, `${slugTitle(project.meta.title)}.project.json`).then((result) => finishSave(result, saved));
  };

  const createNew = () => {
    if (!confirmDiscard()) return;
    const fresh = emptyProject('Naamloos');
    session.current = true;
    handleRef.current = null;
    setFileName(null);
    void writeFileHandle(null);
    cleanJson.current = JSON.stringify(fresh);
    setProject(fresh);
    setDirty(false);
    setSelection(null);
    setPlay({ mode: 'idle' });
    setPlayhead(null);
    setMessage('Leeg project.');
  };

  const restoreDraft = () => {
    if (!offer) return;
    const parsed = parseProject(offer.project);
    if (!parsed.ok) {
      setMessage(parsed.errors.slice(0, 3).join(' · '));
      return;
    }
    const savedAt = offer.savedAt;
    const draftDirty = offer.dirty;
    const draftName = offer.fileName;
    void readFileHandle().then((handle) => {
      handleRef.current = handle;
      session.current = true;
      cleanJson.current = draftDirty ? '' : JSON.stringify(parsed.project);
      setProject(parsed.project);
      setFileName(draftName);
      setSelection(null);
      setPlay({ mode: 'idle' });
      setPlayhead(null);
      setMessage(`Hersteld: ${parsed.project.meta.title} (${draftWhen(savedAt)}).`);
      setOffer(null);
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
        '(knippen, verticale blur, eq, crossfade, tekst, lagen, muziek met fades en ducking, fade naar zwart).',
        'Voeg --dry-run toe om de commando\'s te zien zonder te renderen.',
      ].join('\n'),
    );
    setMessage('Rendercommando klaar. ffmpeg draait op je laptop, niet in de browser.');
  };

  const selectMarker = (marker: TimelineMarker) => {
    if (marker.trackId && marker.clipId) {
      setSelection({ kind: 'clip', trackId: marker.trackId, clipId: marker.clipId });
    }
    setPlayhead(marker.t);
  };

  return (
    <div className="flex h-full min-h-0 flex-col" style={{ background: STUDIO.bg, color: STUDIO.text }}>
      <ProjectBar
        title={project.meta.title}
        sourceDir={project.meta.sourceDir}
        proxyDir={project.meta.proxyDir}
        message={message}
        dirty={dirty}
        fileName={fileName}
        playing={play.mode !== 'idle'}
        onTitle={(title) => setProject((current) => patchMeta(current, { title }))}
        onSourceDir={(sourceDir) => setProject((current) => patchMeta(current, { sourceDir }))}
        onProxyDir={(proxyDir) => setProject((current) => patchMeta(current, { proxyDir }))}
        onOpen={requestOpen}
        onOpenText={(text, name) => loadText(text, null, name)}
        onSave={save}
        onSaveAs={saveAs}
        onNew={createNew}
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
      {offer && (
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-xs" style={{ borderColor: STUDIO.line, background: '#241c12' }}>
          <span>
            Laatste stand van “{draftTitle(offer)}” ({draftWhen(offer.savedAt)}) staat in deze browser. Herstellen vervangt wat je nu ziet.
          </span>
          <button type="button" className="bg-[#ff8c00] px-2 py-1 font-medium text-[#111]" onClick={restoreDraft}>Herstellen</button>
          <button type="button" className="border border-[#333] px-2 py-1" onClick={() => { void clearDraft(); setOffer(null); }}>Negeren</button>
        </div>
      )}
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
          clipStart={previewBlock?.start ?? 0}
          videoDuration={videoDuration}
          fadeIn={project.fadeToBlack.in}
          fadeOut={project.fadeToBlack.out}
          clipVolume={previewClip?.audio.volume ?? 1}
          clipMuted={previewClip?.audio.muted ?? false}
          clipFadeIn={previewClip?.audio.fadeIn ?? 0}
          clipFadeOut={previewClip?.audio.fadeOut ?? 0}
          externalAudio={previewClip?.audioSrc ? { file: externalFile, remoteUrl: externalUrl, offset: previewClip.audioOffset ?? 0 } : null}
          texts={previewTexts(project)}
          frameWidth={project.meta.resolution.width}
          frameHeight={project.meta.resolution.height}
          autoPlay={play.mode !== 'idle'}
          label={previewClip?.file ?? 'deze clip'}
          detail={previewDetail(previewClip, parkedTime)}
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
        <Inspector project={project} selection={selection} playhead={playhead} onProject={setProject} onSelection={setSelection} />
      </div>
      <Timeline
        rows={layout.rows}
        markers={layout.markers}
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
        onToggleMute={(trackId, clipId) => {
          setProject((current) => {
            const track = current.tracks.find((item) => item.id === trackId);
            const clip = track?.role === 'video' ? track.clips.find((item) => item.id === clipId) : undefined;
            if (!clip) return current;
            return patchClip(current, trackId, clipId, { audio: { muted: !clip.audio.muted } });
          });
        }}
        onSelectMarker={selectMarker}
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
  const audio = clip.audioSrc ? `  ·  audio ${clip.audioSrc} +${clip.audioOffset ?? 0}s` : '';
  const mute = clip.audio.muted ? '  ·  gedempt' : '';
  return `${clip.file}  ·  ${clip.kind}  ·  bron ${clip.in}–${clip.out}s  ·  tijdlijn ${Math.round(start * 10) / 10}s${audio}${mute}`;
}

function previewTexts(project: VideoProject): PreviewText[] {
  const texts: PreviewText[] = [];
  for (const track of project.tracks) {
    if (track.role !== 'overlay') continue;
    for (const item of track.items) texts.push(toPreviewText(item, track.opacity));
  }
  return texts;
}

function toPreviewText(item: TextOverlay, trackOpacity: number): PreviewText {
  return {
    id: item.id,
    text: item.text,
    start: item.start,
    duration: item.duration,
    fade: item.fade,
    opacity: trackOpacity * (item.opacity ?? 1),
    position: item.position,
    fontSize: item.fontSize,
    fontFamily: item.fontFamily ?? 'Arial',
    color: item.color,
    shadow: item.shadow,
  };
}

function draftTitle(draft: VideoDraft): string {
  const parsed = parseProject(draft.project);
  if (!parsed.ok) return 'het vorige project';
  return parsed.project.meta.title;
}

function draftWhen(savedAt: number): string {
  return new Intl.DateTimeFormat('nl-NL', { dateStyle: 'short', timeStyle: 'short' }).format(savedAt);
}
