import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Package,
  Pencil,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { CircleRecord } from '../types';
import { formatSpaceLabel } from '../utils/spaceSort';
import { toSafeHttpUrl } from '../utils/safeUrl';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { ConfirmDialog } from './ConfirmDialog';

interface OshinagakiViewerProps {
  circleId: string;
  isSingleDay: boolean;
  isLocked: boolean;
  onClose: () => void;
  onEdit: (circle: CircleRecord) => void;
}

export function OshinagakiViewer({
  circleId,
  isSingleDay,
  isLocked,
  onClose,
  onEdit,
}: OshinagakiViewerProps) {
  const circle = useLiveQuery(() => db.circles.get(circleId), [circleId]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [showDetails, setShowDetails] = useState(true);
  const [confirmingCollected, setConfirmingCollected] = useState(false);

  const imageIds = circle?.imageIds ?? [];
  const safeIndex = Math.min(activeIndex, Math.max(0, imageIds.length - 1));
  const currentImageId = imageIds[safeIndex];

  const currentImage = useLiveQuery(
    () => (currentImageId ? db.images.get(currentImageId) : undefined),
    [currentImageId]
  );
  const fullUrl = useObjectUrl(currentImage?.fullBlob);

  // Keep screen awake while viewing oshinagaki (Screen Wake Lock API)
  useEffect(() => {
    let sentinel: { release: () => Promise<void> } | null = null;
    let disposed = false;

    const acquire = async () => {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (!nav.wakeLock || disposed) return;
      try {
        sentinel = await nav.wakeLock.request('screen');
      } catch {
        // Ignore permission/low-battery rejections
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void sentinel?.release().catch(() => {});
    };
  }, []);

  // Reset zoom when switching images
  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, [safeIndex, circleId]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && safeIndex > 0) setActiveIndex((i) => i - 1);
      if (e.key === 'ArrowRight' && safeIndex < imageIds.length - 1) setActiveIndex((i) => i + 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, safeIndex, imageIds.length]);

  // Touch & pointer gesture refs
  const touchState = useRef<{
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
    pinchStartDist: number;
    pinchStartScale: number;
    lastTapTime: number;
    dragging: boolean;
  }>({
    startX: 0,
    startY: 0,
    origOffsetX: 0,
    origOffsetY: 0,
    pinchStartDist: 0,
    pinchStartScale: 1,
    lastTapTime: 0,
    dragging: false,
  });

  if (!circle) return null;

  const spaceLabel = formatSpaceLabel(circle);
  const safeSourceUrl = toSafeHttpUrl(circle.sourceUrl);
  const safeSnsUrl = toSafeHttpUrl(circle.snsUrl);

  const executeToggleCollected = async () => {
    const nextCollected = !circle.collected;
    await db.circles.update(circle.id, {
      collected: nextCollected,
      spent: nextCollected ? circle.budget : 0,
      updatedAt: Date.now(),
    });
    setConfirmingCollected(false);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchState.current.pinchStartDist = Math.hypot(dx, dy);
      touchState.current.pinchStartScale = scale;
      touchState.current.dragging = false;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - touchState.current.lastTapTime < 280) {
        // Double tap zoom toggle
        if (scale > 1.1) {
          setScale(1);
          setOffset({ x: 0, y: 0 });
        } else {
          setScale(2.4);
          setOffset({ x: 0, y: 0 });
        }
        touchState.current.lastTapTime = 0;
        return;
      }
      touchState.current.lastTapTime = now;
      touchState.current.startX = e.touches[0].clientX;
      touchState.current.startY = e.touches[0].clientY;
      touchState.current.origOffsetX = offset.x;
      touchState.current.origOffsetY = offset.y;
      touchState.current.dragging = true;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && touchState.current.pinchStartDist > 0) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const nextScale = Math.min(
        4,
        Math.max(1, (touchState.current.pinchStartScale * dist) / touchState.current.pinchStartDist)
      );
      setScale(nextScale);
      if (nextScale <= 1.02) setOffset({ x: 0, y: 0 });
    } else if (e.touches.length === 1 && touchState.current.dragging && scale > 1.05) {
      const dx = e.touches[0].clientX - touchState.current.startX;
      const dy = e.touches[0].clientY - touchState.current.startY;
      setOffset({
        x: touchState.current.origOffsetX + dx,
        y: touchState.current.origOffsetY + dy,
      });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (
      scale <= 1.05 &&
      touchState.current.dragging &&
      e.changedTouches.length === 1 &&
      imageIds.length > 1
    ) {
      const dx = e.changedTouches[0].clientX - touchState.current.startX;
      if (dx < -55 && safeIndex < imageIds.length - 1) {
        setActiveIndex((i) => i + 1);
      } else if (dx > 55 && safeIndex > 0) {
        setActiveIndex((i) => i - 1);
      }
    }
    touchState.current.dragging = false;
    touchState.current.pinchStartDist = 0;
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      {/* Top bar */}
      <div className="flex items-center justify-between gap-2 bg-slate-950/90 px-3 py-2.5 backdrop-blur safe-top">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="shrink-0 rounded bg-indigo-500 px-1.5 py-0.5 text-xs font-bold">
              {!isSingleDay && circle.day ? `${circle.day} ` : ''}
              {spaceLabel}
            </span>
            {circle.hasMailOrder && (
              <span className="flex shrink-0 items-center gap-0.5 rounded bg-teal-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                <Package className="h-2.5 w-2.5" />
                通販あり
              </span>
            )}
            <h2 className="truncate text-sm font-bold">{circle.name}</h2>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (scale > 1.1) {
                setScale(1);
                setOffset({ x: 0, y: 0 });
              } else {
                setScale(2.2);
              }
            }}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700"
            title="拡大・縮小"
          >
            {scale > 1.1 ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
          </button>
          {!isLocked && (
            <button
              type="button"
              onClick={() => onEdit(circle)}
              className="flex h-8 items-center gap-1 rounded-lg bg-slate-800 px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>編集</span>
            </button>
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

      {/* Main image stage (tapping black area outside image closes viewer when not zoomed) */}
      <div
        className="relative flex flex-1 touch-none items-center justify-center overflow-hidden bg-black"
        onClick={(e) => {
          if (e.target === e.currentTarget && scale <= 1.05) {
            onClose();
          }
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onDoubleClick={() => {
          if (scale > 1.1) {
            setScale(1);
            setOffset({ x: 0, y: 0 });
          } else {
            setScale(2.2);
            setOffset({ x: 0, y: 0 });
          }
        }}
      >
        {fullUrl ? (
          <img
            src={fullUrl}
            alt={`${circle.name}のお品書き ${safeIndex + 1}`}
            draggable={false}
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            }}
            className="max-h-full max-w-full select-none object-contain transition-transform duration-75"
          />
        ) : (
          <p className="text-sm text-slate-400">画像を読み込み中...</p>
        )}

        {/* Multi-image arrows */}
        {imageIds.length > 1 && safeIndex > 0 && (
          <button
            type="button"
            onClick={() => setActiveIndex((i) => i - 1)}
            aria-label="前の画像"
            className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs hover:bg-black/80"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}
        {imageIds.length > 1 && safeIndex < imageIds.length - 1 && (
          <button
            type="button"
            onClick={() => setActiveIndex((i) => i + 1)}
            aria-label="次の画像"
            className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs hover:bg-black/80"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}

        {/* Image pagination pill */}
        {imageIds.length > 1 && (
          <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/70 px-3 py-1 text-xs font-bold backdrop-blur-xs">
            {imageIds.map((id, idx) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === safeIndex ? 'w-5 bg-indigo-400' : 'w-2 bg-slate-500'
                }`}
                aria-label={`${idx + 1}枚目`}
              />
            ))}
            <span className="ml-1 text-[11px] text-slate-300">
              {safeIndex + 1}/{imageIds.length}
            </span>
          </div>
        )}
      </div>

      {/* Bottom quick control panel */}
      <div className="border-t border-slate-800 bg-slate-950/95 px-3 pt-2.5 pb-3 backdrop-blur safe-bottom">
        {/* Memo / Links row (collapsible) */}
        {(circle.memo || safeSourceUrl || safeSnsUrl) && (
          <div className="mb-2">
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              className="mb-1 text-[11px] font-medium text-slate-400 hover:text-slate-200"
            >
              {showDetails ? '▼ メモ・リンクを隠す' : '▲ メモ・リンクを表示'}
            </button>
            {showDetails && (
              <div className="space-y-1.5 rounded-lg bg-slate-900/90 p-2 text-xs text-slate-200">
                {circle.memo && <p className="whitespace-pre-wrap leading-snug">{circle.memo}</p>}
                {(safeSourceUrl || safeSnsUrl) && (
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {safeSourceUrl && (
                      <a
                        href={safeSourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-slate-700"
                      >
                        <ExternalLink className="h-3 w-3" />
                        元投稿を開く
                      </a>
                    )}
                    {safeSnsUrl && (
                      <a
                        href={safeSnsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] font-medium text-indigo-300 hover:bg-slate-700"
                      >
                        <ExternalLink className="h-3 w-3" />
                        サークルSNS
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Quick Collected + Budget summary row */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setConfirmingCollected(true)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold transition active:scale-95 ${
              circle.collected
                ? 'bg-emerald-500 text-white'
                : 'bg-slate-800 text-slate-200 ring-1 ring-slate-700 hover:bg-slate-700'
            }`}
          >
            <Check className="h-4 w-4 stroke-[2.75]" />
            <span>{circle.collected ? '回収済み' : '未回収（タップで回収済みにする）'}</span>
          </button>

          {circle.budget > 0 && (
            <div className="shrink-0 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-bold text-slate-200 ring-1 ring-slate-800">
              予算 ¥{circle.budget.toLocaleString()}
            </div>
          )}
        </div>
      </div>
      {confirmingCollected && (
        <ConfirmDialog
          title={
            circle.collected
              ? `「${circle.name}」を未回収に戻しますか？`
              : `「${circle.name}」を回収済みにしますか？`
          }
          description={
            circle.collected
              ? `${spaceLabel} の回収済みチェックを解除します。`
              : `${spaceLabel}${
                  circle.budget > 0
                    ? `\n予算 ¥${circle.budget.toLocaleString()} を消化済みとして計上します。`
                    : ''
                }`
          }
          confirmLabel={circle.collected ? '未回収に戻す' : '回収済みにする'}
          confirmTone={circle.collected ? 'slate' : 'emerald'}
          onConfirm={() => void executeToggleCollected()}
          onCancel={() => setConfirmingCollected(false)}
        />
      )}
    </div>
  );
}
