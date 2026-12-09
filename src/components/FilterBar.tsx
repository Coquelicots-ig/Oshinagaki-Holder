import { ArrowUpDown, LayoutGrid, RotateCcw, Search, X } from 'lucide-react';
import { DEFAULT_FILTER, type FilterState, type SortMode } from '../types';

export type GridCols = 2 | 3 | 4;

interface FilterBarProps {
  filter: FilterState;
  days: string[];
  areas: string[];
  gridCols: GridCols;
  onChangeGridCols: (next: GridCols) => void;
  onChange: (next: FilterState) => void;
  totalFiltered: number;
}

export function FilterBar({
  filter,
  days,
  areas,
  gridCols,
  onChangeGridCols,
  onChange,
  totalFiltered,
}: FilterBarProps) {
  const isFiltered =
    filter.day !== 'all' ||
    filter.area !== 'all' ||
    filter.oshinagaki !== 'all' ||
    filter.collected !== 'all' ||
    filter.priority !== 'all' ||
    filter.mailOrder !== 'all' ||
    filter.query.trim() !== '';

  const cycleGridCols = () => {
    const next: GridCols = gridCols === 2 ? 3 : gridCols === 3 ? 4 : 2;
    onChangeGridCols(next);
  };

  const chipClass = (active: boolean, activeColor = 'bg-slate-900 text-white border-slate-900') =>
    `shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium transition active:scale-95 ${
      active
        ? activeColor
        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
    }`;

  return (
    <div className="sticky top-[74px] z-20 border-b border-slate-200 bg-slate-50/95 backdrop-blur">
      <div className="mx-auto max-w-6xl space-y-1.5 px-3 py-2">
        {/* Row 1: Search + Sort */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={filter.query}
              onChange={(e) => onChange({ ...filter, query: e.target.value })}
              placeholder="サークル名・配置・メモで検索..."
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
            {filter.query && (
              <button
                type="button"
                onClick={() => onChange({ ...filter, query: '' })}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="relative flex shrink-0 items-center">
            <ArrowUpDown className="pointer-events-none absolute left-2 h-3 w-3 text-slate-500" />
            <select
              value={filter.sort}
              onChange={(e) => onChange({ ...filter, sort: e.target.value as SortMode })}
              aria-label="並び替え"
              className="rounded-lg border border-slate-200 bg-white py-1.5 pr-2 pl-6 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="space">配置順</option>
              <option value="priority">優先度順</option>
              <option value="updated">更新順</option>
              <option value="name">名前順</option>
            </select>
          </div>

          <button
            type="button"
            onClick={cycleGridCols}
            aria-label={`グリッド列数を切り替え（現在${gridCols}列）`}
            title={`表示列数を切り替え（現在${gridCols}列）`}
            className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold text-slate-700 transition active:scale-95 hover:bg-slate-100"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-slate-500" />
            <span>{gridCols}列</span>
          </button>
        </div>

        {/* Row 2: Quick filter chips (scrollable) */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {/* Day chips (hidden for single-day events like COMITIA) */}
          {days.length > 1 && (
            <>
              {days.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChange({ ...filter, day: filter.day === d ? 'all' : d })}
                  className={chipClass(
                    filter.day === d,
                    'bg-indigo-600 text-white border-indigo-600'
                  )}
                >
                  {d}
                </button>
              ))}
              <span className="h-4 w-px shrink-0 bg-slate-300" />
            </>
          )}

          {/* Area / Hall chips (dynamic per event; hidden when event has no areas) */}
          {areas.length > 0 && (
            <>
              {areas.map((area) => (
                <button
                  key={area}
                  type="button"
                  onClick={() => onChange({ ...filter, area: filter.area === area ? 'all' : area })}
                  className={chipClass(filter.area === area)}
                >
                  {area}
                </button>
              ))}
              <span className="h-4 w-px shrink-0 bg-slate-300" />
            </>
          )}

          {/* Collected toggle */}
          <button
            type="button"
            onClick={() =>
              onChange({
                ...filter,
                collected: filter.collected === 'uncollected' ? 'all' : 'uncollected',
              })
            }
            className={chipClass(
              filter.collected === 'uncollected',
              'bg-emerald-600 text-white border-emerald-600'
            )}
          >
            未回収のみ
          </button>

          {/* Oshinagaki status chips */}
          <button
            type="button"
            onClick={() =>
              onChange({
                ...filter,
                oshinagaki: filter.oshinagaki === 'has_menu' ? 'all' : 'has_menu',
              })
            }
            className={chipClass(
              filter.oshinagaki === 'has_menu',
              'bg-sky-600 text-white border-sky-600'
            )}
          >
            お品書きあり
          </button>

          <button
            type="button"
            onClick={() =>
              onChange({
                ...filter,
                oshinagaki: filter.oshinagaki === 'waiting' ? 'all' : 'waiting',
              })
            }
            className={chipClass(
              filter.oshinagaki === 'waiting',
              'bg-amber-500 text-white border-amber-500'
            )}
          >
            お品書き待ち
          </button>

          <button
            type="button"
            onClick={() =>
              onChange({
                ...filter,
                oshinagaki: filter.oshinagaki === 'none' ? 'all' : 'none',
              })
            }
            className={chipClass(
              filter.oshinagaki === 'none',
              'bg-slate-600 text-white border-slate-600'
            )}
          >
            出さない
          </button>

          {/* Priority high */}
          <button
            type="button"
            onClick={() =>
              onChange({
                ...filter,
                priority: filter.priority === 'high' ? 'all' : 'high',
              })
            }
            className={chipClass(
              filter.priority === 'high',
              'bg-rose-600 text-white border-rose-600'
            )}
          >
            優先:高
          </button>

          {/* Mail order */}
          <button
            type="button"
            onClick={() =>
              onChange({
                ...filter,
                mailOrder: filter.mailOrder === 'yes' ? 'all' : 'yes',
              })
            }
            className={chipClass(
              filter.mailOrder === 'yes',
              'bg-teal-600 text-white border-teal-600'
            )}
          >
            通販あり
          </button>

          {isFiltered && (
            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_FILTER, sort: filter.sort })}
              className="flex shrink-0 items-center gap-1 rounded-full bg-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-300"
            >
              <RotateCcw className="h-3 w-3" />
              <span>解除 ({totalFiltered})</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
