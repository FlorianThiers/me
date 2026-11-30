import { useRef, type MutableRefObject, type PointerEvent as ReactPointerEvent } from 'react';
import type { BlockView, TimelineMarker, TrackRow } from '../../video/layout';
import type { Selection } from '../../video/edits';
import { KIND_COLOR, STUDIO } from '../../video/studio';

interface TimelineProps {
  rows: TrackRow[];
  markers: TimelineMarker[];
  duration: number;
  pxPerSecond: number;
  playhead: number | null;
  selectedTrackId: string | null;
  selectedId: string | null;
  onPxPerSecond: (value: number) => void;
  onSelect: (selection: Selection) => void;
  onAdd: (trackId: string) => void;
  onReorder: (trackId: string, clipId: string, beforeId: string | null) => void;
  onTrimClip: (trackId: string, clipId: string, edge: 'in' | 'out', originIn: number, originOut: number, delta: number) => void;
  onTrimPlaced: (selection: Selection, edge: 'in' | 'out', originStart: number, originDuration: number, delta: number) => void;
  onMove: (selection: Selection, originStart: number, delta: number) => void;
  onToggleMute: (trackId: string, clipId: string) => void;
  onSelectMarker: (marker: TimelineMarker) => void;
}

export function Timeline({
  rows,
  markers,
  duration,
  pxPerSecond,
  playhead,
  selectedTrackId,
  selectedId,
  onPxPerSecond,
  onSelect,
  onAdd,
  onReorder,
  onTrimClip,
  onTrimPlaced,
  onMove,
  onToggleMute,
  onSelectMarker,
}: TimelineProps) {
  const width = Math.max(duration, 4) * pxPerSecond + 24;
  const dragId = useRef<string | null>(null);

  return (
    <section className="flex min-h-[200px] flex-col border-t" style={{ borderColor: STUDIO.line, background: '#101010' }}>
      <div className="flex items-center gap-3 px-3 py-1 text-xs" style={{ color: STUDIO.muted }}>
        <span>Tijdlijn</span>
        <label className="flex items-center gap-2">
          zoom
          <input
            type="range"
            min={28}
            max={220}
            value={pxPerSecond}
            onChange={(event) => onPxPerSecond(event.target.valueAsNumber)}
          />
        </label>
        <span className="font-mono">{Math.round(duration * 10) / 10}s</span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="relative" style={{ width: width + 132 }}>
          <div className="flex h-8">
            <div className="sticky left-0 w-32 shrink-0" style={{ background: '#101010' }} />
            <Ruler duration={duration} pxPerSecond={pxPerSecond} width={width} markers={markers} onSelectMarker={onSelectMarker} />
          </div>
          {playhead !== null && (
            <div
              className="pointer-events-none absolute bottom-0 top-8 z-20 w-px"
              style={{ left: 128 + playhead * pxPerSecond, background: STUDIO.accent }}
            />
          )}
          {rows.map((row) => (
            <TrackLane
              key={row.track.id}
              row={row}
              pxPerSecond={pxPerSecond}
              width={width}
              selected={selectedTrackId === row.track.id ? selectedId : null}
              dragId={dragId}
              onSelect={onSelect}
              onAdd={onAdd}
              onReorder={onReorder}
              onTrimClip={onTrimClip}
              onTrimPlaced={onTrimPlaced}
              onMove={onMove}
              onToggleMute={onToggleMute}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function Ruler({
  duration,
  pxPerSecond,
  width,
  markers,
  onSelectMarker,
}: {
  duration: number;
  pxPerSecond: number;
  width: number;
  markers: TimelineMarker[];
  onSelectMarker: (marker: TimelineMarker) => void;
}) {
  const step = pxPerSecond >= 70 ? 1 : 5;
  const marks: number[] = [];
  for (let second = 0; second <= duration + 0.01; second += step) marks.push(Math.round(second * 1000) / 1000);
  return (
    <div className="relative h-8" style={{ width }}>
      {marks.map((second) => (
        <span
          key={second}
          className="absolute top-0 font-mono text-[10px]"
          style={{ left: second * pxPerSecond, color: STUDIO.muted }}
        >
          {second}s
        </span>
      ))}
      {markers.map((marker) => (
        <button
          key={marker.key}
          type="button"
          className="absolute top-3 z-10 -translate-x-1/2 text-xs leading-none"
          style={{ left: marker.t * pxPerSecond, color: marker.color }}
          title={`${marker.label} · ${Math.round(marker.t * 100) / 100}s`}
          onClick={() => onSelectMarker(marker)}
        >
          ⚑
        </button>
      ))}
    </div>
  );
}

function TrackLane({
  row,
  pxPerSecond,
  width,
  selected,
  dragId,
  onSelect,
  onAdd,
  onReorder,
  onTrimClip,
  onTrimPlaced,
  onMove,
  onToggleMute,
}: {
  row: TrackRow;
  pxPerSecond: number;
  width: number;
  selected: string | null;
  dragId: MutableRefObject<string | null>;
  onSelect: (selection: Selection) => void;
  onAdd: (trackId: string) => void;
  onReorder: TimelineProps['onReorder'];
  onTrimClip: TimelineProps['onTrimClip'];
  onTrimPlaced: TimelineProps['onTrimPlaced'];
  onMove: TimelineProps['onMove'];
  onToggleMute: TimelineProps['onToggleMute'];
}) {
  const sequence = row.blocks.some((block) => block.mode === 'sequence');
  const end = row.blocks.reduce((max, block) => Math.max(max, block.start + block.duration), 0);
  return (
    <div className="flex border-t" style={{ borderColor: STUDIO.line, height: row.track.role === 'video' ? 58 : 42 }}>
      <div
        className="sticky left-0 z-10 flex w-32 shrink-0 items-center justify-between border-r px-2 text-xs"
        style={{ background: STUDIO.panel, borderColor: STUDIO.line, color: STUDIO.text }}
      >
        <span className="truncate">{row.track.name}</span>
        <button type="button" className="px-1 text-base leading-none" style={{ color: STUDIO.accent }} onClick={() => onAdd(row.track.id)} aria-label={`Blok toevoegen op ${row.track.name}`}>
          +
        </button>
      </div>
      <div className="relative" style={{ width }}>
        {row.blocks.map((block) => (
          <ClipBlock
            key={block.id}
            block={block}
            pxPerSecond={pxPerSecond}
            selected={selected === block.id}
            onSelect={() => onSelect(selectionOf(block))}
            onReorder={onReorder}
            onTrimClip={onTrimClip}
            onTrimPlaced={onTrimPlaced}
            onMove={onMove}
            onToggleMute={onToggleMute}
            dragId={dragId}
          />
        ))}
        {sequence && (
          <div
            className="absolute top-1 bottom-1 w-4"
            style={{ left: end * pxPerSecond }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const clipId = event.dataTransfer.getData('text/plain') || dragId.current;
              if (clipId) onReorder(row.track.id, clipId, null);
            }}
          />
        )}
      </div>
    </div>
  );
}

function ClipBlock({
  block,
  pxPerSecond,
  selected,
  onSelect,
  onReorder,
  onTrimClip,
  onTrimPlaced,
  onMove,
  onToggleMute,
  dragId,
}: {
  block: BlockView;
  pxPerSecond: number;
  selected: boolean;
  onSelect: () => void;
  onReorder: TimelineProps['onReorder'];
  onTrimClip: TimelineProps['onTrimClip'];
  onTrimPlaced: TimelineProps['onTrimPlaced'];
  onMove: TimelineProps['onMove'];
  onToggleMute: TimelineProps['onToggleMute'];
  dragId: MutableRefObject<string | null>;
}) {
  const selection = selectionOf(block);
  const background = block.kind ? KIND_COLOR[block.kind] : block.role === 'music' ? '#3a3a3a' : '#4a3f2a';

  const beginTrim = (event: ReactPointerEvent, edge: 'in' | 'out') => {
    event.stopPropagation();
    event.preventDefault();
    const startX = event.clientX;
    const move = (pointer: PointerEvent) => {
      const delta = (pointer.clientX - startX) / pxPerSecond;
      if (block.role === 'video') onTrimClip(block.trackId, block.id, edge, block.inPoint, block.outPoint, delta);
      else onTrimPlaced(selection, edge, block.start, block.duration, delta);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const beginMove = (event: ReactPointerEvent) => {
    if (block.mode !== 'placed') return;
    if ((event.target as HTMLElement).dataset.trim) return;
    const startX = event.clientX;
    let moved = false;
    const move = (pointer: PointerEvent) => {
      const delta = (pointer.clientX - startX) / pxPerSecond;
      if (Math.abs(pointer.clientX - startX) < 3) return;
      moved = true;
      onMove(selection, block.start, delta);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (!moved) onSelect();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      draggable={block.mode === 'sequence'}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onSelect();
      }}
      onPointerDown={beginMove}
      onDragStart={(event) => {
        if ((event.target as HTMLElement).dataset.trim) {
          event.preventDefault();
          return;
        }
        dragId.current = block.id;
        event.dataTransfer.setData('text/plain', block.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(event) => {
        if (block.mode === 'sequence') event.preventDefault();
      }}
      onDrop={(event) => {
        if (block.mode !== 'sequence') return;
        event.preventDefault();
        const clipId = event.dataTransfer.getData('text/plain') || dragId.current;
        if (clipId && clipId !== block.id) onReorder(block.trackId, clipId, block.id);
      }}
      className="absolute top-1 bottom-1 overflow-hidden rounded-sm text-left"
      style={{
        left: block.start * pxPerSecond,
        width: Math.max(block.duration * pxPerSecond, 10),
        background,
        outline: selected ? `1px solid ${STUDIO.accent}` : '1px solid transparent',
        boxShadow: block.transition ? `inset -3px 0 0 ${STUDIO.accent}` : undefined,
      }}
    >
      <span className="block truncate px-2 pt-1 pr-10 text-[11px] text-white">{block.label}</span>
      <span className="block truncate px-2 text-[10px] text-white/70">{block.muted ? 'gedempt' : block.detail}</span>
      {block.role === 'video' && (
        <button
          type="button"
          className="absolute right-2 top-1 text-[10px] text-white"
          aria-label={block.muted ? 'Geluid aan' : 'Mute'}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onToggleMute(block.trackId, block.id);
          }}
          onDragStart={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          {block.muted ? 'aan' : 'mute'}
        </button>
      )}
      {block.role !== 'music' && (
        <span
          data-trim="in"
          className="absolute bottom-0 left-0 top-0 w-1.5 cursor-ew-resize"
          onPointerDown={(event) => beginTrim(event, 'in')}
        />
      )}
      <span
        data-trim="out"
        className="absolute bottom-0 right-0 top-0 w-1.5 cursor-ew-resize"
        onPointerDown={(event) => beginTrim(event, 'out')}
      />
    </div>
  );
}

function selectionOf(block: BlockView): Selection {
  switch (block.role) {
    case 'overlay':
      return { kind: 'overlay', trackId: block.trackId, itemId: block.id };
    case 'music':
      return { kind: 'music', trackId: block.trackId, clipId: block.id };
    case 'video':
      return { kind: 'clip', trackId: block.trackId, clipId: block.id };
    default: {
      const never: never = block.role;
      return never;
    }
  }
}
