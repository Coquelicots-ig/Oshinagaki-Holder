import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, ensureDefaultEvent, getEventAreas } from './db';
import { DEFAULT_FILTER, type CircleRecord, type FilterState } from './types';
import { compareByPriority, compareBySpace, formatSpaceLabel } from './utils/spaceSort';
import { insertSampleData } from './utils/sampleData';
import { HeaderBar } from './components/HeaderBar';
import { FilterBar, type GridCols } from './components/FilterBar';
import { CircleGrid } from './components/CircleGrid';
import { OshinagakiViewer } from './components/OshinagakiViewer';
import { CircleFormModal } from './components/CircleFormModal';
import { EventModal } from './components/EventModal';
import { DataModal, type DataModalTab } from './components/DataModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ShareImportModal } from './components/ShareImportModal';
import { GuideModal } from './components/GuideModal';
import { consumePendingShare, type IncomingSharePayload } from './utils/shareTarget';
import { requestPersistentStorage } from './utils/storagePersistence';

const STORAGE_EVENT_KEY = 'comiket-oshinagaki:currentEventId';
const STORAGE_LOCK_KEY = 'comiket-oshinagaki:isLocked';
const STORAGE_GRID_COLS_KEY = 'comiket-oshinagaki:gridCols';

function loadGridCols(): GridCols {
  const raw = localStorage.getItem(STORAGE_GRID_COLS_KEY);
  if (raw === '3') return 3;
  if (raw === '4') return 4;
  return 2;
}

export function App() {
  const [currentEventId, setCurrentEventId] = useState<string | null>(() =>
    localStorage.getItem(STORAGE_EVENT_KEY)
  );
  const [isLocked, setIsLocked] = useState<boolean>(
    () => localStorage.getItem(STORAGE_LOCK_KEY) === 'true'
  );
  const [gridCols, setGridCols] = useState<GridCols>(() => loadGridCols());
  const [filter, setFilter] = useState<FilterState>(DEFAULT_FILTER);

  const [viewerCircleId, setViewerCircleId] = useState<string | null>(null);
  const [editingCircle, setEditingCircle] = useState<CircleRecord | null | undefined>(undefined);
  const [confirmCollectedCircle, setConfirmCollectedCircle] = useState<CircleRecord | null>(null);
  const [showEventModal, setShowEventModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [dataModalTab, setDataModalTab] = useState<DataModalTab | null>(null);
  const [incomingShare, setIncomingShare] = useState<IncomingSharePayload | null>(null);
  const [insertingSample, setInsertingSample] = useState(false);

  const events = useLiveQuery(() => db.events.orderBy('createdAt').reverse().toArray(), []) ?? [];

  // Initialize default event, request persistent storage, and consume incoming OS share
  useEffect(() => {
    let active = true;
    (async () => {
      const def = await ensureDefaultEvent();
      if (!active) return;
      setCurrentEventId((prev) => {
        if (prev) return prev;
        localStorage.setItem(STORAGE_EVENT_KEY, def.id);
        return def.id;
      });
      void requestPersistentStorage();
      const shared = await consumePendingShare();
      if (active && shared) {
        setIncomingShare(shared);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Ensure currentEventId points to an existing event
  useEffect(() => {
    if (events.length === 0) return;
    if (!currentEventId || !events.some((e) => e.id === currentEventId)) {
      const fallback = events[0].id;
      setCurrentEventId(fallback);
      localStorage.setItem(STORAGE_EVENT_KEY, fallback);
    }
  }, [events, currentEventId]);

  const currentEvent = useMemo(
    () => events.find((e) => e.id === currentEventId) ?? events.at(0) ?? null,
    [events, currentEventId]
  );

  const allCirclesQuery = useLiveQuery(
    async () =>
      currentEvent
        ? {
            eventId: currentEvent.id,
            circles: await db.circles.where('eventId').equals(currentEvent.id).toArray(),
          }
        : null,
    [currentEvent?.id]
  );
  const matchedCircles =
    currentEvent !== null && allCirclesQuery?.eventId === currentEvent.id
      ? allCirclesQuery.circles
      : null;
  const circlesLoaded = matchedCircles !== null;
  const allCircles = matchedCircles ?? [];

  const days = currentEvent?.days ?? ['1日目', '2日目', '3日目'];
  const isSingleDay = days.length <= 1;

  // Reset day filter if event days shrink and previously selected day no longer exists
  useEffect(() => {
    if (filter.day !== 'all' && !days.includes(filter.day)) {
      setFilter((prev) => ({ ...prev, day: 'all' }));
    }
  }, [days, filter.day]);

  const eventAreas = useMemo(() => {
    const base = getEventAreas(currentEvent);
    const extras = new Set<string>();
    for (const c of allCircles) {
      if (c.area && !base.includes(c.area)) {
        extras.add(c.area);
      }
    }
    return [...base, ...Array.from(extras)];
  }, [currentEvent, allCircles]);

  const filteredCircles = useMemo(() => {
    const q = filter.query.trim().toLowerCase();
    const list = allCircles.filter((c) => {
      if (!isSingleDay && filter.day !== 'all' && c.day !== filter.day) return false;
      if (filter.area !== 'all' && c.area !== filter.area) return false;
      if (filter.collected === 'uncollected' && c.collected) return false;
      if (filter.collected === 'collected' && !c.collected) return false;
      if (filter.priority !== 'all' && c.priority !== filter.priority) return false;
      if (filter.mailOrder === 'yes' && !c.hasMailOrder) return false;

      if (filter.oshinagaki !== 'all') {
        const effectiveStatus =
          c.oshinagakiStatus ?? (c.imageIds.length > 0 ? 'has_menu' : 'waiting');
        if (effectiveStatus !== filter.oshinagaki) return false;
      }

      if (q) {
        const haystack = [
          c.name,
          c.author,
          formatSpaceLabel(c),
          c.memo,
          c.day,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (filter.sort === 'space') {
      sorted.sort((a, b) => compareBySpace(a, b, eventAreas));
    } else if (filter.sort === 'priority') {
      sorted.sort((a, b) => compareByPriority(a, b, eventAreas));
    } else if (filter.sort === 'updated') {
      sorted.sort((a, b) => b.updatedAt - a.updatedAt);
    } else if (filter.sort === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    }
    return sorted;
  }, [allCircles, filter, isSingleDay, eventAreas]);

  const handleSelectEvent = (eventId: string) => {
    setCurrentEventId(eventId);
    localStorage.setItem(STORAGE_EVENT_KEY, eventId);
    setFilter((prev) => ({ ...DEFAULT_FILTER, sort: prev.sort }));
  };

  const executeToggleCollected = async (circle: CircleRecord) => {
    const nextCollected = !circle.collected;
    await db.circles.update(circle.id, {
      collected: nextCollected,
      updatedAt: Date.now(),
    });
    setConfirmCollectedCircle(null);
  };

  const handleChangeGridCols = (next: GridCols) => {
    setGridCols(next);
    localStorage.setItem(STORAGE_GRID_COLS_KEY, String(next));
  };

  const handleInsertSample = async () => {
    if (!currentEvent || insertingSample) return;
    setInsertingSample(true);
    try {
      await insertSampleData(currentEvent.id);
    } finally {
      setInsertingSample(false);
    }
  };

  const handleToggleLock = () => {
    setIsLocked((prev) => {
      const next = !prev;
      localStorage.setItem(STORAGE_LOCK_KEY, String(next));
      return next;
    });
  };

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <div className="sticky top-0 z-30">
        <HeaderBar
          currentEvent={currentEvent}
          circles={allCircles}
          isLocked={isLocked}
          onToggleLock={handleToggleLock}
          onOpenEvents={() => setShowEventModal(true)}
          onOpenData={() => setDataModalTab('csv')}
          onOpenGuide={() => setShowGuideModal(true)}
          onAddCircle={() => setEditingCircle(null)}
        />

        <FilterBar
          filter={filter}
          days={days}
          areas={eventAreas}
          gridCols={gridCols}
          onChangeGridCols={handleChangeGridCols}
          onChange={setFilter}
          totalFiltered={filteredCircles.length}
        />
      </div>

      <CircleGrid
        circles={filteredCircles}
        totalInEvent={allCircles.length}
        isSingleDay={isSingleDay}
        isLocked={isLocked}
        gridCols={gridCols}
        onOpenViewer={(circle) => setViewerCircleId(circle.id)}
        onOpenEdit={(circle) => {
          if (!isLocked) setEditingCircle(circle);
        }}
        onToggleCollected={(circle) => setConfirmCollectedCircle(circle)}
        onAddCircle={() => setEditingCircle(null)}
        onOpenData={(tab = 'csv') => setDataModalTab(tab)}
        onInsertSample={() => void handleInsertSample()}
        insertingSample={insertingSample}
        onResetFilter={() => setFilter((prev) => ({ ...DEFAULT_FILTER, sort: prev.sort }))}
      />

      {/* One-handed Floating Add Button (hidden when locked) */}
      {!isLocked && (
        <button
          type="button"
          onClick={() => setEditingCircle(null)}
          aria-label="サークルを追加"
          className="fixed right-4 bottom-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 transition active:scale-90 hover:bg-indigo-500 safe-bottom"
        >
          <Plus className="h-7 w-7 stroke-[2.5]" />
        </button>
      )}

      {/* Fullscreen Oshinagaki Viewer */}
      {viewerCircleId && (
        <OshinagakiViewer
          circleId={viewerCircleId}
          isSingleDay={isSingleDay}
          isLocked={isLocked}
          isConfirmOpen={Boolean(confirmCollectedCircle)}
          onToggleCollected={(circle) => setConfirmCollectedCircle(circle)}
          onClose={() => setViewerCircleId(null)}
          onEdit={(circle) => {
            if (isLocked) return;
            setViewerCircleId(null);
            setEditingCircle(circle);
          }}
        />
      )}

      {/* Add / Edit Circle Modal */}
      {editingCircle !== undefined && currentEvent && (
        <CircleFormModal
          eventId={currentEvent.id}
          days={days}
          areas={eventAreas}
          initialCircle={editingCircle}
          onOpenViewer={(id) => {
            setEditingCircle(undefined);
            setViewerCircleId(id);
          }}
          onClose={() => setEditingCircle(undefined)}
        />
      )}

      {/* Event Switcher Modal */}
      {showEventModal && (
        <EventModal
          events={events}
          currentEventId={currentEvent?.id ?? null}
          onSelect={handleSelectEvent}
          onClose={() => setShowEventModal(false)}
        />
      )}

      {/* CSV / URL(Beta) Import & Local Backup Modal */}
      {dataModalTab && currentEvent && (
        <DataModal
          eventId={currentEvent.id}
          eventName={currentEvent.name}
          days={days}
          areas={eventAreas}
          existingCircles={allCircles}
          initialTab={dataModalTab}
          onClose={() => setDataModalTab(null)}
          onRestored={() => {
            setFilter(DEFAULT_FILTER);
          }}
        />
      )}
      {/* Share Target Quick Import Modal (wait until existing circles finish loading) */}
      {incomingShare && currentEvent && circlesLoaded && (
        <ShareImportModal
          eventId={currentEvent.id}
          eventName={currentEvent.name}
          days={days}
          areas={eventAreas}
          existingCircles={allCircles}
          payload={incomingShare}
          onClose={() => setIncomingShare(null)}
          onImported={() => {
            setIncomingShare(null);
          }}
        />
      )}

      {/* Install / Share / Privacy Guide Modal */}
      {showGuideModal && (
        <GuideModal
          onClose={() => setShowGuideModal(false)}
          onOpenBackup={() => setDataModalTab('backup')}
        />
      )}

      {/* Collected status confirmation dialog */}
      {confirmCollectedCircle && (
        <ConfirmDialog
          title={
            confirmCollectedCircle.collected
              ? `「${confirmCollectedCircle.name}」を未回収に戻しますか？`
              : `「${confirmCollectedCircle.name}」を回収済みにしますか？`
          }
          description={
            confirmCollectedCircle.collected
              ? `${formatSpaceLabel(confirmCollectedCircle)} の回収済みチェックを解除します。`
              : `${formatSpaceLabel(confirmCollectedCircle)}${
                  confirmCollectedCircle.budget > 0
                    ? `\n予算 ¥${confirmCollectedCircle.budget.toLocaleString()} を消化済みとして計上します。`
                    : ''
                }`
          }
          confirmLabel={confirmCollectedCircle.collected ? '未回収に戻す' : '回収済みにする'}
          confirmTone={confirmCollectedCircle.collected ? 'slate' : 'emerald'}
          onConfirm={() => void executeToggleCollected(confirmCollectedCircle)}
          onCancel={() => setConfirmCollectedCircle(null)}
        />
      )}
    </div>
  );
}

export default App;
