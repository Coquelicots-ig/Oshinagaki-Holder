import { useEffect, useRef, useState } from 'react';
import {
  ImagePlus,
  Map as MapIcon,
  Pencil,
  RotateCcw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { createId, db } from '../db';
import type { EventMapImage } from '../types';
import { compressMapImage } from '../utils/imageCompress';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { ConfirmDialog } from './ConfirmDialog';

interface MapViewerModalProps {
  eventId: string;
  eventName: string;
  isLocked: boolean;
  onClose: () => void;
}

export function MapViewerModal({
  eventId,
  eventName,
  isLocked,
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

  const activeMap =
    maps.find((m) => m.id === activeMapId) ?? (maps.length > 0 ? maps[0] : null);
  const mapUrl = useObjectUrl(activeMap?.blob);

  useEffect(() => {
    if (activeMap && activeMap.id !== activeMapId) {
      setActiveMapId(activeMap.id);
    }
  }, [activeMap?.id]);

  // Reset zoom when switching map
  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, [activeMap?.id]);

  // Escape key closes modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !renamingId && !confirmDeleteMap) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, renamingId, confirmDeleteMap]);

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
    await db.eventMaps.delete(map.id);
    setConfirmDeleteMap(null);
    if (activeMapId === map.id) {
      setActiveMapId(null);
    }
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
  });

  const clampScale = (next: number) => Math.min(6, Math.max(1, next));

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      gesture.current.pinchStartDist = Math.hypot(dx, dy);
      gesture.current.pinchStartScale = scale;
      gesture.current.dragging = false;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - gesture.current.lastTapTime < 280) {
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
    } else if (e.touches.length === 1 && gesture.current.dragging && scale > 1.05) {
      const dx = e.touches[0].clientX - gesture.current.startX;
      const dy = e.touches[0].clientY - gesture.current.startY;
      setOffset({
        x: gesture.current.origOffsetX + dx,
        y: gesture.current.origOffsetY + dy,
      });
    }
  };

  const handleTouchEnd = () => {
    gesture.current.dragging = false;
    gesture.current.pinchStartDist = 0;
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (scale <= 1.05) return;
    e.preventDefault();
    gesture.current.startX = e.clientX;
    gesture.current.startY = e.clientY;
    gesture.current.origOffsetX = offset.x;
    gesture.current.origOffsetY = offset.y;
    gesture.current.dragging = true;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!gesture.current.dragging || scale <= 1.05) return;
    setOffset({
      x: gesture.current.origOffsetX + (e.clientX - gesture.current.startX),
      y: gesture.current.origOffsetY + (e.clientY - gesture.current.startY),
    });
  };

  const handleMouseUp = () => {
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

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 bg-slate-950/95 px-3 py-2.5 backdrop-blur safe-top">
        <div className="flex min-w-0 items-center gap-1.5">
          <MapIcon className="h-4 w-4 shrink-0 text-sky-400" />
          <h2 className="truncate text-sm font-bold">{eventName} 会場マップ</h2>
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
              <span>{uploading ? '処理中...' : '追加'}</span>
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

      {/* Hall / Map Switcher strip */}
      {maps.length > 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/95 px-3 py-1.5">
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
            scale > 1.05 ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
          }`}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
          onDoubleClick={() => {
            if (scale > 1.1) {
              resetZoom();
            } else {
              setScale(3);
              setOffset({ x: 0, y: 0 });
            }
          }}
        >
          {mapUrl ? (
            <img
              src={mapUrl}
              alt={activeMap.name}
              draggable={false}
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              }}
              className="max-h-full max-w-full select-none object-contain transition-transform duration-75"
            />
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
              ホールごとの会場マップ画像を登録しておけば、現地でオフラインのまま最大6倍まで拡大して見られるわよ（ZIPバックアップにも一緒に保存されるわ）。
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

      {confirmDeleteMap && (
        <ConfirmDialog
          title={`「${confirmDeleteMap.name}」を削除する？`}
          description="この会場マップ画像を端末から削除するわよ。"
          confirmLabel="削除する"
          confirmTone="rose"
          onConfirm={() => void handleDeleteMap(confirmDeleteMap)}
          onCancel={() => setConfirmDeleteMap(null)}
        />
      )}
    </div>
  );
}
