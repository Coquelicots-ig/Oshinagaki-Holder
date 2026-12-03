import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  ImagePlus,
  Map as MapIcon,
  MapPin,
  Move,
  Pencil,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { createId, db } from '../db';
import type { CircleRecord, EventMapImage } from '../types';
import { compressMapImage } from '../utils/imageCompress';
import { formatSpaceLabel } from '../utils/spaceSort';
import {
  computeComitia158AutoPins,
  type Comitia158HallPreset,
} from '../utils/comitia158MapCoords';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { ConfirmDialog } from './ConfirmDialog';

interface MapViewerModalProps {
  eventId: string;
  eventName: string;
  circles: CircleRecord[];
  isLocked: boolean;
  onOpenOshinagaki: (circleId: string) => void;
  onRequestToggleCollected: (circle: CircleRecord) => void;
  onClose: () => void;
}

const PIN_COLOR: Record<CircleRecord['priority'], string> = {
  high: 'bg-rose-500 border-white text-white',
  medium: 'bg-amber-400 border-slate-900 text-slate-950',
  low: 'bg-sky-500 border-white text-white',
};

export function MapViewerModal({
  eventId,
  eventName,
  circles,
  isLocked,
  onOpenOshinagaki,
  onRequestToggleCollected,
  onClose,
}: MapViewerModalProps) {
  const maps =
    useLiveQuery(
      async (): Promise<EventMapImage[]> =>
        db.eventMaps.where('eventId').equals(eventId).sortBy('createdAt'),
      [eventId]
    ) ?? [];

  const [activeMapId, setActiveMapId] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [uploading, setUploading] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteMap, setConfirmDeleteMap] = useState<EventMapImage | null>(null);

  // Pin interaction states
  const [pinPlaceMode, setPinPlaceMode] = useState(false);
  const [movingCircleId, setMovingCircleId] = useState<string | null>(null);
  const [pendingCoord, setPendingCoord] = useState<{ x: number; y: number } | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [selectedCircleId, setSelectedCircleId] = useState<string | null>(null);
  const [showAutoMenu, setShowAutoMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);

  const activeMap =
    maps.find((m) => m.id === activeMapId) ?? (maps.length > 0 ? maps[0] : null);
  const mapUrl = useObjectUrl(activeMap?.blob);

  const pinsOnCurrentMap = useMemo(
    () =>
      activeMap
        ? circles.filter(
            (c) =>
              c.mapId === activeMap.id &&
              typeof c.mapX === 'number' &&
              typeof c.mapY === 'number'
          )
        : [],
    [circles, activeMap?.id]
  );

  const selectedCircle = useMemo(
    () => circles.find((c) => c.id === selectedCircleId) ?? null,
    [circles, selectedCircleId]
  );

  const movingCircle = useMemo(
    () => circles.find((c) => c.id === movingCircleId) ?? null,
    [circles, movingCircleId]
  );

  useEffect(() => {
    if (activeMap && activeMap.id !== activeMapId) {
      setActiveMapId(activeMap.id);
    }
  }, [activeMap?.id]);

  // Reset zoom & selection when switching map
  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setSelectedCircleId(null);
    setMovingCircleId(null);
  }, [activeMap?.id]);

  // Turn off edit modes if locked
  useEffect(() => {
    if (isLocked) {
      setPinPlaceMode(false);
      setMovingCircleId(null);
      setPendingCoord(null);
      setShowAutoMenu(false);
    }
  }, [isLocked]);

  // Auto-hide toast
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Escape key closes modal or sub-overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingCoord) {
        setPendingCoord(null);
      } else if (movingCircleId) {
        setMovingCircleId(null);
      } else if (showAutoMenu) {
        setShowAutoMenu(false);
      } else if (selectedCircleId) {
        setSelectedCircleId(null);
      } else if (!renamingId && !confirmDeleteMap) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, renamingId, confirmDeleteMap, pendingCoord, movingCircleId, showAutoMenu, selectedCircleId]);

  const handleUploadMaps = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.size > 0);
    if (files.length === 0) return;
    setUploading(true);
    try {
      const now = Date.now();
      let lastId: string | null = null;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const compressed = await compressMapImage(file);
        const cleanName =
          file.name.replace(/\.[^.]+$/, '').slice(0, 24) || `マップ ${maps.length + i + 1}`;
        const id = createId();
        await db.eventMaps.add({
          id,
          eventId,
          name: cleanName,
          blob: compressed.blob,
          mimeType: compressed.mimeType,
          width: compressed.width,
          height: compressed.height,
          createdAt: now + i,
        });
        lastId = id;
      }
      if (lastId) setActiveMapId(lastId);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveRename = async () => {
    if (!renamingId || !renameDraft.trim()) {
      setRenamingId(null);
      return;
    }
    await db.eventMaps.update(renamingId, { name: renameDraft.trim() });
    setRenamingId(null);
  };

  const handleDeleteMap = async (map: EventMapImage) => {
    await db.transaction('rw', db.eventMaps, db.circles, async () => {
      const linked = await db.circles.where('eventId').equals(eventId).toArray();
      const toClear = linked.filter((c) => c.mapId === map.id);
      for (const c of toClear) {
        await db.circles.update(c.id, {
          mapId: undefined,
          mapX: undefined,
          mapY: undefined,
        });
      }
      await db.eventMaps.delete(map.id);
    });
    setConfirmDeleteMap(null);
    if (activeMapId === map.id) {
      setActiveMapId(null);
    }
  };

  const handleAssignPin = async (circleId: string, coord: { x: number; y: number }) => {
    if (!activeMap) return;
    await db.circles.update(circleId, {
      mapId: activeMap.id,
      mapX: Number(coord.x.toFixed(2)),
      mapY: Number(coord.y.toFixed(2)),
      updatedAt: Date.now(),
    });
    setPendingCoord(null);
    setMovingCircleId(null);
    setSelectedCircleId(circleId);
    setPickerQuery('');
  };

  const handleRemovePin = async (circleId: string) => {
    await db.circles.update(circleId, {
      mapId: undefined,
      mapX: undefined,
      mapY: undefined,
      updatedAt: Date.now(),
    });
    setSelectedCircleId(null);
    setToast('ピンを解除したわよ。');
  };

  const handleAutoPlaceComitia158 = async (preset: Comitia158HallPreset) => {
    if (!activeMap) return;
    const updates = computeComitia158AutoPins(circles, activeMap.id, preset, false);
    setShowAutoMenu(false);
    if (updates.length === 0) {
      setToast('該当ブロックの未配置サークルが見つからなかったわ。');
      return;
    }
    const now = Date.now();
    await db.transaction('rw', db.circles, async () => {
      for (const u of updates) {
        await db.circles.update(u.id, {
          mapId: u.mapId,
          mapX: u.mapX,
          mapY: u.mapY,
          updatedAt: now,
        });
      }
    });
    setToast(`${updates.length}件をブロック位置に仮配置したわよ（ピン→移動で微調整できるわ）`);
  };

  // Touch & Mouse pan/zoom state
  const gesture = useRef({
    startX: 0,
    startY: 0,
    origOffsetX: 0,
    origOffsetY: 0,
    pinchStartDist: 0,
    pinchStartScale: 1,
    lastTapTime: 0,
    dragging: false,
    moved: false,
  });

  const clampScale = (next: number) => Math.min(6, Math.max(1, next));

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const computeImagePercentCoord = (clientX: number, clientY: number) => {
    const img = imgRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * 100;
    const y = ((clientY - rect.top) / rect.height) * 100;
    if (x < 0 || x > 100 || y < 0 || y > 100) return null;
    return { x, y };
  };

  const handleMapTapAt = (clientX: number, clientY: number) => {
    if (isLocked) return;
    if (!pinPlaceMode && !movingCircleId) return;
    const coord = computeImagePercentCoord(clientX, clientY);
    if (!coord) return;
    if (movingCircleId) {
      void handleAssignPin(movingCircleId, coord);
      setToast('ピンの位置を移動したわよ。');
    } else if (pinPlaceMode) {
      setPendingCoord(coord);
      setPickerQuery('');
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      gesture.current.pinchStartDist = Math.hypot(dx, dy);
      gesture.current.pinchStartScale = scale;
      gesture.current.dragging = false;
      gesture.current.moved = true;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (!pinPlaceMode && !movingCircleId && now - gesture.current.lastTapTime < 280) {
        if (scale > 1.1) {
          resetZoom();
        } else {
          setScale(3);
          setOffset({ x: 0, y: 0 });
        }
        gesture.current.lastTapTime = 0;
        return;
      }
      gesture.current.lastTapTime = now;
      gesture.current.startX = e.touches[0].clientX;
      gesture.current.startY = e.touches[0].clientY;
      gesture.current.origOffsetX = offset.x;
      gesture.current.origOffsetY = offset.y;
      gesture.current.dragging = true;
      gesture.current.moved = false;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && gesture.current.pinchStartDist > 0) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const next = clampScale(
        (gesture.current.pinchStartScale * dist) / gesture.current.pinchStartDist
      );
      setScale(next);
      if (next <= 1.02) setOffset({ x: 0, y: 0 });
    } else if (e.touches.length === 1 && gesture.current.dragging) {
      const dx = e.touches[0].clientX - gesture.current.startX;
      const dy = e.touches[0].clientY - gesture.current.startY;
      if (Math.hypot(dx, dy) > 8) {
        gesture.current.moved = true;
      }
      if (scale > 1.05) {
        setOffset({
          x: gesture.current.origOffsetX + dx,
          y: gesture.current.origOffsetY + dy,
        });
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!gesture.current.moved && e.changedTouches.length === 1) {
      handleMapTapAt(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
    }
    gesture.current.dragging = false;
    gesture.current.pinchStartDist = 0;
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    gesture.current.startX = e.clientX;
    gesture.current.startY = e.clientY;
    gesture.current.origOffsetX = offset.x;
    gesture.current.origOffsetY = offset.y;
    gesture.current.dragging = true;
    gesture.current.moved = false;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!gesture.current.dragging) return;
    const dx = e.clientX - gesture.current.startX;
    const dy = e.clientY - gesture.current.startY;
    if (Math.hypot(dx, dy) > 6) {
      gesture.current.moved = true;
    }
    if (scale > 1.05) {
      setOffset({
        x: gesture.current.origOffsetX + dx,
        y: gesture.current.origOffsetY + dy,
      });
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (gesture.current.dragging && !gesture.current.moved) {
      handleMapTapAt(e.clientX, e.clientY);
    }
    gesture.current.dragging = false;
  };

  const handleWheel = (e: React.WheelEvent) => {
    const delta = e.deltaY < 0 ? 0.35 : -0.35;
    setScale((prev) => {
      const next = clampScale(prev + delta);
      if (next <= 1.02) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  // Filtered circles for the pin picker (unpinned first)
  const pickerCircles = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const filtered = circles.filter((c) => {
      if (!q) return true;
      return `${c.name} ${c.author} ${formatSpaceLabel(c)}`.toLowerCase().includes(q);
    });
    return [...filtered].sort((a, b) => {
      const aPinned = a.mapId ? 1 : 0;
      const bPinned = b.mapId ? 1 : 0;
      if (aPinned !== bPinned) return aPinned - bPinned;
      return formatSpaceLabel(a).localeCompare(formatSpaceLabel(b), 'ja', { numeric: true });
    });
  }, [circles, pickerQuery]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 bg-slate-950/95 px-3 py-2.5 backdrop-blur safe-top">
        <div className="flex min-w-0 items-center gap-1.5">
          <MapIcon className="h-4 w-4 shrink-0 text-sky-400" />
          <h2 className="truncate text-sm font-bold">{eventName} マップ</h2>
          {pinsOnCurrentMap.length > 0 && (
            <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
              {pinsOnCurrentMap.length}件
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {activeMap && (
            <>
              <button
                type="button"
                onClick={() => {
                  const next = clampScale(scale - 0.8);
                  setScale(next);
                  if (next <= 1.02) setOffset({ x: 0, y: 0 });
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
                title="縮小"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={resetZoom}
                className="flex h-8 items-center gap-0.5 rounded-lg bg-slate-800 px-2 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
                title="等倍に戻す"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{Math.round(scale * 100)}%</span>
              </button>
              <button
                type="button"
                onClick={() => setScale((s) => clampScale(s + 0.8))}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
                title="拡大"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </>
          )}

          {!isLocked && (
            <label className="flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-indigo-600 px-2.5 text-xs font-bold text-white hover:bg-indigo-500">
              <ImagePlus className="h-3.5 w-3.5" />
              <span>{uploading ? '...' : '追加'}</span>
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) void handleUploadMaps(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-white hover:bg-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Hall Switcher + Pin Controls strip */}
      {maps.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/95 px-3 py-1.5">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            {maps.map((m) => {
              const selected = m.id === activeMap?.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setActiveMapId(m.id)}
                  className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-bold transition ${
                    selected
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>

          {!isLocked && activeMap && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setMovingCircleId(null);
                  setShowAutoMenu(false);
                  setPinPlaceMode((v) => !v);
                }}
                className={`flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-bold transition ${
                  pinPlaceMode
                    ? 'bg-indigo-500 text-white'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>{pinPlaceMode ? '配置中' : 'ピン配置'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPinPlaceMode(false);
                  setMovingCircleId(null);
                  setShowAutoMenu((v) => !v);
                }}
                className={`flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-bold transition ${
                  showAutoMenu
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-amber-300 hover:bg-slate-700'
                }`}
                title="COMITIA158のブロック位置へ一括仮配置"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>C158自動</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setRenamingId(activeMap.id);
                  setRenameDraft(activeMap.name);
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-800 text-slate-300 hover:bg-slate-700"
                title="マップ名を変更"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteMap(activeMap)}
                className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-800 text-rose-400 hover:bg-rose-950"
                title="このマップを削除"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* COMITIA158 Auto-place selector strip */}
      {showAutoMenu && activeMap && !isLocked && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-950/80 px-3 py-2 text-xs">
          <span className="font-semibold text-amber-200">
            このマップにCOMITIA158の未配置サークルを島単位で仮配置:
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleAutoPlaceComitia158('east123')}
              className="rounded-md bg-amber-400 px-2.5 py-1 font-bold text-slate-950 hover:bg-amber-300"
            >
              東1・2・3（あ〜ろ）
            </button>
            <button
              type="button"
              onClick={() => void handleAutoPlaceComitia158('east78')}
              className="rounded-md bg-amber-400 px-2.5 py-1 font-bold text-slate-950 hover:bg-amber-300"
            >
              東7・8（A〜Y）
            </button>
          </div>
        </div>
      )}

      {/* Mode banner (pin placement or move mode) */}
      {(pinPlaceMode || movingCircle) && !isLocked && (
        <div className="flex items-center justify-between gap-2 bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white">
          <span>
            {movingCircle
              ? `「${movingCircle.name}」の新しい位置を地図上でタップしなさい`
              : 'ピンを置きたい場所を地図上でタップしなさい（2本指で拡大移動OK）'}
          </span>
          <button
            type="button"
            onClick={() => {
              setPinPlaceMode(false);
              setMovingCircleId(null);
            }}
            className="shrink-0 rounded bg-white/20 px-2 py-0.5 text-[11px] hover:bg-white/30"
          >
            終了
          </button>
        </div>
      )}

      {/* Toast message */}
      {toast && (
        <div className="bg-emerald-600 px-3 py-1.5 text-center text-xs font-bold text-white">
          {toast}
        </div>
      )}

      {/* Rename inline bar */}
      {renamingId && (
        <div className="flex items-center gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2">
          <input
            type="text"
            autoFocus
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSaveRename();
              if (e.key === 'Escape') setRenamingId(null);
            }}
            placeholder="例: 東1・2・3ホール"
            className="flex-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white focus:border-sky-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleSaveRename()}
            className="rounded-md bg-sky-500 px-3 py-1 text-xs font-bold text-slate-950"
          >
            保存
          </button>
          <button
            type="button"
            onClick={() => setRenamingId(null)}
            className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-300"
          >
            取消
          </button>
        </div>
      )}

      {/* Main Map Stage */}
      {activeMap ? (
        <div
          className={`relative flex flex-1 touch-none items-center justify-center overflow-hidden bg-black ${
            pinPlaceMode || movingCircleId
              ? 'cursor-crosshair'
              : scale > 1.05
                ? 'cursor-grab active:cursor-grabbing'
                : 'cursor-default'
          }`}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            gesture.current.dragging = false;
          }}
          onWheel={handleWheel}
          onDoubleClick={() => {
            if (pinPlaceMode || movingCircleId) return;
            if (scale > 1.1) {
              resetZoom();
            } else {
              setScale(3);
              setOffset({ x: 0, y: 0 });
            }
          }}
        >
          {mapUrl ? (
            <div
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              }}
              className="relative inline-flex max-h-full max-w-full items-center justify-center transition-transform duration-75"
            >
              <img
                ref={imgRef}
                src={mapUrl}
                alt={activeMap.name}
                draggable={false}
                className="block max-h-[calc(100dvh-130px)] max-w-full select-none object-contain"
              />

              {/* Pins overlay (anchored strictly to the exact rendered image box) */}
              <div className="pointer-events-none absolute inset-0">
                {pinsOnCurrentMap.map((c) => {
                  const isSelected = c.id === selectedCircleId;
                  const pinScale = 1 / Math.sqrt(scale);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCircleId(c.id);
                      }}
                      onTouchEnd={(e) => {
                        e.stopPropagation();
                        if (!gesture.current.moved) {
                          setSelectedCircleId(c.id);
                        }
                      }}
                      style={{
                        left: `${c.mapX}%`,
                        top: `${c.mapY}%`,
                        transform: `translate(-50%, -50%) scale(${pinScale})`,
                      }}
                      className={`pointer-events-auto absolute flex items-center gap-0.5 rounded-full border-2 px-1.5 py-0.5 text-[10px] font-extrabold shadow-md transition ${
                        c.collected
                          ? 'border-white/80 bg-emerald-500/85 text-white opacity-75'
                          : PIN_COLOR[c.priority]
                      } ${isSelected ? 'z-20 ring-2 ring-indigo-400' : 'z-10'}`}
                      title={`${formatSpaceLabel(c)} ${c.name}`}
                    >
                      {c.collected ? (
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
                      )}
                      <span className="whitespace-nowrap leading-none">
                        {c.block && c.space ? `${c.block}${c.space}` : c.name.slice(0, 4)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-400">マップを読み込み中...</p>
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center safe-bottom">
          <div className="max-w-sm rounded-2xl border border-slate-800 bg-slate-900/90 p-6">
            <MapIcon className="mx-auto h-10 w-10 text-sky-400" />
            <h3 className="mt-3 text-base font-bold text-white">
              まだ会場マップが登録されていないわ
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              ホールごとの会場マップ画像を登録すれば、オフラインで最大6倍拡大＆目当てサークルにピンを打てるわよ（COMITIA158なら島単位の自動仮配置にも対応してるわ）。
            </p>
            {!isLocked ? (
              <label className="mt-5 flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white transition active:scale-95 hover:bg-indigo-500">
                <ImagePlus className="h-4 w-4" />
                <span>{uploading ? '読み込み中...' : 'マップ画像を追加（複数OK）'}</span>
                <input
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) void handleUploadMaps(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            ) : (
              <p className="mt-4 text-xs font-semibold text-amber-400">
                ※マップを追加するには、ヘッダーの鍵ロックを解除しなさい
              </p>
            )}
          </div>
        </div>
      )}

      {/* Selected Pin Bottom Mini-Card */}
      {selectedCircle && (
        <div className="border-t border-slate-800 bg-slate-950/95 px-3 py-3 backdrop-blur safe-bottom">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="rounded bg-indigo-500 px-1.5 py-0.5 text-[11px] font-bold text-white">
                  {formatSpaceLabel(selectedCircle)}
                </span>
                <p className="truncate text-sm font-bold text-white">{selectedCircle.name}</p>
              </div>
              <p className="mt-1 truncate text-xs text-slate-400">
                {selectedCircle.budget > 0
                  ? `予算 ¥${selectedCircle.budget.toLocaleString()}`
                  : '予算未設定'}
                {selectedCircle.memo ? ` · ${selectedCircle.memo}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedCircleId(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {selectedCircle.imageIds.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenOshinagaki(selectedCircle.id)}
                className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-500"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>お品書きを見る</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onRequestToggleCollected(selectedCircle)}
              className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold ${
                selectedCircle.collected
                  ? 'bg-emerald-500 text-white'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              <span>{selectedCircle.collected ? '回収済' : '回収済にする'}</span>
            </button>

            {!isLocked && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setPinPlaceMode(false);
                    setMovingCircleId(selectedCircle.id);
                    setSelectedCircleId(null);
                  }}
                  className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-sky-300 hover:bg-slate-700"
                >
                  <Move className="h-3.5 w-3.5" />
                  <span>移動</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRemovePin(selectedCircle.id)}
                  className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-rose-400 hover:bg-rose-950"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>ピン解除</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Circle Picker Sheet when tapping map in Pin Place Mode */}
      {pendingCoord && (
        <div
          className="fixed inset-0 z-[55] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
          onClick={() => setPendingCoord(null)}
        >
          <div
            className="flex max-h-[75dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white text-slate-900 shadow-xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h3 className="text-sm font-bold">ここに置くサークルを選びなさい</h3>
              <button
                type="button"
                onClick={() => setPendingCoord(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="border-b border-slate-200 px-3 py-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  autoFocus
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="サークル名・スペース番号で検索..."
                  className="w-full rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex-1 divide-y divide-slate-100 overflow-y-auto safe-bottom">
              {pickerCircles.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">
                  該当するサークルがないわ
                </p>
              ) : (
                pickerCircles.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => void handleAssignPin(c.id, pendingCoord)}
                    className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition hover:bg-indigo-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">
                        <span className="mr-1.5 inline-block rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-800">
                          {formatSpaceLabel(c)}
                        </span>
                        {c.name}
                      </p>
                      {c.author && (
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">{c.author}</p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        c.mapId
                          ? 'bg-slate-100 text-slate-500'
                          : 'bg-indigo-100 text-indigo-700'
                      }`}
                    >
                      {c.mapId ? '配置済(移動)' : '未配置'}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {confirmDeleteMap && (
        <ConfirmDialog
          title={`「${confirmDeleteMap.name}」を削除する？`}
          description="この会場マップ画像と、上に打たれたピンの紐づけを解除するわよ（サークル自体は消えないわ）。"
          confirmLabel="削除する"
          confirmTone="rose"
          onConfirm={() => void handleDeleteMap(confirmDeleteMap)}
          onCancel={() => setConfirmDeleteMap(null)}
        />
      )}
    </div>
  );
}
