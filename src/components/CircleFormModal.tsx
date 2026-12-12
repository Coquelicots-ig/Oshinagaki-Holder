import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  ImagePlus,
  Maximize2,
  Trash2,
  X,
} from 'lucide-react';
import { createId, db, deleteCircleWithImages } from '../db';
import type {
  CircleRecord,
  OshinagakiImage,
  OshinagakiStatus,
  Priority,
} from '../types';
import { compressOshinagakiImage } from '../utils/imageCompress';
import { toSafeHttpUrl } from '../utils/safeUrl';
import { useObjectUrl } from '../hooks/useObjectUrl';

interface CircleFormModalProps {
  eventId: string;
  days: string[];
  areas: string[];
  initialCircle: CircleRecord | null; // null = create new
  onOpenViewer?: (circleId: string) => void;
  onClose: () => void;
}

interface PendingImage {
  id: string;
  isNew: boolean;
  thumbBlob: Blob;
  fullBlob?: Blob;
  mimeType?: string;
  width?: number;
  height?: number;
}

function ImageThumbPreview({
  item,
  index,
  total,
  onMove,
  onRemove,
}: {
  item: PendingImage;
  index: number;
  total: number;
  onMove: (from: number, to: number) => void;
  onRemove: (id: string) => void;
}) {
  const url = useObjectUrl(item.thumbBlob);
  return (
    <div className="relative aspect-[3/4] w-24 shrink-0 overflow-hidden rounded-lg bg-slate-200 ring-1 ring-slate-300">
      {url && <img src={url} alt="" className="h-full w-full object-cover" />}
      <button
        type="button"
        onClick={() => onRemove(item.id)}
        aria-label="画像を削除"
        className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white shadow"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      {total > 1 && (
        <div className="absolute inset-x-1 bottom-1 flex justify-between">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(index, index - 1)}
            className="flex h-6 w-6 items-center justify-center rounded bg-black/65 text-white disabled:opacity-30"
          >
            <ArrowLeft className="h-3 w-3" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(index, index + 1)}
            className="flex h-6 w-6 items-center justify-center rounded bg-black/65 text-white disabled:opacity-30"
          >
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}

export function CircleFormModal({
  eventId,
  days,
  areas,
  initialCircle,
  onOpenViewer,
  onClose,
}: CircleFormModalProps) {
  const isEditing = Boolean(initialCircle);
  const isSingleDay = days.length <= 1;

  const [name, setName] = useState(initialCircle?.name ?? '');
  const [author, setAuthor] = useState(initialCircle?.author ?? '');
  const [day, setDay] = useState(initialCircle?.day ?? days[0] ?? '1日目');
  const [area, setArea] = useState(initialCircle?.area ?? areas[0] ?? '');
  const [block, setBlock] = useState(initialCircle?.block ?? '');
  const [space, setSpace] = useState(initialCircle?.space ?? '');
  const [oshinagakiStatus, setOshinagakiStatus] = useState<OshinagakiStatus>(
    initialCircle?.oshinagakiStatus ?? 'waiting'
  );
  const [priority, setPriority] = useState<Priority>(initialCircle?.priority ?? 'medium');
  const [collected, setCollected] = useState(initialCircle?.collected ?? false);
  const [hasMailOrder, setHasMailOrder] = useState(initialCircle?.hasMailOrder ?? false);
  const [budget, setBudget] = useState(initialCircle?.budget ? String(initialCircle.budget) : '');
  const [sourceUrl, setSourceUrl] = useState(initialCircle?.sourceUrl ?? '');
  const [snsUrl, setSnsUrl] = useState(initialCircle?.snsUrl ?? '');
  const [memo, setMemo] = useState(initialCircle?.memo ?? '');

  const [images, setImages] = useState<PendingImage[]>([]);
  const [removedImageIds, setRemovedImageIds] = useState<string[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Load existing images when editing
  useEffect(() => {
    if (!initialCircle || initialCircle.imageIds.length === 0) return;
    let cancelled = false;
    (async () => {
      const loaded = await db.images.bulkGet(initialCircle.imageIds);
      if (cancelled) return;
      const ordered: PendingImage[] = [];
      for (const img of loaded) {
        if (img) {
          ordered.push({ id: img.id, isNew: false, thumbBlob: img.thumbBlob });
        }
      }
      setImages(ordered);
    })();
    return () => {
      cancelled = true;
    };
  }, [initialCircle]);

  const handleAddFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    setFormError(null);
    setCompressing(true);
    try {
      const added: PendingImage[] = [];
      let failedCount = 0;
      for (const file of files) {
        try {
          const compressed = await compressOshinagakiImage(file);
          added.push({
            id: createId(),
            isNew: true,
            thumbBlob: compressed.thumbBlob,
            fullBlob: compressed.fullBlob,
            mimeType: compressed.mimeType,
            width: compressed.width,
            height: compressed.height,
          });
        } catch {
          failedCount += 1;
        }
      }
      if (added.length > 0) {
        setImages((prev) => [...added, ...prev]);
        if (oshinagakiStatus === 'waiting' || oshinagakiStatus === 'none') {
          setOshinagakiStatus('has_menu');
        }
      }
      if (failedCount > 0) {
        setFormError(
          `${failedCount}枚の画像を読み込めませんでした（破損または非対応形式の可能性があります）。`
        );
      }
    } finally {
      setCompressing(false);
    }
  };

  const handleAddFilesRef = useRef(handleAddFiles);
  handleAddFilesRef.current = handleAddFiles;

  // Support Ctrl+V image paste inside modal
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedImages: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) pastedImages.push(file);
        }
      }
      if (pastedImages.length > 0) {
        e.preventDefault();
        void handleAddFilesRef.current(pastedImages);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleRemoveImage = (id: string) => {
    const target = images.find((img) => img.id === id);
    const remainingCount = images.length - (target ? 1 : 0);
    setImages((prev) => prev.filter((img) => img.id !== id));
    if (target && !target.isNew) {
      setRemovedImageIds((r) => (r.includes(id) ? r : [...r, id]));
    }
    if (remainingCount === 0 && oshinagakiStatus === 'has_menu') {
      setOshinagakiStatus('waiting');
    }
  };

  const handleMoveImage = (from: number, to: number) => {
    setImages((prev) => {
      if (to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setFormError(null);
    setSaving(true);
    try {
      const now = Date.now();
      const circleId = initialCircle?.id ?? createId();
      const finalStatus: OshinagakiStatus =
        images.length === 0 && oshinagakiStatus === 'has_menu'
          ? 'waiting'
          : oshinagakiStatus;

      const parsedBudget = parseInt(budget.replace(/[^\d]/g, ''), 10) || 0;
      const record: CircleRecord = {
        id: circleId,
        eventId,
        name: name.trim(),
        author: author.trim(),
        day,
        area: area.trim(),
        block: block.trim(),
        space: space.trim(),
        oshinagakiStatus: finalStatus,
        priority,
        collected,
        hasMailOrder,
        budget: parsedBudget,
        memo: memo.trim(),
        sourceUrl: sourceUrl.trim(),
        snsUrl: snsUrl.trim(),
        imageIds: images.map((img) => img.id),
        createdAt: initialCircle?.createdAt ?? now,
        updatedAt: now,
      };

      const newImages: OshinagakiImage[] = images
        .filter((img) => img.isNew && img.fullBlob)
        .map((img, idx) => ({
          id: img.id,
          circleId,
          eventId,
          fullBlob: img.fullBlob!,
          thumbBlob: img.thumbBlob,
          mimeType: img.mimeType ?? 'image/webp',
          width: img.width ?? 0,
          height: img.height ?? 0,
          byteSize: (img.fullBlob?.size ?? 0) + (img.thumbBlob?.size ?? 0),
          createdAt: now + idx,
        }));

      await db.transaction('rw', db.circles, db.images, async () => {
        if (removedImageIds.length > 0) {
          await db.images.bulkDelete(removedImageIds);
        }
        if (newImages.length > 0) {
          await db.images.bulkAdd(newImages);
        }
        await db.circles.put(record);
      });

      onClose();
    } catch (err) {
      const isQuota =
        err instanceof DOMException &&
        (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
      setFormError(
        isQuota
          ? '端末の保存容量が不足しています。不要なイベントデータを削除してから再度お試しください。'
          : err instanceof Error
            ? `保存に失敗しました: ${err.message}`
            : '保存に失敗しました。'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialCircle) return;
    setFormError(null);
    try {
      await deleteCircleWithImages(initialCircle.id);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? `削除に失敗しました: ${err.message}` : '削除に失敗しました。');
    }
  };

  const safeSourceUrl = toSafeHttpUrl(sourceUrl);
  const safeSnsUrl = toSafeHttpUrl(snsUrl);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-base font-bold text-slate-900">
            {isEditing ? 'サークル・お品書きを編集' : 'サークルを追加'}
          </h2>
          <div className="flex items-center gap-1.5">
            {initialCircle && initialCircle.imageIds.length > 0 && onOpenViewer && (
              <button
                type="button"
                onClick={() => onOpenViewer(initialCircle.id)}
                className="flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-slate-700"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>拡大表示</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {formError && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 ring-1 ring-rose-200">
              {formError}
            </div>
          )}
          {/* Oshinagaki Images section (top priority for fast addition!) */}
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-indigo-950">
                お品書き画像（複数OK・ペースト対応）
              </label>
              {compressing && (
                <span className="text-[11px] font-medium text-indigo-600">圧縮中...</span>
              )}
            </div>

            <div className="mt-2 flex items-center gap-2 overflow-x-auto pb-1">
              <label className="flex aspect-[3/4] w-24 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-indigo-300 bg-white text-indigo-600 transition hover:bg-indigo-50">
                <ImagePlus className="h-6 w-6" />
                <span className="text-[11px] font-bold">画像を追加</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) void handleAddFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>

              {images.map((item, idx) => (
                <ImageThumbPreview
                  key={item.id}
                  item={item}
                  index={idx}
                  total={images.length}
                  onMove={handleMoveImage}
                  onRemove={handleRemoveImage}
                />
              ))}
            </div>

            <div className="mt-2.5 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600">ステータス:</span>
                {images.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setOshinagakiStatus('has_menu')}
                    className={`rounded-md px-2.5 py-1 text-xs font-bold transition ${
                      oshinagakiStatus === 'has_menu'
                        ? 'bg-sky-600 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    お品書きあり
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOshinagakiStatus('waiting')}
                  className={`rounded-md px-2.5 py-1 text-xs font-bold transition ${
                    oshinagakiStatus === 'waiting'
                      ? 'bg-amber-500 text-white'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                  }`}
                >
                  お品書き待ち
                </button>
                <button
                  type="button"
                  onClick={() => setOshinagakiStatus('none')}
                  className={`rounded-md px-2.5 py-1 text-xs font-bold transition ${
                    oshinagakiStatus === 'none'
                      ? 'bg-slate-700 text-white'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                  }`}
                >
                  出さない
                </button>
              </div>
              {images.length > 0 && (
                <p className="text-[10px] text-slate-500">
                  参加表明・スペース告知の画像を入れて「お品書き待ち」のまま登録できます。
                </p>
              )}
            </div>
          </div>

          {/* Circle Name & Author */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                サークル名 <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例: 星屑アトリエ"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">作家名</label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="例: あおい"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Space info: Day (multi-day only) / Area / Block / Space */}
          <div className="space-y-2">
            {areas.length > 0 && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  地区・ホール（タップ選択／自由入力）
                </label>
                <div className="no-scrollbar flex items-center gap-1 overflow-x-auto pb-1">
                  {areas.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setArea(area === a ? '' : a)}
                      className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-bold transition ${
                        area === a
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setArea('')}
                    className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      area === ''
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                    }`}
                  >
                    なし
                  </button>
                </div>
              </div>
            )}

            <div className={`grid gap-2 ${isSingleDay ? 'grid-cols-3' : 'grid-cols-4'}`}>
              {!isSingleDay && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">日程</label>
                  <select
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  >
                    {days.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                    {!days.includes(day) && day && <option value={day}>{day}</option>}
                  </select>
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  地区・ホール
                </label>
                <input
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder={areas.length > 0 ? areas[0] : 'なし可'}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">ブロック</label>
                <input
                  type="text"
                  value={block}
                  onChange={(e) => setBlock(e.target.value)}
                  placeholder="A / あ"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">スペース</label>
                <input
                  type="text"
                  value={space}
                  onChange={(e) => setSpace(e.target.value)}
                  placeholder="01a"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Priority & Budget */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">優先度</label>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['high', '高', 'bg-rose-600 text-white'],
                    ['medium', '中', 'bg-amber-500 text-white'],
                    ['low', '低', 'bg-slate-600 text-white'],
                  ] as const
                ).map(([val, label, activeCls]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setPriority(val)}
                    className={`rounded-lg py-1.5 text-xs font-bold ${
                      priority === val
                        ? activeCls
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">予算 (円)</label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {/* URLs */}
          <div className="space-y-2.5">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">お品書き元投稿 URL</label>
                {safeSourceUrl && (
                  <a
                    href={safeSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-[11px] font-medium text-indigo-600"
                  >
                    開く <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <input
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://x.com/..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">
                  サークルSNS / Webカタログ URL
                </label>
                {safeSnsUrl && (
                  <a
                    href={safeSnsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-[11px] font-medium text-indigo-600"
                  >
                    開く <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <input
                type="url"
                value={snsUrl}
                onChange={(e) => setSnsUrl(e.target.value)}
                placeholder="https://x.com/... または Pixiv等"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Memo */}
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">自由メモ</label>
            <textarea
              rows={3}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="狙う頒布物・注意点・先着ノベルティなど"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {/* Mail Order & Collected Checkboxes */}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-teal-50/70 px-3 py-2.5 ring-1 ring-teal-200">
              <input
                type="checkbox"
                checked={hasMailOrder}
                onChange={(e) => setHasMailOrder(e.target.checked)}
                className="h-4 w-4 rounded border-teal-300 text-teal-600 focus:ring-teal-500"
              />
              <span className="text-sm font-bold text-teal-900">通販あり</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200">
              <input
                type="checkbox"
                checked={collected}
                onChange={(e) => setCollected(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-sm font-bold text-slate-800">回収済み</span>
            </label>
          </div>

          {/* Delete button (edit mode only) */}
          {isEditing && (
            <div className="border-t border-slate-200 pt-3">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  このサークルを削除する
                </button>
              ) : (
                <div className="flex items-center justify-between rounded-lg bg-rose-50 px-3 py-2">
                  <span className="text-xs font-bold text-rose-800">このサークルを削除しますか？</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200"
                    >
                      やめる
                    </button>
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="rounded bg-rose-600 px-2.5 py-1 text-xs font-bold text-white"
                    >
                      削除する
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </form>

        {/* Footer buttons */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 safe-bottom">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200"
          >
            キャンセル
          </button>
          <button
            type="button"
            disabled={!name.trim() || saving || compressing}
            onClick={(e) => void handleSubmit(e)}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold text-white shadow-xs transition active:scale-95 hover:bg-indigo-500 disabled:opacity-40"
          >
            {saving ? '保存中...' : isEditing ? '更新する' : '追加する'}
          </button>
        </div>
      </div>
    </div>
  );
}
