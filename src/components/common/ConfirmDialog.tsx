import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'default';
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
}: ConfirmDialogProps) {
  const confirmButtonClass =
    variant === 'danger'
      ? 'bg-[#D52B1E] hover:bg-[#B42318] dark:bg-[#E5484D] dark:hover:bg-[#D53F44] text-white'
      : variant === 'warning'
        ? 'bg-amber-600 hover:bg-amber-700 text-white'
        : 'bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900';

  const iconBgClass =
    variant === 'danger'
      ? 'bg-[#D52B1E]/[0.07] text-[#D52B1E] border-[#D52B1E]/20 dark:bg-[#E5484D]/12 dark:text-[#E5484D] dark:border-[#E5484D]/25'
      : variant === 'warning'
        ? 'bg-amber-500/[0.08] text-amber-600 border-amber-500/20 dark:bg-amber-500/12 dark:text-amber-400 dark:border-amber-500/25'
        : 'bg-zinc-100 text-zinc-600 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-transparent text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${confirmButtonClass}`}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div className={`shrink-0 flex h-8 w-8 items-center justify-center rounded-md border ${iconBgClass}`}>
          <AlertTriangle className="w-4 h-4" />
        </div>
        <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed pt-0.5">{message}</p>
      </div>
    </Modal>
  );
}
