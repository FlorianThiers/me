import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { filesToMap, pickDirectoryFiles } from '../../video/files';
import { STUDIO } from '../../video/studio';

interface ProjectBarProps {
  title: string;
  sourceDir: string;
  proxyDir: string;
  message: string;
  dirty: boolean;
  fileName: string | null;
  onTitle: (value: string) => void;
  onSourceDir: (value: string) => void;
  onProxyDir: (value: string) => void;
  onOpenText: (text: string, name: string) => void;
  onOpen: () => Promise<'fallback' | 'done'>;
  onSave: () => void;
  onSaveAs: () => void;
  onNew: () => void;
  onNeutralStyle: () => void;
  onStyleText: (text: string) => void;
  onApplyTransitions: () => void;
  onMediaMap: (files: Map<string, File>) => void;
  onCopyJson: () => void;
  onShowPlan: () => void;
  onPlayClip: () => void;
  onPlayTimeline: () => void;
  playing: boolean;
}

export function ProjectBar(props: ProjectBarProps) {
  const projectInput = useRef<HTMLInputElement>(null);
  const styleInput = useRef<HTMLInputElement>(null);
  const mediaInput = useRef<HTMLInputElement>(null);

  const readText = (file: File | undefined, done: (text: string, name: string) => void) => {
    if (!file) return;
    void file.text().then((text) => done(text, file.name));
  };

  const pickMedia = async () => {
    const picked = await pickDirectoryFiles();
    if (picked instanceof Map) {
      props.onMediaMap(picked);
      return;
    }
    if (picked === 'cancel') return;
    const node = mediaInput.current;
    node?.setAttribute('webkitdirectory', '');
    node?.click();
  };

  return (
    <header className="border-b px-3 py-2" style={{ borderColor: STUDIO.line, background: STUDIO.panel, color: STUDIO.text }}>
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/" className="text-xs" style={{ color: STUDIO.muted }}>site</Link>
        <span className="text-sm font-medium" style={{ color: STUDIO.accent }}>Video</span>
        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            void props.onOpen().then((result) => {
              if (result === 'fallback') projectInput.current?.click();
            });
          }}
        >
          Openen
        </button>
        <button type="button" className={buttonClass} onClick={props.onSave}>Opslaan</button>
        <button type="button" className={buttonClass} onClick={props.onSaveAs}>Opslaan als</button>
        <button type="button" className={buttonClass} onClick={props.onNew}>Nieuw</button>
        {props.dirty && <span className="text-[11px]" style={{ color: STUDIO.accent }}>niet opgeslagen</span>}
        <span className="text-[11px]" style={{ color: STUDIO.muted }}>
          {props.fileName ? props.fileName : 'geen gekoppeld bestand'}
        </span>
        <button type="button" className={buttonClass} onClick={props.onNeutralStyle}>Stijl neutraal</button>
        <button type="button" className={buttonClass} onClick={() => styleInput.current?.click()}>Stijl laden</button>
        <button type="button" className={buttonClass} onClick={props.onApplyTransitions}>Overgangen</button>
        <button type="button" className={buttonClass} onClick={() => { void pickMedia(); }}>Proxy’s</button>
        <button type="button" className={buttonClass} onClick={props.onPlayClip}>{props.playing ? 'Stop' : 'Speel clip'}</button>
        <button type="button" className={accentClass} onClick={props.onPlayTimeline}>Speel tijdlijn</button>
        <button type="button" className={buttonClass} onClick={props.onCopyJson}>Kopieer JSON</button>
        <button type="button" className={buttonClass} onClick={props.onShowPlan}>Renderplan</button>
      </div>
      <div className="mt-2 grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Field label="titel" value={props.title} onChange={props.onTitle} />
        <Field label="bronmap" value={props.sourceDir} onChange={props.onSourceDir} />
        <Field label="proxymap" value={props.proxyDir} onChange={props.onProxyDir} />
      </div>
      {props.message && <p className="mt-2 text-xs" style={{ color: STUDIO.muted }}>{props.message}</p>}
      <input
        ref={projectInput}
        className="hidden"
        type="file"
        accept="application/json,.json"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void file.text().then((text) => props.onOpenText(text, file.name));
          event.target.value = '';
        }}
      />
      <input
        ref={styleInput}
        className="hidden"
        type="file"
        accept="application/json,.json"
        onChange={(event) => {
          readText(event.target.files?.[0], props.onStyleText);
          event.target.value = '';
        }}
      />
      <input
        ref={mediaInput}
        className="hidden"
        type="file"
        accept="video/*,audio/*,.mp4,.mov,.wav,.aac,.m4a"
        multiple
        onChange={(event) => {
          if (event.target.files?.length) props.onMediaMap(filesToMap(event.target.files));
          event.target.value = '';
        }}
      />
    </header>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-[11px]" style={{ color: STUDIO.muted }}>
      {label}
      <input
        className="mt-1 w-full border bg-[#101010] px-2 py-1 text-sm"
        style={{ borderColor: STUDIO.line, color: STUDIO.text }}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

const buttonClass = 'border border-[#333] bg-[#1c1c1c] px-2 py-1 text-xs text-[#d4d4d4]';
const accentClass = 'bg-[#ff8c00] px-2 py-1 text-xs font-medium text-[#111]';
