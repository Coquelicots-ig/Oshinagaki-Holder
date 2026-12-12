import { useMemo } from 'react';
import { FileSpreadsheet, Plus, Sparkles } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { CircleRecord } from '../types';
import { CircleCard } from './CircleCard';
import type { DataModalTab } from './DataModal';
import type { GridCols } from './FilterBar';

interface CircleGridProps {
  circles: CircleRecord[];
  totalInEvent: number;
  isSingleDay: boolean;
  isLocked: boolean;
  gridCols: GridCols;
  onOpenViewer: (circle: CircleRecord) => void;
  onOpenEdit: (circle: CircleRecord) => void;
  onToggleCollected: (circle: CircleRecord) => void;
  onAddCircle: () => void;
  onOpenData: (tab?: DataModalTab) => void;
  onInsertSample: () => void;
  insertingSample?: boolean;
  onResetFilter: () => void;
}

const GRID_CLASS_MAP: Record<GridCols, string> = {
  2: 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5',
  3: 'grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6',
  4: 'grid grid-cols-4 gap-1 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8',
};

export function CircleGrid({
  circles,
  totalInEvent,
  isSingleDay,
  isLocked,
  gridCols,
  onOpenViewer,
  onOpenEdit,
  onToggleCollected,
  onAddCircle,
  onOpenData,
  onInsertSample,
  insertingSample = false,
  onResetFilter,
}: CircleGridProps) {
  // Batch-load first thumbnail blobs in a single IndexedDB query (eliminates N+1 subscriptions)
  const firstImageIds = useMemo(
    () =>
      Array.from(
        new Set(circles.map((c) => c.imageIds[0]).filter((id): id is string => Boolean(id)))
      ),
    [circles]
  );
  const firstIdsKey = firstImageIds.join(',');
  const thumbMap =
    useLiveQuery(async () => {
      const map = new Map<string, Blob>();
      if (firstImageIds.length === 0) return map;
      const imgs = await db.images.bulkGet(firstImageIds);
      for (const img of imgs) {
        if (img?.thumbBlob) {
          map.set(img.id, img.thumbBlob);
        }
      }
      return map;
    }, [firstIdsKey]) ?? new Map<string, Blob>();

  if (totalInEvent === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-bold text-slate-900">まだサークルが登録されていません</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
            お品書き画像があるサークルはサムネイルで、未登録のサークルは文字カードで一覧に並びます。
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={onAddCircle}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition active:scale-[0.98] hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              サークルを手動追加
            </button>
            <button
              type="button"
              onClick={() => onOpenData('csv')}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition active:scale-[0.98] hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-4 w-4 text-slate-500" />
              WebカタログCSVを取り込む
            </button>
            <button
              type="button"
              disabled={insertingSample}
              onClick={onInsertSample}
              className="mt-1 flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-600 transition active:scale-[0.98] hover:bg-slate-200 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              {insertingSample ? 'デモデータを作成中...' : 'デモデータ（5件）を入れて試す'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (circles.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 text-center">
        <p className="text-sm font-medium text-slate-600">条件に合うサークルが見つかりません</p>
        <button
          type="button"
          onClick={onResetFilter}
          className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700"
        >
          絞り込みをリセット
        </button>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-2.5 pt-2.5 pb-24">
      <div className={GRID_CLASS_MAP[gridCols]}>
        {circles.map((circle) => (
          <CircleCard
            key={circle.id}
            circle={circle}
            thumbBlob={circle.imageIds[0] ? thumbMap.get(circle.imageIds[0]) : undefined}
            isSingleDay={isSingleDay}
            isLocked={isLocked}
            onOpenViewer={onOpenViewer}
            onOpenEdit={onOpenEdit}
            onToggleCollected={onToggleCollected}
          />
        ))}
      </div>
    </main>
  );
}
