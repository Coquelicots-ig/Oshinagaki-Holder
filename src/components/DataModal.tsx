import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Link2,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { clearEventCircles, db, getEventStorageStats } from '../db';
import type { CircleRecord } from '../types';
import {
  getLastBackupAt,
  getPersistenceStatus,
  recordBackupNow,
  requestPersistentStorage,
  type PersistenceStatus,
} from '../utils/storagePersistence';
import {
  buildCircleRecordsFromCsv,
  buildCsvMergePlan,
  decodeCsvBuffer,
  parseCirclesFromCsv,
  type ParsedCsvCircle,
} from '../utils/csvImport';
import { exportBackupZip, restoreBackupZip } from '../utils/backup';
import { UrlBatchImportSection } from './UrlBatchImportSection';
import { ConfirmDialog } from './ConfirmDialog';

export type DataModalTab = 'csv' | 'url' | 'backup';

interface DataModalProps {
  eventId: string;
  eventName: string;
  days: string[];
  areas: string[];
  existingCircles: CircleRecord[];
  initialTab?: DataModalTab;
  onClose: () => void;
  onRestored: () => void;
}

export function DataModal({
  eventId,
  eventName,
  days,
  areas,
  existingCircles,
  initialTab = 'csv',
  onClose,
  onRestored,
}: DataModalProps) {
  const [activeTab, setActiveTab] = useState<DataModalTab>(initialTab);
  const [csvPreview, setCsvPreview] = useState<{
    format: 'webcatalog' | 'generic';
    circles: ParsedCsvCircle[];
  } | null>(null);
  const [csvMergeMode, setCsvMergeMode] = useState<'merge' | 'append'>('merge');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmClearEvent, setConfirmClearEvent] = useState(false);
  const [storageStats, setStorageStats] = useState<{
    circlesCount: number;
    imagesCount: number;
    mapsCount: number;
    totalBytes: number;
  } | null>(null);
  const [persistStatus, setPersistStatus] = useState<PersistenceStatus>('unsupported');
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(() => getLastBackupAt());

  const refreshStats = async () => {
    const [stats, pStatus] = await Promise.all([
      getEventStorageStats(eventId),
      getPersistenceStatus(),
    ]);
    setStorageStats(stats);
    setPersistStatus(pStatus);
  };

  useEffect(() => {
    if (activeTab === 'backup') {
      void refreshStats();
    }
  }, [activeTab, eventId, existingCircles.length]);

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const handleClearEventData = async () => {
    if (busy) return;
    setBusy(true);
    setConfirmClearEvent(false);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await clearEventCircles(eventId);
      setStatusMessage(
        `「${eventName}」のデータ（サークル${res.deletedCircles}件・画像${res.deletedImages}枚）を削除しました。`
      );
      await refreshStats();
      onRestored();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'データの削除に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectCsv = async (file: File) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      if (file.size === 0) {
        setErrorMessage(
          'ファイルの中身が空でした（Google Driveから直接読めない場合は、一度端末にダウンロードしてから選択してください）。'
        );
        return;
      }
      const buf = await file.arrayBuffer();
      const text = decodeCsvBuffer(buf);
      const parsed = parseCirclesFromCsv(text);
      if (parsed.circles.length === 0) {
        setErrorMessage('取り込めるサークル行が見つかりませんでした。CSVの形式を確認してください。');
        setCsvPreview(null);
        return;
      }
      setCsvPreview(parsed);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'CSVの読み込みに失敗しました。');
    }
  };

  const csvMergePlan = csvPreview
    ? buildCsvMergePlan(csvPreview.circles, existingCircles, eventId, csvPreview.format)
    : null;

  const handleImportCsv = async () => {
    if (!csvPreview || busy) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      if (csvMergeMode === 'merge' && csvMergePlan) {
        await db.transaction('rw', db.circles, async () => {
          if (csvMergePlan.toInsert.length > 0) {
            await db.circles.bulkAdd(csvMergePlan.toInsert);
          }
          if (csvMergePlan.toUpdate.length > 0) {
            await db.circles.bulkPut(csvMergePlan.toUpdate);
          }
        });
        setStatusMessage(
          `「${eventName}」に反映しました（新規 ${csvMergePlan.toInsert.length}件・上書き更新 ${csvMergePlan.toUpdate.length}件）`
        );
      } else {
        const records = buildCircleRecordsFromCsv(csvPreview.circles, eventId);
        await db.circles.bulkAdd(records);
        setStatusMessage(`${records.length}件のサークルを「${eventName}」に追加しました。`);
      }
      setCsvPreview(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '取り込みに失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const handleExportZip = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const blob = await exportBackupZip();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `oshinagaki-backup-${stamp}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setLastBackupAt(recordBackupNow());
      setStatusMessage('画像込みのZIPバックアップを書き出しました。');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'バックアップの作成に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreZip = async (file: File, mode: 'replace' | 'merge') => {
    if (busy) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      if (file.size === 0) {
        setErrorMessage(
          'ZIPファイルが空でした（Google Driveから直接読めない場合は、一度端末にダウンロードしてから選択してください）。'
        );
        return;
      }
      const res = await restoreBackupZip(file, mode);
      setStatusMessage(
        `復元が完了しました（イベント${res.eventsCount}件・サークル${res.circlesCount}件・画像${res.imagesCount}枚）`
      );
      onRestored();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '復元に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-base font-bold text-slate-900">一括登録・データ管理</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 3-tab switcher */}
        <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 px-3 pt-2">
          {(
            [
              ['csv', 'CSV取込', FileSpreadsheet],
              ['url', 'URL一括(β)', Link2],
              ['backup', '保存/削除', Download],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveTab(id);
                setErrorMessage(null);
              }}
              className={`flex items-center justify-center gap-1.5 border-b-2 py-2 text-xs font-bold transition ${
                activeTab === id
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 safe-bottom">
          {statusMessage && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}
          {errorMessage && (
            <div className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-800 ring-1 ring-rose-200">
              {errorMessage}
            </div>
          )}

          {/* Tab 2: URL Batch Import (Beta) */}
          {activeTab === 'url' && (
            <UrlBatchImportSection
              eventId={eventId}
              eventName={eventName}
              days={days}
              areas={areas}
              existingCircles={existingCircles}
              onCompleted={(msg) => setStatusMessage(msg)}
            />
          )}

          {/* Tab 1: CSV Import */}
          {activeTab === 'csv' && (
            <section className="rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  サークルCSV取り込み（{eventName} へ追加）
                </h3>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                コミケWebカタログCSV（Shift-JIS / UTF-8）と汎用CSVの両対応です。同じCSVを再読み込みしても、既存の画像・回収済チェックを残したまま重複マージできます。
              </p>

              <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-indigo-300 bg-indigo-50/50 py-3 text-xs font-bold text-indigo-700 transition hover:bg-indigo-50">
                <Upload className="h-4 w-4" />
                <span>CSVファイルを選ぶ（Google Drive等）</span>
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleSelectCsv(file);
                    e.target.value = '';
                  }}
                />
              </label>

              {csvPreview && (
                <div className="mt-3 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
                  <p className="text-xs font-bold text-slate-800">
                    {csvPreview.format === 'webcatalog' ? 'Webカタログ形式' : '汎用CSV形式'}：
                    {csvPreview.circles.length}件を検出しました
                  </p>

                  {csvMergePlan && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCsvMergeMode('merge')}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                          csvMergeMode === 'merge'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-white text-slate-600 ring-1 ring-slate-200'
                        }`}
                      >
                        重複マージ（新規 {csvMergePlan.toInsert.length} / 更新{' '}
                        {csvMergePlan.toUpdate.length}）
                      </button>
                      <button
                        type="button"
                        onClick={() => setCsvMergeMode('append')}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                          csvMergeMode === 'append'
                            ? 'bg-slate-800 text-white'
                            : 'bg-white text-slate-600 ring-1 ring-slate-200'
                        }`}
                      >
                        すべて新規追加
                      </button>
                    </div>
                  )}

                  <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-[11px] text-slate-600">
                    {csvPreview.circles.slice(0, 8).map((c, idx) => (
                      <li key={idx} className="truncate">
                        [{c.day} {c.area}
                        {c.block}-{c.space}] {c.name}
                      </li>
                    ))}
                    {csvPreview.circles.length > 8 && (
                      <li className="text-slate-400">
                        …ほか {csvPreview.circles.length - 8} 件
                      </li>
                    )}
                  </ul>
                  <div className="mt-2.5 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setCsvPreview(null)}
                      className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-200"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleImportCsv()}
                      className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-40"
                    >
                      {csvMergeMode === 'merge'
                        ? 'マージして取り込む'
                        : `${csvPreview.circles.length}件を追加する`}
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Tab 3: Local ZIP Backup & Storage Cleanup */}
          {activeTab === 'backup' && (
            <div className="space-y-4">
              <section className="rounded-xl border border-slate-200 p-3.5">
                <div className="flex items-center gap-2">
                  <Download className="h-4 w-4 text-slate-700" />
                  <h3 className="text-sm font-bold text-slate-900">個人バックアップ（画像込みZIP）</h3>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  端末内の全イベント・サークル・お品書き画像を1つのZIPに書き出します。ブラウザのキャッシュ削除対策や、PC⇔スマホ間の移行にご利用ください。
                </p>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 ring-1 ring-slate-200/80">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck
                      className={`h-3.5 w-3.5 ${
                        persistStatus === 'persisted' ? 'text-emerald-600' : 'text-amber-500'
                      }`}
                    />
                    <span>
                      端末保護:{' '}
                      <strong className="text-slate-800">
                        {persistStatus === 'persisted'
                          ? '永続化済み'
                          : persistStatus === 'not-persisted'
                            ? '通常（自動削除リスクあり）'
                            : 'ブラウザ標準'}
                      </strong>
                    </span>
                    {persistStatus === 'not-persisted' && (
                      <button
                        type="button"
                        onClick={() => void requestPersistentStorage().then(setPersistStatus)}
                        className="ml-1 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-300"
                      >
                        保護を要求
                      </button>
                    )}
                  </div>
                  <span>
                    最終ZIP保存:{' '}
                    <strong className="text-slate-800">
                      {lastBackupAt
                        ? new Date(lastBackupAt).toLocaleString('ja-JP', {
                            month: 'numeric',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '未実施'}
                    </strong>
                  </span>
                </div>

                <div className="mt-3 flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleExportZip()}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white transition hover:bg-slate-700 disabled:opacity-40"
                  >
                    <Download className="h-4 w-4" />
                    バックアップZIPを保存する
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" />
                      <span>ZIPを追加復元</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleRestoreZip(file, 'merge');
                          e.target.value = '';
                        }}
                      />
                    </label>

                    <label className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50/50 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50">
                      <Upload className="h-3.5 w-3.5" />
                      <span>ZIPで丸ごと置換</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleRestoreZip(file, 'replace');
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5">
                <div className="flex items-center gap-2">
                  <Trash2 className="h-4 w-4 text-rose-600" />
                  <h3 className="text-sm font-bold text-rose-950">
                    このイベントのデータを全削除（容量解放）
                  </h3>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  イベント終了後、端末の容量を空けるために「{eventName}」のサークルとお品書き画像をまとめて削除できます（残したい場合は先に上のZIPバックアップを保存してください）。
                </p>

                {storageStats && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-white px-3 py-2 text-xs text-slate-700 ring-1 ring-rose-100">
                    <span>
                      サークル <strong>{storageStats.circlesCount}件</strong>
                    </span>
                    <span>
                      画像 <strong>{storageStats.imagesCount}枚</strong>
                    </span>
                    <span>
                      使用容量 <strong>約 {formatBytes(storageStats.totalBytes)}</strong>
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={
                    busy ||
                    (storageStats !== null &&
                      storageStats.circlesCount === 0 &&
                      storageStats.imagesCount === 0 &&
                      storageStats.mapsCount === 0)
                  }
                  onClick={() => setConfirmClearEvent(true)}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white transition active:scale-[0.98] hover:bg-rose-500 disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>「{eventName}」のデータを全削除する</span>
                </button>
              </section>
            </div>
          )}
        </div>
      </div>

      {confirmClearEvent && (
        <ConfirmDialog
          title={`「${eventName}」のデータを全削除しますか？`}
          description={
            storageStats
              ? `サークル ${storageStats.circlesCount}件・画像 ${storageStats.imagesCount}枚（約 ${formatBytes(storageStats.totalBytes)}）を端末から完全に削除します。\nこの操作は元に戻せません。`
              : `「${eventName}」のサークルと画像をすべて削除します。この操作は元に戻せません。`
          }
          confirmLabel="全削除する"
          confirmTone="rose"
          onConfirm={() => void handleClearEventData()}
          onCancel={() => setConfirmClearEvent(false)}
        />
      )}
    </div>
  );
}
