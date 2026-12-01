import { FileSpreadsheet, Link2, Plus, Sparkles } from 'lucide-react';
import type { CircleRecord } from '../types';
import { CircleCard } from './CircleCard';
import type { DataModalTab } from './DataModal';

interface CircleGridProps {
  circles: CircleRecord[];
  totalInEvent: number;
  isSingleDay: boolean;
  isLocked: boolean;
  onOpenViewer: (circle: CircleRecord) => void;
  onOpenEdit: (circle: CircleRecord) => void;
  onToggleCollected: (circle: CircleRecord) => void;
  onAddCircle: () => void;
  onOpenData: (tab?: DataModalTab) => void;
  onInsertSample: () => void;
  onResetFilter: () => void;
}

export function CircleGrid({
  circles,
  totalInEvent,
  isSingleDay,
  isLocked,
  onOpenViewer,
  onOpenEdit,
  onToggleCollected,
  onAddCircle,
  onOpenData,
  onInsertSample,
  onResetFilter,
}: CircleGridProps) {
  if (totalInEvent === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-bold text-slate-900">まだサークルが登録されていないわ</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
            お品書き画像があるサークルはサムネで、まだのサークルは文字カードで一覧に並ぶわよ。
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
              onClick={() => onOpenData('url')}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-sm font-bold text-indigo-700 transition active:scale-[0.98] hover:bg-indigo-100/70"
            >
              <Link2 className="h-4 w-4" />
              XのURLリストから一括登録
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
              onClick={onInsertSample}
              className="mt-1 flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-600 transition active:scale-[0.98] hover:bg-slate-200"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              デモデータ（5件）を入れて試す
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (circles.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 text-center">
        <p className="text-sm font-medium text-slate-600">条件に合うサークルが見つからないわ</p>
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
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {circles.map((circle) => (
          <CircleCard
            key={circle.id}
            circle={circle}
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
