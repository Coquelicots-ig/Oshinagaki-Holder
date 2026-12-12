import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Link2, Loader2, Plus, Search, Share2, Trash2, UserPlus, X } from 'lucide-react';
import { createId, db } from '../db';
import type { CircleRecord, OshinagakiImage, OshinagakiStatus, Priority } from '../types';
import { compressOshinagakiImage } from '../utils/imageCompress';
import { formatSpaceLabel } from '../utils/spaceSort';
import {
  downloadImageBlob,
  extractSpaceHints,
  extractUrlsFromInput,
  fetchOshinagakiFromUrl,
  isSupportedPostUrl,
  suggestMatchingCircle,
} from '../utils/urlImport';
import type { IncomingSharePayload } from '../utils/shareTarget';

interface ShareImportModalProps {
  eventId: string;
  eventName: string;
  days: string[];
  areas: string[];
  existingCircles: CircleRecord[];
  payload: IncomingSharePayload;
  onClose: () => void;
  onImported: (circleId: string) => void;
}

interface PreviewFile {
  id: string;
  file: File;
  previewUrl: string;
}

function extractSnsInfo(url: string): { handle: string; snsUrl: string } {
  const xm = url.match(/https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]+)/i);
  if (xm) {
    const handle = xm[1];
    if (!['i', 'home', 'explore', 'search', 'intent', 'share'].includes(handle.toLowerCase())) {
      return { handle, snsUrl: `https://x.com/${handle}` };
    }
  }
  const bm = url.match(/https?:\/\/(?:www\.)?bsky\.app\/profile\/([^/?#]+)/i);
  if (bm) {
    return { handle: bm[1], snsUrl: `https://bsky.app/profile/${bm[1]}` };
  }
  return { handle: '', snsUrl: '' };
}

export function ShareImportModal({
  eventId,
  eventName,
  days,
  areas,
  existingCircles,
  payload,
  onClose,
  onImported,
}: ShareImportModalProps) {
  const combinedRaw = [payload.title, payload.text, payload.url].filter(Boolean).join('\n');
  const detectedUrls = useMemo(() => extractUrlsFromInput(combinedRaw), [combinedRaw]);
  const primaryUrl = payload.url || detectedUrls[0] || '';
  const snsInfo = useMemo(() => extractSnsInfo(primaryUrl), [primaryUrl]);
  const screenName = snsInfo.handle;
  const hint = useMemo(
    () => extractSpaceHints(combinedRaw, areas, days),
    [combinedRaw, areas, days]
  );

  const suggestedCircleId = useMemo(
    () =>
      suggestMatchingCircle(
        {
          screenName,
          authorName: payload.title,
          hint,
        },
        existingCircles
      ),
    [screenName, payload.title, hint, existingCircles]
  );

  const [mode, setMode] = useState<'new' | 'existing'>(
    suggestedCircleId ? 'existing' : 'new'
  );
  const [files, setFiles] = useState<PreviewFile[]>(() =>
    payload.files.map((file) => ({
      id: createId(),
      file,
      previewUrl: URL.createObjectURL(file),
    }))
  );

  // New circle fields
  const defaultName = useMemo(() => {
    if (payload.title && !payload.title.startsWith('http')) {
      return payload.title.slice(0, 60);
    }
    if (screenName) return `@${screenName}`;
    return '';
  }, [payload.title, screenName]);

  const [name, setName] = useState(defaultName);
  const [day, setDay] = useState(hint.day ?? days[0] ?? '1日目');
  const [area, setArea] = useState(hint.area ?? areas[0] ?? '');
  const [block, setBlock] = useState(hint.block ?? '');
  const [space, setSpace] = useState(hint.space ?? '');
  const [priority, setPriority] = useState<Priority>('medium');
  const [oshinagakiStatus, setOshinagakiStatus] = useState<OshinagakiStatus>(
    payload.files.length > 0 ? 'has_menu' : 'waiting'
  );
  const [sourceUrl, setSourceUrl] = useState(primaryUrl);
  const [snsUrl, setSnsUrl] = useState(snsInfo.snsUrl);
  const [memo, setMemo] = useState(() => {
    const cleaned = payload.text
      .replace(/https?:\/\/\S+/g, '')
      .trim();
    return cleaned.slice(0, 300);
  });

  // Existing circle attach state
  const [targetCircleId, setTargetCircleId] = useState<string>(
    suggestedCircleId ?? existingCircles[0]?.id ?? ''
  );
  const [circleQuery, setCircleQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [autoFetching, setAutoFetching] = useState(false);
  const [autoFetchNote, setAutoFetchNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const filesRef = useRef<PreviewFile[]>(files);
  filesRef.current = files;

  useEffect(() => {
    return () => {
      filesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    };
  }, []);

  // Auto-fetch images and space metadata when shared a X/Bluesky post URL without attached files
  useEffect(() => {
    if (payload.files.length > 0 || !primaryUrl || !isSupportedPostUrl(primaryUrl)) {
      return;
    }
    let cancelled = false;
    (async () => {
      setAutoFetching(true);
      setAutoFetchNote(null);
      try {
        const fetched = await fetchOshinagakiFromUrl(primaryUrl, areas, days, existingCircles);
        if (cancelled) return;
        if (fetched.status !== 'ok') {
          setAutoFetchNote(
            `${fetched.error ?? '画像を自動取得できませんでした'}（このままURLだけで登録できます）`
          );
          if (fetched.snsUrl) setSnsUrl((prev) => prev || fetched.snsUrl);
          if (fetched.sourceUrl) setSourceUrl(fetched.sourceUrl);
          if (fetched.hint.day) setDay(fetched.hint.day);
          if (fetched.hint.area) setArea(fetched.hint.area);
          if (fetched.hint.block) setBlock((prev) => prev || fetched.hint.block || '');
          if (fetched.hint.space) setSpace((prev) => prev || fetched.hint.space || '');
          return;
        }

        if (fetched.authorName) {
          setName((prev) => (!prev || prev.startsWith('@') ? fetched.authorName.slice(0, 60) : prev));
        }
        if (fetched.sourceUrl) setSourceUrl(fetched.sourceUrl);
        if (fetched.snsUrl) setSnsUrl(fetched.snsUrl);
        if (fetched.hint.day) setDay(fetched.hint.day);
        if (fetched.hint.area) setArea(fetched.hint.area);
        if (fetched.hint.block) setBlock((prev) => prev || fetched.hint.block || '');
        if (fetched.hint.space) setSpace((prev) => prev || fetched.hint.space || '');
        if (fetched.text) {
          setMemo((prev) => prev || fetched.text.replace(/https?:\/\/\S+/g, '').trim().slice(0, 300));
        }
        if (fetched.suggestedCircleId) {
          setTargetCircleId(fetched.suggestedCircleId);
          setMode('existing');
        }

        const downloaded: PreviewFile[] = [];
        for (let i = 0; i < fetched.photoUrls.length; i++) {
          try {
            const blob = await downloadImageBlob(fetched.photoUrls[i]);
            if (cancelled) {
              downloaded.forEach((d) => URL.revokeObjectURL(d.previewUrl));
              return;
            }
            const f = new File([blob], `shared-post-${i + 1}.jpg`, {
              type: blob.type || 'image/jpeg',
            });
            downloaded.push({ id: createId(), file: f, previewUrl: URL.createObjectURL(f) });
          } catch {
            // Skip individual failed image
          }
        }
        if (cancelled) {
          downloaded.forEach((d) => URL.revokeObjectURL(d.previewUrl));
          return;
        }
        if (downloaded.length > 0) {
          setFiles((prev) => [...prev, ...downloaded]);
          setOshinagakiStatus('has_menu');
        }
      } catch {
        if (!cancelled) {
          setAutoFetchNote('投稿の自動取得に失敗しました。URLだけで登録するか手動で画像を追加してください。');
        }
      } finally {
        if (!cancelled) setAutoFetching(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredExisting = useMemo(() => {
    const q = circleQuery.trim().toLowerCase();
    if (!q) return existingCircles;
    return existingCircles.filter((c) => {
      const hay = `${c.name} ${c.author} ${formatSpaceLabel(c)} ${c.memo}`.toLowerCase();
      return hay.includes(q);
    });
  }, [existingCircles, circleQuery]);

  const handleAddFiles = (selected: FileList | null) => {
    if (!selected || selected.length === 0) return;
    const next: PreviewFile[] = [];
    for (const f of Array.from(selected)) {
      if (!f.type.startsWith('image/')) continue;
      next.push({ id: createId(), file: f, previewUrl: URL.createObjectURL(f) });
    }
    if (next.length > 0) {
      setFiles((prev) => [...prev, ...next]);
    }
  };

  const handleRemoveFile = (id: string) => {
    setFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const buildCompressedImages = async (circleId: string): Promise<OshinagakiImage[]> => {
    const records: OshinagakiImage[] = [];
    for (const item of files) {
      const compressed = await compressOshinagakiImage(item.file);
      const imageId = createId();
      records.push({
        id: imageId,
        circleId,
        eventId,
        fullBlob: compressed.fullBlob,
        thumbBlob: compressed.thumbBlob,
        mimeType: compressed.mimeType,
        width: compressed.width,
        height: compressed.height,
        byteSize: compressed.fullBlob.size + compressed.thumbBlob.size,
        createdAt: Date.now(),
      });
    }
    return records;
  };

  const handleSave = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const now = Date.now();
      if (mode === 'new') {
        const finalName = name.trim() || (screenName ? `@${screenName}` : '共有サークル');
        const circleId = createId();
        const imageRecords = await buildCompressedImages(circleId);
        const imageIds = imageRecords.map((img) => img.id);
        const record: CircleRecord = {
          id: circleId,
          eventId,
          name: finalName,
          author: '',
          day: days.length <= 1 ? days[0] ?? '1日目' : day,
          area: areas.length === 0 ? '' : area,
          block: block.trim(),
          space: space.trim(),
          oshinagakiStatus: imageIds.length > 0 ? oshinagakiStatus : 'waiting',
          priority,
          collected: false,
          budget: 0,
          memo: memo.trim(),
          sourceUrl: sourceUrl.trim(),
          snsUrl: snsUrl.trim(),
          imageIds,
          createdAt: now,
          updatedAt: now,
        };
        await db.transaction('rw', db.circles, db.images, async () => {
          if (imageRecords.length > 0) {
            await db.images.bulkAdd(imageRecords);
          }
          await db.circles.add(record);
        });
        onImported(circleId);
        return;
      }

      // Attach to existing circle
      const target = existingCircles.find((c) => c.id === targetCircleId);
      if (!target) {
        setError('追加先のサークルを選択してください。');
        return;
      }
      const newImageRecords = await buildCompressedImages(target.id);
      const newImageIds = newImageRecords.map((img) => img.id);
      const mergedImageIds = [...newImageIds, ...target.imageIds];
      const nextMemo =
        memo.trim() && !target.memo.includes(memo.trim())
          ? target.memo
            ? `${target.memo}\n${memo.trim()}`
            : memo.trim()
          : target.memo;

      await db.transaction('rw', db.circles, db.images, async () => {
        if (newImageRecords.length > 0) {
          await db.images.bulkAdd(newImageRecords);
        }
        await db.circles.update(target.id, {
          imageIds: mergedImageIds,
          oshinagakiStatus:
            newImageIds.length > 0 ? oshinagakiStatus : target.oshinagakiStatus,
          area: target.area || (hint.area ?? ''),
          block: target.block || (hint.block ?? ''),
          space: target.space || (hint.space ?? ''),
          sourceUrl: sourceUrl.trim() || target.sourceUrl,
          snsUrl: target.snsUrl || snsUrl.trim(),
          memo: nextMemo,
          updatedAt: now,
        });
      });
      onImported(target.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : '共有データの保存に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Share2 className="h-4 w-4 text-sky-400" />
            <div>
              <h2 className="text-sm font-bold">共有からクイック取り込み</h2>
              <p className="text-[11px] text-slate-300">取り込み先イベント: {eventName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Mode switcher */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setMode('new')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                mode === 'new'
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              新規サークル登録
            </button>
            <button
              type="button"
              onClick={() => setMode('existing')}
              disabled={existingCircles.length === 0}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition disabled:opacity-40 ${
                mode === 'existing'
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              既存サークルに追加
              {suggestedCircleId && (
                <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-700">
                  候補あり
                </span>
              )}
            </button>
          </div>

          {/* Shared images */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                お品書き画像（{files.length}枚）
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                画像を追加
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleAddFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {autoFetching && (
              <div className="mb-2 flex items-center gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>SNS投稿から画像と配置情報を自動取得中...</span>
              </div>
            )}
            {autoFetchNote && (
              <div className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                {autoFetchNote}
              </div>
            )}

            {files.length > 0 ? (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  {files.map((item) => (
                    <div
                      key={item.id}
                      className="group relative aspect-[3/4] overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                    >
                      <img
                        src={item.previewUrl}
                        alt="共有画像"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(item.id)}
                        aria-label="画像を除外"
                        className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOshinagakiStatus('has_menu')}
                    className={`rounded-lg border py-1.5 text-xs font-bold transition ${
                      oshinagakiStatus === 'has_menu'
                        ? 'border-sky-500 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    お品書きとして登録
                  </button>
                  <button
                    type="button"
                    onClick={() => setOshinagakiStatus('waiting')}
                    className={`rounded-lg border py-1.5 text-xs font-bold transition ${
                      oshinagakiStatus === 'waiting'
                        ? 'border-amber-500 bg-amber-50 text-amber-800'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    お品書き待ち（告知画像）
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-center text-xs text-slate-500">
                画像は含まれていません。このまま「お品書き待ち」で登録するか、上のボタンから画像を追加できます。
              </div>
            )}
          </div>

          {sourceUrl && (
            <div className="flex items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-900">
              <Link2 className="h-3.5 w-3.5 shrink-0 text-sky-600" />
              <span className="truncate">{sourceUrl}</span>
            </div>
          )}

          {mode === 'new' ? (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">サークル名</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例: 〇〇サークル（空欄なら自動入力）"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {days.length > 1 && (
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">日程</label>
                    <select
                      value={day}
                      onChange={(e) => setDay(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-2 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                    >
                      {days.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {areas.length > 0 && (
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">地区</label>
                    <select
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-2 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">未定</option>
                      {areas.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">ブロック</label>
                  <input
                    type="text"
                    value={block}
                    onChange={(e) => setBlock(e.target.value)}
                    placeholder="例: あ / A"
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">スペース</label>
                  <input
                    type="text"
                    value={space}
                    onChange={(e) => setSpace(e.target.value)}
                    placeholder="例: 12a"
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['high', '最優先', 'bg-rose-50 text-rose-700 border-rose-300'],
                    ['medium', '通常', 'bg-indigo-50 text-indigo-700 border-indigo-300'],
                    ['low', '余裕あれば', 'bg-slate-100 text-slate-700 border-slate-300'],
                  ] as const
                ).map(([val, label, activeCls]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setPriority(val)}
                    className={`rounded-xl border py-1.5 text-xs font-bold transition ${
                      priority === val ? activeCls : 'border-slate-200 bg-white text-slate-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">元投稿URL</label>
                <input
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://x.com/..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">SNS URL</label>
                <input
                  type="url"
                  value={snsUrl}
                  onChange={(e) => setSnsUrl(e.target.value)}
                  placeholder="https://x.com/..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">メモ</label>
                <textarea
                  rows={2}
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  placeholder="共有テキストなど"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={circleQuery}
                  onChange={(e) => setCircleQuery(e.target.value)}
                  placeholder="追加先のサークル名・配置で検索..."
                  className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                {filteredExisting.map((circle) => {
                  const selected = circle.id === targetCircleId;
                  const isSuggested = circle.id === suggestedCircleId;
                  return (
                    <button
                      key={circle.id}
                      type="button"
                      onClick={() => setTargetCircleId(circle.id)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                        selected
                          ? 'border-indigo-500 bg-indigo-50'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-slate-900">
                            {circle.name}
                          </span>
                          {isSuggested && (
                            <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                              一致候補
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-slate-500">
                          {formatSpaceLabel(circle) || '配置未設定'} ・ 画像{circle.imageIds.length}枚
                        </p>
                      </div>
                      <span
                        className={`ml-2 h-4 w-4 shrink-0 rounded-full border-2 ${
                          selected
                            ? 'border-indigo-600 bg-indigo-600'
                            : 'border-slate-300 bg-white'
                        }`}
                      />
                    </button>
                  );
                })}
                {filteredExisting.length === 0 && (
                  <p className="py-4 text-center text-xs text-slate-400">
                    該当するサークルが見つかりません。
                  </p>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200"
          >
            キャンセル
          </button>
          <button
            type="button"
            disabled={busy || autoFetching}
            onClick={() => void handleSave()}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {busy
              ? '保存中...'
              : autoFetching
                ? '画像を取得中...'
                : mode === 'new'
                  ? 'この内容で登録'
                  : '選んだサークルに追加'}
          </button>
        </div>
      </div>
    </div>
  );
}
