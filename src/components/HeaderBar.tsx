import { ChevronDown, Database, Lock, Map as MapIcon, Plus, Unlock } from 'lucide-react';
import type { CircleRecord, EventRecord } from '../types';

interface HeaderBarProps {
  currentEvent: EventRecord | null;
  circles: CircleRecord[];
  mapsCount: number;
  isLocked: boolean;
  onToggleLock: () => void;
  onOpenMaps: () => void;
  onOpenEvents: () => void;
  onOpenData: () => void;
  onAddCircle: () => void;
}

export function HeaderBar({
  currentEvent,
  circles,
  mapsCount,
  isLocked,
  onToggleLock,
  onOpenMaps,
  onOpenEvents,
  onOpenData,
  onAddCircle,
}: HeaderBarProps) {
  const totalCount = circles.length;
  const collectedCount = circles.filter((c) => c.collected).length;
  const totalBudget = circles.reduce((sum, c) => sum + (c.budget || 0), 0);
  const totalSpent = circles.reduce((sum, c) => sum + (c.spent || 0), 0);
  const waitingCount = circles.filter(
    (c) => c.imageIds.length === 0 && c.oshinagakiStatus === 'waiting'
  ).length;

  return (
    <header className="sticky top-0 z-30 bg-slate-900 text-white shadow-sm safe-top">
      <div className="mx-auto max-w-6xl px-3 pt-2.5 pb-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenEvents}
            className="flex min-w-0 items-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-1.5 text-left transition active:scale-95 hover:bg-slate-700"
          >
            <span className="truncate text-sm font-bold tracking-tight">
              {currentEvent?.name ?? 'イベント未設定'}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenMaps}
              aria-label="会場マップを開く"
              className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-sky-300 transition active:scale-95 hover:bg-slate-700"
              title="会場マップを開く"
            >
              <MapIcon className="h-4 w-4" />
              {mapsCount > 0 && (
                <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-sky-400" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleLock}
              aria-label={isLocked ? '編集ロックを解除' : '編集ロックをかける'}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition active:scale-95 ${
                isLocked
                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
              title={isLocked ? '編集ロックを解除' : '編集ロックをかける（誤編集防止）'}
            >
              {isLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenData}
              className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition active:scale-95 hover:bg-slate-700"
              title="URL一括・CSV取り込み・バックアップ"
            >
              <Database className="h-3.5 w-3.5" />
              <span>一括/保存</span>
            </button>
            {!isLocked && (
              <button
                type="button"
                onClick={onAddCircle}
                className="flex items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1.5 text-xs font-bold text-white transition active:scale-95 hover:bg-indigo-400"
              >
                <Plus className="h-4 w-4" />
                <span>追加</span>
              </button>
            )}
          </div>
        </div>

        {/* Compact budget & progress bar */}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
          <span>
            回収{' '}
            <strong className="font-bold text-emerald-400">
              {collectedCount}/{totalCount}
            </strong>
          </span>
          {waitingCount > 0 && (
            <span>
              待ち <strong className="font-bold text-amber-300">{waitingCount}</strong>
            </span>
          )}
          <span>
            予算{' '}
            <strong className="font-semibold text-white">
              ¥{totalBudget.toLocaleString()}
            </strong>
          </span>
          <span>
            支払済{' '}
            <strong className="font-semibold text-sky-300">
              ¥{totalSpent.toLocaleString()}
            </strong>
          </span>
          {totalBudget > 0 && (
            <span className="text-slate-400">
              (残 ¥{Math.max(0, totalBudget - totalSpent).toLocaleString()})
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
