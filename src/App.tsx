import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, ensureDefaultEvent, getEventAreas } from './db';
import { DEFAULT_FILTER, type CircleRecord, type FilterState } from './types';
import { compareByPriority, compareBySpace, formatSpaceLabel } from './utils/spaceSort';
import { insertSampleData } from './utils/sampleData';
import { HeaderBar } from './components/HeaderBar';
import { FilterBar } from './components/FilterBar';
import { CircleGrid } from './components/CircleGrid';
import { OshinagakiViewer } from './components/OshinagakiViewer';
import { CircleFormModal } from './components/CircleFormModal';
import { EventModal } from './components/EventModal';
import { DataModal, type DataModalTab } from './components/DataModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { MapViewerModal } from './components/MapViewerModal';

const STORAGE_EVENT_KEY = 'comiket-oshinagaki:currentEventId';
const STORAGE_LOCK_KEY = 'comiket-oshinagaki:isLocked';

export function App() {
  const [currentEventId, setCurrentEventId] = useState<string | null>(() =>
    localStorage.getItem(STORAGE_EVENT_KEY)
  );
  const [isLocked, setIsLocked] = useState<boolean>(
    () => localStorage.getItem(STORAGE_LOCK_KEY) === 'true'
  );
  const [filter, setFilter] = useState<FilterState>(DEFAULT_FILTER);

  const [viewerCircleId, setViewerCircleId] = useState<string | null>(null);
  const [editingCircle, setEditingCircle] = useState<CircleRecord | null | undefined>(undefined);
  const [confirmCollectedCircle, setConfirmCollectedCircle] = useState<CircleRecord | null>(null);
  const [showEventModal, setShowEventModal] = useState(false);
  const [showMapModal, setShowMapModal] = useState(false);
  const [dataModalTab, setDataModalTab] = useState<DataModalTab | null>(null);

  const events = useLiveQuery(() => db.events.orderBy('createdAt').reverse().toArray(), []) ?? [];

  // Initialize default event on first load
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
    () => events.find((e) => e.id === currentEventId) ?? events[0] ?? null,
    [events, currentEventId]
  );

  const allCircles =
    useLiveQuery(
      async (): Promise<CircleRecord[]> =>
        currentEvent
          ? db.circles.where('eventId').equals(currentEvent.id).toArray()
          : [],
      [currentEvent?.id]
    ) ?? [];

  const mapsCount =
    useLiveQuery(
      async (): Promise<number> =>
        currentEvent ? db.eventMaps.where('eventId').equals(currentEvent.id).count() : 0,
      [currentEvent?.id]
    ) ?? 0;

  const days = currentEvent?.days ?? ['1日目', '2日目', '3日目'];
  const isSingleDay = days.length <= 1;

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
      if (filter.assignee !== 'all' && c.assigneeType !== filter.assignee) return false;

      if (filter.oshinagaki !== 'all') {
        const effectiveStatus = c.imageIds.length > 0 ? 'has_menu' : c.oshinagakiStatus;
        if (effectiveStatus !== filter.oshinagaki) return false;
      }

      if (q) {
        const haystack = [
          c.name,
          c.author,
          formatSpaceLabel(c),
          c.memo,
          c.assigneeNote,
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
    const nextSpent =
      nextCollected && circle.spent === 0 && circle.budget > 0 ? circle.budget : circle.spent;
    await db.circles.update(circle.id, {
      collected: nextCollected,
      spent: nextSpent,
      updatedAt: Date.now(),
    });
    setConfirmCollectedCircle(null);
  };

  const handleInsertSample = async () => {
    if (!currentEvent) return;
    await insertSampleData(currentEvent.id);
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
      <HeaderBar
        currentEvent={currentEvent}
        circles={allCircles}
        mapsCount={mapsCount}
        isLocked={isLocked}
        onToggleLock={handleToggleLock}
        onOpenMaps={() => setShowMapModal(true)}
        onOpenEvents={() => setShowEventModal(true)}
        onOpenData={() => setDataModalTab('url')}
        onAddCircle={() => setEditingCircle(null)}
      />

      <FilterBar
        filter={filter}
        days={days}
        areas={eventAreas}
        onChange={setFilter}
        totalFiltered={filteredCircles.length}
      />

      <CircleGrid
        circles={filteredCircles}
        totalInEvent={allCircles.length}
        isSingleDay={isSingleDay}
        isLocked={isLocked}
        onOpenViewer={(circle) => setViewerCircleId(circle.id)}
        onOpenEdit={(circle) => {
          if (!isLocked) setEditingCircle(circle);
        }}
        onToggleCollected={(circle) => setConfirmCollectedCircle(circle)}
        onAddCircle={() => setEditingCircle(null)}
        onOpenData={(tab = 'url') => setDataModalTab(tab)}
        onInsertSample={() => void handleInsertSample()}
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

      {/* Venue Map Viewer Modal */}
      {showMapModal && currentEvent && (
        <MapViewerModal
          eventId={currentEvent.id}
          eventName={currentEvent.name}
          circles={allCircles}
          isLocked={isLocked}
          onOpenOshinagaki={(circleId) => {
            setShowMapModal(false);
            setViewerCircleId(circleId);
          }}
          onRequestToggleCollected={(circle) => setConfirmCollectedCircle(circle)}
          onClose={() => setShowMapModal(false)}
        />
      )}

      {/* URL Batch Import / CSV Import / Local Backup Modal */}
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
      {/* Collected status confirmation dialog */}
      {confirmCollectedCircle && (
        <ConfirmDialog
          title={
            confirmCollectedCircle.collected
              ? `「${confirmCollectedCircle.name}」を未回収に戻す？`
              : `「${confirmCollectedCircle.name}」を回収済みにする？`
          }
          description={
            confirmCollectedCircle.collected
              ? `${formatSpaceLabel(confirmCollectedCircle)} の回収済チェックを解除するわよ。`
              : `${formatSpaceLabel(confirmCollectedCircle)}${
                  confirmCollectedCircle.spent === 0 && confirmCollectedCircle.budget > 0
                    ? `\n支払済に予算（¥${confirmCollectedCircle.budget.toLocaleString()}）を自動入力するわよ。`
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
