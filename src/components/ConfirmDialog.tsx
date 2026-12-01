interface ConfirmDialogProps {
  title: string;
  description?: string;
  confirmLabel: string;
  confirmTone?: 'emerald' | 'slate' | 'rose';
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  confirmTone = 'emerald',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white p-5 text-slate-900 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-base font-bold leading-snug">{title}</h3>
        {description && (
          <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-600">
            {description}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 transition active:scale-95 hover:bg-slate-200"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-xs transition active:scale-95 ${
              confirmTone === 'emerald'
                ? 'bg-emerald-600 hover:bg-emerald-500'
                : confirmTone === 'rose'
                  ? 'bg-rose-600 hover:bg-rose-500'
                  : 'bg-slate-800 hover:bg-slate-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
