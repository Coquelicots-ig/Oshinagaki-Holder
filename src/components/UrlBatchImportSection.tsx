import { useState } from 'react';
import { CheckCircle2, Link2, Loader2, Sparkles } from 'lucide-react';
import { createId, db } from '../db';
import type { CircleRecord, OshinagakiImage, OshinagakiStatus } from '../types';
import { compressOshinagakiImage } from '../utils/imageCompress';
import { formatSpaceLabel } from '../utils/spaceSort';
import {
  downloadImageBlob,
  extractUrlsFromInput,
  fetchOshinagakiFromUrl,
  type FetchedUrlItem,
} from '../utils/urlImport';

interface UrlBatchImportSectionProps {
  eventId: string;
  eventName: string;
  days: string[];
  areas: string[];
  existingCircles: CircleRecord[];
  onCompleted: (message: string) => void;
}

interface DraftImportRow {
  item: FetchedUrlItem;
  selected: boolean;
  targetCircleId: string; // '' = create new circle
  circleName: string;
  day: string;
  area: string;
  block: string;
  space: string;
}

const MAX_BATCH_URLS = 20;
const REQUEST_GAP_MS = 300;

export function UrlBatchImportSection({
  eventId,
  eventName,
  days,
  areas,
  existingCircles,
  onCompleted,
}: UrlBatchImportSectionProps) {
  const [rawText, setRawText] = useState('');
  const [fetching, setFetching] = useState(false);
  const [progress, setProgress] = useState('');
  const [rows, setRows] = useState<DraftImportRow[]>([]);
  const [importStatus, setImportStatus] = useState<OshinagakiStatus>('has_menu');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);

  const handleAnalyze = async () => {
    const allUrls = extractUrlsFromInput(rawText);
    if (allUrls.length === 0) {
      setError(
        '有効なURLが見つかりませんでした。X・BlueskyのポストURLを改行区切りで貼り付けてください。'
      );
      return;
    }

    const urls = allUrls.slice(0, MAX_BATCH_URLS);
    setLimitNotice(
      allUrls.length > MAX_BATCH_URLS
        ? `負荷対策のため、1回あたり最大${MAX_BATCH_URLS}件まで解析します（先頭${MAX_BATCH_URLS}件を処理しました）。残りは続けて貼り付けてください。`
        : null
    );
    setError(null);
    setFetching(true);
    setRows([]);

    const results: DraftImportRow[] = [];
    try {
      for (let i = 0; i < urls.length; i++) {
        if (i > 0) {
          await new Promise((r) => setTimeout(r, REQUEST_GAP_MS));
        }
        setProgress(`ポストを取得中 (${i + 1} / ${urls.length})...`);
        const item = await fetchOshinagakiFromUrl(urls[i], areas, days, existingCircles);
        results.push({
          item,
          selected: item.status === 'ok',
          targetCircleId: item.suggestedCircleId ?? '',
          circleName: item.authorName || '名称未設定',
          day: item.hint.day ?? days[0] ?? '1日目',
          area: item.hint.area ?? areas[0] ?? '',
          block: item.hint.block ?? '',
          space: item.hint.space ?? '',
        });
      }
      setRows(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : '解析中にエラーが発生しました。');
    } finally {
      setProgress('');
      setFetching(false);
    }
  };

  const updateRow = (index: number, patch: Partial<DraftImportRow>) => {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const selectedRows = rows.filter((r) => r.selected && r.item.status === 'ok');

  const handleCommit = async () => {
    if (selectedRows.length === 0 || saving) return;
    setSaving(true);
    setError(null);

    let createdCount = 0;
    let updatedCount = 0;
    let totalImages = 0;
    const failedUrls: string[] = [];
    const succeededIds = new Set<string>();

    try {
      for (let i = 0; i < selectedRows.length; i++) {
        const row = selectedRows[i];
        setProgress(`画像を保存中 (${i + 1} / ${selectedRows.length})...`);

        const now = Date.now();
        const circleId = row.targetCircleId || createId();
        const newImages: OshinagakiImage[] = [];

        for (let p = 0; p < row.item.photoUrls.length; p++) {
          try {
            const rawBlob = await downloadImageBlob(row.item.photoUrls[p]);
            const compressed = await compressOshinagakiImage(rawBlob);
            newImages.push({
              id: createId(),
              circleId,
              eventId,
              ...compressed,
              byteSize: compressed.fullBlob.size + compressed.thumbBlob.size,
              createdAt: now + p,
            });
          } catch {
            failedUrls.push(row.item.inputUrl);
          }
        }

        if (newImages.length === 0) continue;
        let savedRow = false;
        await db.transaction('rw', db.circles, db.images, async () => {
          if (row.targetCircleId) {
            const existing = await db.circles.get(row.targetCircleId);
            if (!existing) return;
            await db.images.bulkAdd(newImages);
            await db.circles.update(existing.id, {
              imageIds: [...newImages.map((img) => img.id), ...existing.imageIds],
              oshinagakiStatus: importStatus,
              day: existing.day || row.day,
              area: existing.area || row.area.trim(),
              block: existing.block || row.block.trim(),
              space: existing.space || row.space.trim(),
              sourceUrl: row.item.sourceUrl || existing.sourceUrl,
              snsUrl: existing.snsUrl || row.item.snsUrl,
              updatedAt: now,
            });
            updatedCount++;
            savedRow = true;
          } else {
            await db.images.bulkAdd(newImages);
            const record: CircleRecord = {
              id: circleId,
              eventId,
              name: row.circleName.trim() || row.item.authorName || '名称未設定',
              author: row.item.screenName ? `@${row.item.screenName}` : '',
              day: row.day,
              area: row.area.trim(),
              block: row.block.trim(),
              space: row.space.trim(),
              oshinagakiStatus: importStatus,
              priority: 'medium',
              collected: false,
              budget: 0,
              memo: row.item.text.slice(0, 180),
              sourceUrl: row.item.sourceUrl,
              snsUrl: row.item.snsUrl,
              imageIds: newImages.map((img) => img.id),
              createdAt: now,
              updatedAt: now,
            };
            await db.circles.add(record);
            createdCount++;
            savedRow = true;
          }
        });
        if (savedRow) {
          totalImages += newImages.length;
          succeededIds.add(row.item.id);
        }
      }

      if (createdCount === 0 && updatedCount === 0) {
        setError(
          '画像をダウンロードできなかったため保存できませんでした（CORS非対応の外部画像や通信エラーの可能性があります）。入力内容は保持しています。'
        );
        return;
      }

      const summaryParts = [];
      if (updatedCount > 0) summaryParts.push(`既存${updatedCount}件に紐づけ`);
      if (createdCount > 0) summaryParts.push(`新規${createdCount}件を作成`);
      const warnText =
        failedUrls.length > 0 ? `（一部画像 ${failedUrls.length}件は取得失敗・未保存分は下に残しています）` : '';

      const remaining = rows.filter((r) => !succeededIds.has(r.item.id));
      setRows(remaining);
      if (remaining.length === 0) {
        setRawText('');
      }
      onCompleted(
        `${summaryParts.join('・')}、計${totalImages}枚の画像を「${eventName}」に保存しました。${warnText}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '一括登録に失敗しました。');
    } finally {
      setProgress('');
      setSaving(false);
    }
  };

  return (
    <section className="space-y-3">
      <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
        <div className="flex items-center gap-1.5">
          <Link2 className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-indigo-950">
            X / Bluesky URLから一括登録（{eventName}）
          </h3>
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
            β・実験的機能
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-slate-600">
          X・BlueskyのポストURLを改行区切りで貼り付けると、添付画像を自動取得して端末に保存します（1回あたり最大{MAX_BATCH_URLS}件）。本文や表示名から配置番号を推測し、既存サークルへの紐づけも提案します。
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
          ※Xは外部公開API（FxTwitter）、Blueskyは公式公開APIを利用します。取得できない場合はOSの共有メニューや手動登録をご利用ください。
        </p>

        <textarea
          rows={4}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          disabled={fetching || saving}
          placeholder={`https://x.com/circle_a/status/123456789...\nhttps://bsky.app/profile/circle.bsky.social/post/3k...`}
          className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs focus:border-indigo-500 focus:outline-none"
        />

        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            検出URL: {extractUrlsFromInput(rawText).length}件（上限 {MAX_BATCH_URLS}件/回）
          </span>
          <button
            type="button"
            disabled={fetching || saving || extractUrlsFromInput(rawText).length === 0}
            onClick={() => void handleAnalyze()}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white transition active:scale-95 hover:bg-indigo-500 disabled:opacity-40"
          >
            {fetching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{fetching ? '取得中...' : 'URLを解析してプレビュー'}</span>
          </button>
        </div>
      </div>

      {progress && (
        <div className="flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
          <span>{progress}</span>
        </div>
      )}

      {limitNotice && (
        <div className="rounded-lg bg-amber-50 p-2.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
          {limitNotice}
        </div>
      )}

      {error && (
        <div className="rounded-lg bg-rose-50 p-2.5 text-xs font-bold text-rose-700 ring-1 ring-rose-200">
          {error}
        </div>
      )}

      {rows.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-slate-700">
              プレビュー（登録対象: {selectedRows.length} / {rows.length}件）
            </p>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setImportStatus('has_menu')}
                className={`rounded-md px-2 py-1 text-[11px] font-bold transition ${
                  importStatus === 'has_menu'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                お品書きあり
              </button>
              <button
                type="button"
                onClick={() => setImportStatus('waiting')}
                className={`rounded-md px-2 py-1 text-[11px] font-bold transition ${
                  importStatus === 'waiting'
                    ? 'bg-amber-500 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                お品書き待ち（告知画像）
              </button>
            </div>
            <button
              type="button"
              disabled={selectedRows.length === 0 || saving || fetching}
              onClick={() => void handleCommit()}
              className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition active:scale-95 hover:bg-emerald-500 disabled:opacity-40"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{selectedRows.length}件を一括登録する</span>
            </button>
          </div>

          <div className="space-y-2">
            {rows.map((row, idx) => (
              <div
                key={row.item.id}
                className={`rounded-xl border p-2.5 text-xs ${
                  row.item.status === 'error'
                    ? 'border-rose-200 bg-rose-50/50'
                    : row.selected
                      ? 'border-slate-200 bg-white'
                      : 'border-slate-200 bg-slate-50 opacity-60'
                }`}
              >
                {row.item.status === 'error' ? (
                  <div>
                    <p className="truncate font-mono text-[11px] text-slate-500">
                      {row.item.inputUrl}
                    </p>
                    <p className="mt-1 font-bold text-rose-700">{row.item.error}</p>
                  </div>
                ) : (
                  <div className="flex gap-2.5">
                    <div className="flex shrink-0 flex-col items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) => updateRow(idx, { selected: e.target.checked })}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                      <div className="relative h-20 w-16 overflow-hidden rounded-md bg-slate-200">
                        <img
                          src={row.item.photoUrls[0]}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                        {row.item.photoUrls.length > 1 && (
                          <span className="absolute right-0.5 bottom-0.5 rounded bg-black/75 px-1 text-[10px] font-bold text-white">
                            +{row.item.photoUrls.length - 1}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate font-bold text-slate-900">
                          {row.item.authorName}
                          {row.item.screenName && (
                            <span className="ml-1 font-normal text-slate-400">
                              @{row.item.screenName}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                          画像{row.item.photoUrls.length}枚
                        </span>
                      </div>

                      <select
                        value={row.targetCircleId}
                        onChange={(e) => updateRow(idx, { targetCircleId: e.target.value })}
                        className={`w-full rounded-md border px-2 py-1 text-xs font-semibold focus:border-indigo-500 focus:outline-none ${
                          row.targetCircleId
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : 'border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        <option value="">＋ 新規サークルとして登録</option>
                        {existingCircles.map((c) => (
                          <option key={c.id} value={c.id}>
                            既存に紐づけ: [{formatSpaceLabel(c)}] {c.name}
                            {c.oshinagakiStatus === 'waiting' ? ' (待ち)' : ''}
                          </option>
                        ))}
                      </select>

                      {!row.targetCircleId && (
                        <div className="space-y-1">
                          <div className="flex gap-1">
                            {days.length > 1 && (
                              <select
                                value={row.day}
                                onChange={(e) => updateRow(idx, { day: e.target.value })}
                                aria-label="日程"
                                className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                              >
                                {days.map((d) => (
                                  <option key={d} value={d}>
                                    {d}
                                  </option>
                                ))}
                              </select>
                            )}
                            <input
                              type="text"
                              value={row.circleName}
                              onChange={(e) => updateRow(idx, { circleName: e.target.value })}
                              placeholder="サークル名"
                              className="min-w-0 flex-1 rounded border border-slate-300 px-1.5 py-1 text-[11px]"
                            />
                          </div>
                          <div className="grid grid-cols-12 gap-1">
                            <input
                              type="text"
                              value={row.area}
                              onChange={(e) => updateRow(idx, { area: e.target.value })}
                              placeholder="地区"
                              className="col-span-4 rounded border border-slate-300 px-1.5 py-1 text-[11px]"
                            />
                            <input
                              type="text"
                              value={row.block}
                              onChange={(e) => updateRow(idx, { block: e.target.value })}
                              placeholder="ブロック"
                              className="col-span-4 rounded border border-slate-300 px-1.5 py-1 text-[11px]"
                            />
                            <input
                              type="text"
                              value={row.space}
                              onChange={(e) => updateRow(idx, { space: e.target.value })}
                              placeholder="スペース"
                              className="col-span-4 rounded border border-slate-300 px-1.5 py-1 text-[11px]"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
