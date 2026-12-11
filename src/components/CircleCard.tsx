import { Check, Clock, ExternalLink, Images, Package } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { CircleRecord } from '../types';
import { formatSpaceLabel } from '../utils/spaceSort';
import { toSafeHttpUrl } from '../utils/safeUrl';
import { useObjectUrl } from '../hooks/useObjectUrl';

interface CircleCardProps {
  circle: CircleRecord;
  isSingleDay: boolean;
  isLocked: boolean;
  onOpenViewer: (circle: CircleRecord) => void;
  onOpenEdit: (circle: CircleRecord) => void;
  onToggleCollected: (circle: CircleRecord) => void;
}

const PRIORITY_DOT: Record<CircleRecord['priority'], string> = {
  high: 'bg-rose-500',
  medium: 'bg-amber-400',
  low: 'bg-slate-400',
};

export function CircleCard({
  circle,
  isSingleDay,
  isLocked,
  onOpenViewer,
  onOpenEdit,
  onToggleCollected,
}: CircleCardProps) {
  const firstImageId = circle.imageIds[0];
  const firstImage = useLiveQuery(
    () => (firstImageId ? db.images.get(firstImageId) : undefined),
    [firstImageId]
  );
  const thumbUrl = useObjectUrl(firstImage?.thumbBlob);
  const hasImages = circle.imageIds.length > 0;
  const isWaiting = circle.oshinagakiStatus === 'waiting';
  const isNoMenu = circle.oshinagakiStatus === 'none';
  const spaceLabel = formatSpaceLabel(circle);
  const directXUrl = toSafeHttpUrl(circle.snsUrl) ?? toSafeHttpUrl(circle.sourceUrl);

  const handleCardClick = () => {
    if (!isLocked) {
      onOpenEdit(circle);
      return;
    }
    if (hasImages) {
      onOpenViewer(circle);
    }
  };

  const isInteractive = !isLocked || hasImages;

  if (hasImages) {
    return (
      <div
        onClick={handleCardClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCardClick();
          }
        }}
        className={`group relative aspect-[3/4] cursor-pointer overflow-hidden rounded-xl bg-slate-200 shadow-sm transition active:scale-[0.98] ${
          circle.collected
            ? 'ring-2 ring-emerald-500/80'
            : isWaiting
              ? 'ring-2 ring-amber-400'
              : 'ring-1 ring-slate-900/10'
        }`}
      >
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={`${circle.name}のお品書き`}
            loading="lazy"
            className={`h-full w-full object-cover transition duration-200 ${
              circle.collected ? 'opacity-65 grayscale-[30%]' : 'group-hover:scale-[1.02]'
            }`}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-slate-200 text-xs text-slate-400">
            読込中...
          </div>
        )}

        {/* Top-left: Day & Space pill + Priority dot + Waiting/None badge */}
        <div className="absolute top-1.5 left-1.5 flex max-w-[75%] flex-wrap items-center gap-1">
          <span className="flex items-center gap-1 rounded-md bg-slate-900/85 px-1.5 py-0.5 text-[11px] font-bold tracking-tight text-white backdrop-blur-xs">
            <span className={`h-1.5 w-1.5 rounded-full ${PRIORITY_DOT[circle.priority]}`} />
            {!isSingleDay && circle.day ? `${circle.day.replace('日目', '日')} ` : ''}
            {spaceLabel}
          </span>
          {isWaiting && (
            <span className="flex items-center gap-0.5 rounded-md bg-amber-400/95 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950 shadow-xs">
              <Clock className="h-2.5 w-2.5" />
              お品書き待ち
            </span>
          )}
          {isNoMenu && (
            <span className="rounded-md bg-slate-700/90 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
              出さない
            </span>
          )}
          {circle.hasMailOrder && (
            <span className="flex items-center gap-0.5 rounded-md bg-teal-500/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
              <Package className="h-2.5 w-2.5" />
              通販あり
            </span>
          )}
        </div>

        {/* Top-right: Collected quick toggle & multi-image count */}
        <div className="absolute top-1.5 right-1.5 flex flex-col items-end gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollected(circle);
            }}
            aria-label={circle.collected ? '回収済を解除' : '回収済にする'}
            className={`flex h-7 w-7 items-center justify-center rounded-full shadow transition active:scale-90 ${
              circle.collected
                ? 'bg-emerald-500 text-white'
                : 'bg-slate-900/55 text-white/85 backdrop-blur-xs hover:bg-slate-900/80'
            }`}
          >
            <Check className="h-4 w-4 stroke-[2.75]" />
          </button>
          {circle.imageIds.length > 1 && (
            <span className="flex items-center gap-0.5 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              <Images className="h-2.5 w-2.5" />
              {circle.imageIds.length}
            </span>
          )}
        </div>

        {/* Bottom gradient overlay with Circle Name, Budget & Direct X link */}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/60 to-transparent px-2 pt-7 pb-2 text-white">
          <div className="flex items-end justify-between gap-1.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold leading-snug">{circle.name}</p>
              <p className="mt-0.5 truncate text-[10px] text-slate-200">
                {circle.budget > 0
                  ? `予算 ¥${circle.budget.toLocaleString()}`
                  : circle.author || '予算未設定'}
              </p>
            </div>
            {directXUrl && (
              <a
                href={directXUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/90 text-slate-900 shadow-xs transition active:scale-90 hover:bg-white"
                title="Xを開く"
                aria-label="Xを開く"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Text card for circles without images (waiting / none)
  return (
    <div
      onClick={isInteractive ? handleCardClick : undefined}
      role={isInteractive ? 'button' : undefined}
      tabIndex={isInteractive ? 0 : undefined}
      onKeyDown={
        isInteractive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleCardClick();
              }
            }
          : undefined
      }
      className={`relative flex aspect-[3/4] flex-col justify-between overflow-hidden rounded-xl border-2 border-dashed p-2.5 transition ${
        isInteractive ? 'cursor-pointer active:scale-[0.98]' : 'cursor-default'
      } ${
        circle.collected
          ? 'border-emerald-300 bg-emerald-50/50 opacity-75'
          : isWaiting
            ? 'border-amber-300 bg-amber-50/60 hover:bg-amber-50'
            : 'border-slate-300 bg-white hover:bg-slate-50'
      }`}
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-1">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <span className={`h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOT[circle.priority]}`} />
            <span className="truncate text-[11px] font-bold text-slate-700">
              {!isSingleDay && circle.day ? `${circle.day.replace('日目', '日')} ` : ''}
              {spaceLabel}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            <span
              className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                isWaiting
                  ? 'bg-amber-200/80 text-amber-900'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {isWaiting && <Clock className="h-2.5 w-2.5" />}
              {isWaiting ? 'お品書き待ち' : '出さない'}
            </span>
            {circle.hasMailOrder && (
              <span className="inline-flex items-center gap-0.5 rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                <Package className="h-2.5 w-2.5" />
                通販あり
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollected(circle);
          }}
          aria-label={circle.collected ? '回収済を解除' : '回収済にする'}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition active:scale-90 ${
            circle.collected
              ? 'border-emerald-500 bg-emerald-500 text-white'
              : 'border-slate-300 bg-white text-slate-400 hover:border-slate-400'
          }`}
        >
          <Check className="h-4 w-4 stroke-[2.75]" />
        </button>
      </div>

      {/* Center: Circle Name + Author + Memo */}
      <div className="my-auto py-1">
        <p className="line-clamp-2 text-sm font-extrabold leading-tight text-slate-900">
          {circle.name}
        </p>
        {circle.author && (
          <p className="mt-0.5 truncate text-[11px] text-slate-500">{circle.author}</p>
        )}
        {circle.memo && (
          <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-slate-600">
            {circle.memo}
          </p>
        )}
      </div>

      {/* Footer: Budget + Direct X link only */}
      <div className="flex items-center justify-between gap-1 border-t border-slate-200/70 pt-1.5 text-[11px]">
        <span className="truncate font-semibold text-slate-700">
          {circle.budget > 0 ? `予算 ¥${circle.budget.toLocaleString()}` : '予算未設定'}
        </span>
        {directXUrl && (
          <a
            href={directXUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white text-slate-700 shadow-xs ring-1 ring-slate-200 transition active:scale-90 hover:text-indigo-600"
            title="Xを開く"
            aria-label="Xを開く"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    </div>
  );
}
