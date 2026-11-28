interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[1px]"
    >
      <div className="max-w-md w-full bg-[#1A1C1F] border border-[#2B2E34] rounded-xl p-6 space-y-5 shadow-xl">
        <div className="space-y-2">
          <h2 id="confirm-dialog-title" className="text-base font-semibold text-[#ECEAE4]">
            {title}
          </h2>
          <p className="text-sm text-[#9E9B93] leading-relaxed">{description}</p>
        </div>
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-[#2B2E34] text-[#CFCBC2] hover:bg-[#23262B] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#B42318] hover:bg-[#912018] text-white cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
