import { useEffect, useRef, useState } from 'react';
import { blackAmount, fontCss } from '../../../lib/video/index';
import type { OverlayAnchor, OverlayPosition, TextShadow } from '../../../lib/video/types';
import { STUDIO } from '../../video/studio';

export interface PreviewText {
  id: string;
  text: string;
  start: number;
  duration: number;
  fade: number;
  opacity: number;
  position: OverlayAnchor | OverlayPosition;
  fontSize: number;
  fontFamily: string;
  color: string;
  shadow?: TextShadow;
}

export interface PreviewAudio {
  file: File | null;
  remoteUrl: string | null;
  offset: number;
}

interface PreviewPaneProps {
  file: File | null;
  remoteUrl: string | null;
  inPoint: number;
  outPoint: number;
  clipStart: number;
  videoDuration: number;
  fadeIn: number;
  fadeOut: number;
  clipVolume: number;
  clipMuted: boolean;
  clipFadeIn: number;
  clipFadeOut: number;
  externalAudio: PreviewAudio | null;
  texts: PreviewText[];
  frameWidth: number;
  frameHeight: number;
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
  clipStart,
  videoDuration,
  fadeIn,
  fadeOut,
  clipVolume,
  clipMuted,
  clipFadeIn,
  clipFadeOut,
  externalAudio,
  texts,
  frameWidth,
  frameHeight,
  autoPlay,
  label,
  detail,
  onMediaTime,
  onEnded,
}: PreviewPaneProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [missing, setMissing] = useState(false);
  const [mediaTime, setMediaTime] = useState(inPoint);
  const [boxHeight, setBoxHeight] = useState(0);
  const onMediaTimeRef = useRef(onMediaTime);
  const onEndedRef = useRef(onEnded);
  const settings = useRef({
    inPoint,
    outPoint,
    clipStart,
    videoDuration,
    fadeIn,
    fadeOut,
    clipVolume,
    clipMuted,
    clipFadeIn,
    clipFadeOut,
    external: externalAudio !== null,
    audioOffset: externalAudio?.offset ?? 0,
  });
  onMediaTimeRef.current = onMediaTime;
  onEndedRef.current = onEnded;
  settings.current = {
    inPoint,
    outPoint,
    clipStart,
    videoDuration,
    fadeIn,
    fadeOut,
    clipVolume,
    clipMuted,
    clipFadeIn,
    clipFadeOut,
    external: externalAudio !== null,
    audioOffset: externalAudio?.offset ?? 0,
  };

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const observer = new ResizeObserver(() => setBoxHeight(frame.clientHeight));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    let objectUrl: string | null = null;
    const source = externalAudio?.file ? URL.createObjectURL(externalAudio.file) : externalAudio?.remoteUrl ?? null;
    if (externalAudio?.file) objectUrl = source;
    if (source) audio.src = source;
    else {
      audio.removeAttribute('src');
      audio.load();
    }
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [externalAudio?.file, externalAudio?.remoteUrl]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let objectUrl: string | null = null;
    let armed = false;
    let held = false;
    const source = file ? URL.createObjectURL(file) : remoteUrl;
    if (file) objectUrl = source;

    const applyGain = () => {
      const cfg = settings.current;
      const local = element.currentTime - cfg.inPoint;
      const timeline = cfg.clipStart + local;
      const master = 1 - blackAmount(timeline, cfg.videoDuration, { in: cfg.fadeIn, out: cfg.fadeOut });
      const span = Math.max(0.01, cfg.outPoint - cfg.inPoint);
      let gain = cfg.clipMuted ? 0 : cfg.clipVolume;
      if (!cfg.clipMuted && cfg.clipFadeIn > 0 && local < cfg.clipFadeIn) gain *= Math.max(0, local / cfg.clipFadeIn);
      if (!cfg.clipMuted && cfg.clipFadeOut > 0 && local > span - cfg.clipFadeOut) {
        gain *= Math.max(0, (span - local) / cfg.clipFadeOut);
      }
      const level = Math.min(1, Math.max(0, gain * master));
      const audio = audioRef.current;
      if (cfg.external && audio) {
        element.muted = true;
        audio.volume = level;
        const target = Math.max(0, cfg.audioOffset + local);
        if (Number.isFinite(audio.duration) && Math.abs(audio.currentTime - target) > 0.35) audio.currentTime = target;
        if (element.paused) audio.pause();
        else void audio.play().catch(() => undefined);
        return;
      }
      audio?.pause();
      element.muted = cfg.clipMuted;
      element.volume = cfg.clipMuted ? 0 : level;
    };

    const onMeta = () => {
      if (Number.isFinite(inPoint)) element.currentTime = inPoint;
      setMediaTime(inPoint);
    };
    const onSeeked = () => {
      armed = true;
      applyGain();
      if (autoPlay) void element.play().catch(() => undefined);
    };
    const onTime = () => {
      setMediaTime(element.currentTime);
      if (!armed) return;
      onMediaTimeRef.current(element.currentTime);
      applyGain();
      if (element.currentTime < outPoint - 0.12) held = false;
      if (!held && element.currentTime >= outPoint - 0.04) {
        held = true;
        element.pause();
        audioRef.current?.pause();
        if (autoPlay) onEndedRef.current();
      }
    };
    const onPause = () => audioRef.current?.pause();

    element.addEventListener('loadedmetadata', onMeta);
    element.addEventListener('seeked', onSeeked);
    element.addEventListener('timeupdate', onTime);
    element.addEventListener('pause', onPause);
    element.addEventListener('play', applyGain);
    if (source) element.src = source;
    else {
      element.removeAttribute('src');
      element.load();
    }

    return () => {
      element.removeEventListener('loadedmetadata', onMeta);
      element.removeEventListener('seeked', onSeeked);
      element.removeEventListener('timeupdate', onTime);
      element.removeEventListener('pause', onPause);
      element.removeEventListener('play', applyGain);
      audioRef.current?.pause();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [autoPlay, file, inPoint, outPoint, remoteUrl]);

  const hasExternal = externalAudio !== null;
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (clipMuted) {
      element.muted = true;
      element.volume = 0;
      if (audioRef.current) audioRef.current.volume = 0;
      return;
    }
    element.muted = hasExternal;
    if (!hasExternal) element.volume = Math.min(1, Math.max(0, clipVolume));
  }, [clipMuted, clipVolume, hasExternal]);

  const timeline = clipStart + (mediaTime - inPoint);
  const black = blackAmount(timeline, videoDuration, { in: fadeIn, out: fadeOut });
  const scale = boxHeight > 0 && frameHeight > 0 ? boxHeight / frameHeight : 0;

  return (
    <div className="flex min-h-0 min-w-0 flex-col" style={{ background: '#000' }}>
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <div
          ref={frameRef}
          className="relative max-h-full max-w-full"
          style={{ aspectRatio: `${frameWidth} / ${frameHeight}`, height: '100%' }}
        >
          <video
            ref={ref}
            className="h-full w-full"
            controls
            playsInline
            onError={() => {
              if (!file) setMissing(true);
            }}
            onLoadedData={() => setMissing(false)}
          />
          <div className="pointer-events-none absolute inset-0">
            {scale > 0 &&
              texts.map((item) => {
                const alpha = textAlpha(item, timeline);
                if (alpha <= 0) return null;
                return (
                  <span
                    key={item.id}
                    className="absolute whitespace-pre text-center"
                    style={{
                      ...placeText(item.position, scale),
                      color: item.color,
                      fontFamily: fontCss(item.fontFamily),
                      fontSize: item.fontSize * scale,
                      lineHeight: 1.15,
                      opacity: alpha,
                      textShadow: shadowCss(item.shadow, scale),
                    }}
                  >
                    {item.text}
                  </span>
                );
              })}
            <div className="absolute inset-0 bg-black" style={{ opacity: black }} />
          </div>
        </div>
        <audio ref={audioRef} preload="auto" />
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

function textAlpha(item: PreviewText, time: number): number {
  const local = time - item.start;
  if (local < 0 || local > item.duration) return 0;
  const fade = Math.min(item.fade, Math.max(0, item.duration / 2));
  let alpha = item.opacity;
  if (fade > 0) {
    if (local < fade) alpha *= local / fade;
    else if (local > item.duration - fade) alpha *= (item.duration - local) / fade;
  }
  if (!Number.isFinite(alpha)) return 0;
  return Math.min(1, Math.max(0, alpha));
}

function placeText(position: OverlayAnchor | OverlayPosition, scale: number): { left: number | string; top?: number | string; bottom?: number; transform: string } {
  if (position === 'top') return { left: '50%', top: 72 * scale, transform: 'translateX(-50%)' };
  if (position === 'center') return { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' };
  if (position === 'bottom') return { left: '50%', bottom: 72 * scale, transform: 'translateX(-50%)' };
  if (position.x >= 0 && position.x <= 1 && position.y >= 0 && position.y <= 1) {
    return { left: `${position.x * 100}%`, top: `${position.y * 100}%`, transform: 'translate(-50%, -50%)' };
  }
  return { left: position.x * scale, top: position.y * scale, transform: 'none' };
}

function shadowCss(shadow: TextShadow | undefined, scale: number): string {
  if (!shadow?.enabled) return 'none';
  return `${shadow.x * scale}px ${shadow.y * scale}px ${shadow.blur * scale}px ${shadow.color}`;
}
