/** Projectbestand voor de lokale videotool. Na openen is `schemaVersion` 2. */

export const CLIP_KINDS = ['talk', 'bed', 'vtalk', 'vbed'] as const;
export type ClipKind = (typeof CLIP_KINDS)[number];

export const TRANSITION_TYPES = ['cut', 'crossfade', 'dip-to-black'] as const;
export type TransitionType = (typeof TRANSITION_TYPES)[number];

export const OVERLAY_ANCHORS = ['top', 'center', 'bottom'] as const;
export type OverlayAnchor = (typeof OVERLAY_ANCHORS)[number];

export interface Fps {
  num: number;
  den: number;
}

export interface Resolution {
  width: number;
  height: number;
}

export interface ProjectMeta {
  title: string;
  resolution: Resolution;
  fps: Fps;
  sourceDir: string;
  proxyDir: string;
}

export interface LoudnormTarget {
  /** Integrated loudness, LUFS. Talk -16, bed -32. */
  integrated: number;
  /** True peak, dBTP. */
  truePeak: number;
  lra: number;
}

export interface ColorGrade {
  /** ffmpeg eq brightness, typisch -1 tot 1. 0 is neutraal. */
  brightness: number;
  /** ffmpeg eq contrast. 1 is neutraal. */
  contrast: number;
  /** ffmpeg eq saturation. 1 is neutraal. */
  saturation: number;
  /** ffmpeg eq gamma. 1 is neutraal. */
  gamma: number;
  /** Pad naar een .cube. Opgeslagen in v1, nog niet toegepast bij render. */
  lut?: string | null;
}

export interface Effect {
  id: string;
  type: string;
  params: Record<string, string | number | boolean>;
  enabled?: boolean;
}

export interface ClipAudio {
  volume: number;
  fadeIn: number;
  fadeOut: number;
  /** Stil in preview en render. `volume` blijft staan. */
  muted: boolean;
}

export interface Marker {
  /** Seconden. Op een clip: in de bron (dezelfde klok als `in`/`out`). Op het project: op de tijdlijn. */
  t: number;
  label: string;
  color?: string;
}

export interface TextShadow {
  enabled: boolean;
  color: string;
  /** Pixels. De preview gebruikt CSS `text-shadow`. drawtext heeft geen blur. */
  blur: number;
  /** Horizontale offset in pixels (`shadowx`). */
  x: number;
  /** Verticale offset in pixels (`shadowy`). */
  y: number;
}

export interface FadeToBlack {
  /** Seconden vanaf het begin van de video. 0 is uit. */
  in: number;
  /** Seconden tot het einde van de video. 0 is uit. */
  out: number;
}

export interface VideoClip {
  id: string;
  /** Relatief t.o.v. `meta.sourceDir`. */
  file: string;
  /** Seconden binnen de bron. */
  in: number;
  out: number;
  kind: ClipKind;
  note?: string;
  /**
   * Start op de tijdlijn. Op de basis-track wordt dit genegeerd:
   * die clips liggen aaneengesloten, rekening houdend met overgangen.
   */
  start?: number;
  opacity?: number;
  /** `null` of weggelaten: erf de globale kleur. */
  color?: Partial<ColorGrade> | null;
  audio: ClipAudio;
  /**
   * Los audiobestand, relatief t.o.v. `sourceDir`. Vervangt de audio van `file`
   * in preview en in de basis-track-render.
   */
  audioSrc?: string;
  /** Seconden in `audioSrc` waar deze clip begint. */
  audioOffset?: number;
  markers: Marker[];
  effects?: Effect[];
}

export interface VideoTrack {
  id: string;
  role: 'video';
  name: string;
  z: number;
  opacity: number;
  clips: VideoClip[];
}

export interface OverlayPosition {
  x: number;
  y: number;
}

export interface TextOverlay {
  id: string;
  text: string;
  /** Seconden op de tijdlijn. */
  start: number;
  duration: number;
  /**
   * `top` / `center` / `bottom`, of `{x,y}`.
   * Beide waarden in 0..1 zijn fracties van het kader; daarboven pixels.
   */
  position: OverlayAnchor | OverlayPosition;
  fontSize: number;
  fontFamily?: string;
  color: string;
  /** Fade-in én fade-out, in seconden. */
  fade: number;
  opacity?: number;
  shadow?: TextShadow;
}

export interface OverlayTrack {
  id: string;
  role: 'overlay';
  name: string;
  z: number;
  opacity: number;
  items: TextOverlay[];
}

export interface MusicClip {
  id: string;
  file: string;
  start: number;
  duration: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  duckUnderTalk: boolean;
  /** Vermenigvuldiger tijdens talk/vtalk, bv. 0.22. */
  duckTo?: number;
}

export interface MusicTrack {
  id: string;
  role: 'music';
  name: string;
  clips: MusicClip[];
}

export type ProjectTrack = VideoTrack | OverlayTrack | MusicTrack;

export interface Transition {
  id: string;
  type: TransitionType;
  duration: number;
  fromClipId: string;
  toClipId: string;
}

export interface TextStyle {
  fontFamily: string;
  fontSize: number;
  color: string;
  fade: number;
  position: OverlayAnchor;
}

export interface MusicDefaults {
  volume: number;
  fadeIn: number;
  fadeOut: number;
  duckUnderTalk: boolean;
  duckTo: number;
}

export interface ProjectDefaults {
  text: TextStyle;
  transition: { type: TransitionType; duration: number };
  music: MusicDefaults;
}

export interface AudioMix {
  talk: LoudnormTarget;
  bed: LoudnormTarget;
}

export interface VideoProject {
  schemaVersion: 2;
  meta: ProjectMeta;
  styleId?: string | null;
  color: ColorGrade;
  audio: AudioMix;
  defaults?: ProjectDefaults;
  tracks: ProjectTrack[];
  transitions: Transition[];
  effects: Effect[];
  /** Markeringen op de tijdlijn, los van de clips. */
  markers: Marker[];
  fadeToBlack: FadeToBlack;
}

export interface StylePreset {
  id: string;
  name: string;
  color: ColorGrade;
  text: TextStyle;
  transition: { type: TransitionType; duration: number };
  music: MusicDefaults;
  audio: AudioMix;
}

export type ParseResult =
  | { ok: true; project: VideoProject }
  | { ok: false; errors: string[] };

export type StyleParseResult =
  | { ok: true; style: StylePreset }
  | { ok: false; errors: string[] };

export interface Placement {
  clip: VideoClip;
  start: number;
  duration: number;
  transitionOut: Transition | null;
}

export interface PlacementResult {
  items: Placement[];
  duration: number;
}

export interface TalkInterval {
  start: number;
  end: number;
  clipId: string;
}

export interface RenderStep {
  id: string;
  args: string[];
  concatList?: string;
  concatPath?: string;
}

export interface RenderPlan {
  ok: true;
  steps: RenderStep[];
  warnings: string[];
  duration: number;
  outputPath: string;
}

export type RenderPlanResult = RenderPlan | { ok: false; errors: string[] };

export interface ImportCutlistInput {
  csv: string;
  clipMap: Record<string, string>;
  overlayTexts?: string[];
  meta?: {
    title?: string;
    sourceDir?: string;
    proxyDir?: string;
    fps?: Fps;
    resolution?: Resolution;
  };
  style?: StylePreset | null;
}

export type ImportCutlistResult = ParseResult;
