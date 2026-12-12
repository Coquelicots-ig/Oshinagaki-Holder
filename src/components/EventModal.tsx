import { useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  buildDaysArray,
  createId,
  db,
  deleteEventWithData,
  EVENT_PRESETS,
  getEventAreas,
} from '../db';
import type { EventRecord } from '../types';

interface EventModalProps {
  events: EventRecord[];
  currentEventId: string | null;
  onSelect: (eventId: string) => void;
  onClose: () => void;
}

const DAY_COUNTS: (1 | 2 | 3 | 4)[] = [1, 2, 3, 4];

const AREA_QUICK_PRESETS: { label: string; areas: string[] }[] = [
  { label: '東/西/南/企業', areas: ['東', '西', '南', '企業'] },
  { label: '東1〜6', areas: ['東1', '東2', '東3', '東4', '東5', '東6'] },
  { label: '西1〜4', areas: ['西1', '西2', '西3', '西4'] },
  { label: '地区なし', areas: [] },
];

function parseAreaText(raw: string): string[] {
  return raw
    .split(/[,、\s/]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function EventModal({ events, currentEventId, onSelect, onClose }: EventModalProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string>('comiket');
  const [newName, setNewName] = useState('');
  const [newDayCount, setNewDayCount] = useState<1 | 2 | 3 | 4>(3);
  const [newAreaText, setNewAreaText] = useState('東, 西, 南, 企業');

  const [editingAreasEventId, setEditingAreasEventId] = useState<string | null>(null);
  const [editingAreasText, setEditingAreasText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const applyPreset = (presetId: string) => {
    const preset = EVENT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setNewDayCount(preset.dayCount);
    setNewAreaText(preset.areas.join(', '));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created: EventRecord = {
      id: createId(),
      name: newName.trim(),
      days: buildDaysArray(newDayCount),
      areas: parseAreaText(newAreaText),
      createdAt: Date.now(),
    };
    await db.events.add(created);
    onSelect(created.id);
    setNewName('');
    onClose();
  };

  const handleChangeDayCount = async (eventId: string, count: 1 | 2 | 3 | 4) => {
    await db.events.update(eventId, { days: buildDaysArray(count) });
  };

  const handleStartEditAreas = (ev: EventRecord) => {
    const currentAreas = getEventAreas(ev);
    setEditingAreasEventId(ev.id);
    setEditingAreasText(currentAreas.join(', '));
  };

  const handleSaveEditAreas = async (eventId: string) => {
    await db.events.update(eventId, { areas: parseAreaText(editingAreasText) });
    setEditingAreasEventId(null);
  };

  const handleDelete = async (id: string) => {
    await deleteEventWithData(id);
    setConfirmDeleteId(null);
    if (id === currentEventId) {
      const remaining = events.filter((ev) => ev.id !== id);
      if (remaining.length > 0) {
        onSelect(remaining[0].id);
      }
    }
  };

  const activePreset = EVENT_PRESETS.find((p) => p.id === selectedPresetId) ?? EVENT_PRESETS[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-base font-bold text-slate-900">イベント切り替え・設定</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 safe-bottom">
          {/* Existing events */}
          <div className="space-y-2">
            {events.map((ev) => {
              const active = ev.id === currentEventId;
              const currentCount = ev.days.length;
              const currentAreas = getEventAreas(ev);
              const isEditingAreas = editingAreasEventId === ev.id;

              return (
                <div
                  key={ev.id}
                  className={`rounded-xl border p-3 transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(ev.id);
                        onClose();
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                          active ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">{ev.name}</p>
                        <p className="truncate text-[11px] text-slate-500">
                          {currentCount === 1 ? '単日開催' : `${currentCount}日間`}
                          {' · '}
                          {currentAreas.length > 0 ? currentAreas.join(' / ') : '地区なし'}
                        </p>
                      </div>
                    </button>

                    {events.length > 1 && (
                      <div className="ml-2 shrink-0">
                        {confirmDeleteId === ev.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded bg-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(ev.id)}
                              className="rounded bg-rose-600 px-2 py-1 text-[11px] font-bold text-white"
                            >
                              削除
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(ev.id)}
                            aria-label="イベントを削除"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Quick 1 / 2 / 3 / 4 day count toggle */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-7">
                    <span className="text-[11px] font-semibold text-slate-500">日数:</span>
                    {DAY_COUNTS.map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => void handleChangeDayCount(ev.id, cnt)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition ${
                          currentCount === cnt
                            ? 'bg-indigo-600 text-white'
                            : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {cnt}日
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        isEditingAreas ? setEditingAreasEventId(null) : handleStartEditAreas(ev)
                      }
                      className="ml-auto inline-flex items-center gap-0.5 rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                    >
                      <Pencil className="h-2.5 w-2.5" />
                      地区編集
                    </button>
                  </div>

                  {/* Inline Area editor for existing event */}
                  {isEditingAreas && (
                    <div className="mt-2 space-y-1.5 rounded-lg bg-white p-2.5 pl-3 ring-1 ring-slate-200">
                      <div className="flex flex-wrap gap-1">
                        {AREA_QUICK_PRESETS.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => setEditingAreasText(p.areas.join(', '))}
                            className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-200"
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={editingAreasText}
                        onChange={(e) => setEditingAreasText(e.target.value)}
                        placeholder="カンマ区切り（空欄で地区なし）"
                        className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingAreasEventId(null)}
                          className="rounded bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600"
                        >
                          キャンセル
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveEditAreas(ev.id)}
                          className="rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          保存
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add new event */}
          <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <h3 className="text-xs font-bold text-slate-700">新しいイベントを追加</h3>

            {/* Preset selector */}
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {EVENT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                    selectedPresetId === preset.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="mt-2.5 space-y-2.5">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={activePreset.placeholder}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />

              <div>
                <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                  開催日数（1〜4日間）
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {DAY_COUNTS.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setNewDayCount(cnt)}
                      className={`rounded-lg py-1.5 text-xs font-bold transition ${
                        newDayCount === cnt
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {cnt === 1 ? '1日(単日)' : `${cnt}日間`}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600">
                    地区・ホール（空欄で地区なし）
                  </span>
                </div>
                <input
                  type="text"
                  value={newAreaText}
                  onChange={(e) => setNewAreaText(e.target.value)}
                  placeholder="例: 東4, 東5, 東6（空欄なら地区なし）"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={!newName.trim()}
                className="flex w-full items-center justify-center gap-1 rounded-lg bg-slate-900 py-2 text-xs font-bold text-white transition hover:bg-slate-700 disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
                作成して切り替え
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
