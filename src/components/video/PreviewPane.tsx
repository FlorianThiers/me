import { useEffect, useRef, useState } from 'react';
import { STUDIO } from '../../video/studio';

interface PreviewPaneProps {
  file: File | null;
  remoteUrl: string | null;
  inPoint: number;
  outPoint: number;
  autoPlay: boolean;
  label: string;
  detail: string;
  onMediaTime: (time: number) => void;
  onEnded: () => void;
}

export function PreviewPane({
  file,
  remoteUrl,
  inPoint,
  outPoint,
  autoPlay,
  label,
  detail,
  onMediaTime,
  onEnded,
}: PreviewPaneProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const [missing, setMissing] = useState(false);
  const onMediaTimeRef = useRef(onMediaTime);
  const onEndedRef = useRef(onEnded);
  onMediaTimeRef.current = onMediaTime;
  onEndedRef.current = onEnded;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let objectUrl: string | null = null;
    let armed = false;
    let held = false;
    const source = file ? URL.createObjectURL(file) : remoteUrl;
    if (file) objectUrl = source;

    const onMeta = () => {
      if (Number.isFinite(inPoint)) element.currentTime = inPoint;
    };
    const onSeeked = () => {
      armed = true;
      if (autoPlay) void element.play().catch(() => undefined);
    };
    const onTime = () => {
      if (!armed) return;
      onMediaTimeRef.current(element.currentTime);
      if (element.currentTime < outPoint - 0.12) held = false;
      if (!held && element.currentTime >= outPoint - 0.04) {
        held = true;
        element.pause();
        if (autoPlay) onEndedRef.current();
      }
    };

    element.addEventListener('loadedmetadata', onMeta);
    element.addEventListener('seeked', onSeeked);
    element.addEventListener('timeupdate', onTime);
    if (source) element.src = source;
    else {
      element.removeAttribute('src');
      element.load();
    }

    return () => {
      element.removeEventListener('loadedmetadata', onMeta);
      element.removeEventListener('seeked', onSeeked);
      element.removeEventListener('timeupdate', onTime);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [autoPlay, file, inPoint, outPoint, remoteUrl]);

  return (
    <div className="flex min-h-0 min-w-0 flex-col" style={{ background: '#000' }}>
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <video
          ref={ref}
          className="max-h-full max-w-full"
          controls
          playsInline
          onError={() => {
            if (!file) setMissing(true);
          }}
          onLoadedData={() => setMissing(false)}
        />
        {((!file && !remoteUrl) || missing) && (
          <p className="absolute max-w-md px-6 text-center text-sm" style={{ color: STUDIO.muted }}>
            Geen proxy voor {label}. Koppel bestanden, of vul de proxymap in — de dev-server leest die map alleen lokaal.
          </p>
        )}
      </div>
      <p className="truncate px-3 py-1 font-mono text-xs" style={{ color: STUDIO.muted }}>
        {detail}
      </p>
    </div>
  );
}
