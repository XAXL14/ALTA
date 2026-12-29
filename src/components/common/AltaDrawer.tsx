import type { ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/utils/cn';

interface AltaDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  side?: 'end' | 'center';
  maxWidthClass?: string;
  children: ReactNode;
}

export function AltaDrawer({
  open,
  onOpenChange,
  title,
  description,
  side = 'end',
  maxWidthClass = 'max-w-lg',
  children
}: AltaDrawerProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/65 animate-in" />
        <DialogPrimitive.Content
          dir="rtl"
          lang="fa"
          className={cn(
            'fixed z-50 bento-elevated text-[var(--text-primary)] focus:outline-none overflow-y-auto',
            side === 'end'
              ? 'inset-y-0 end-0 w-[min(94vw,460px)] border-s border-[var(--border-strong)] p-5 sm:p-6 alta-drawer-slide'
              : cn(
                  'top-1/2 start-1/2 -translate-x-1/2 -translate-y-1/2 rtl:translate-x-1/2 w-[calc(100vw-2rem)] max-h-[90vh] rounded-2xl p-5 md:p-6 alta-modal-pop',
                  maxWidthClass
                )
          )}
        >
          <div className="flex items-start justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-hairline)]">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-base font-bold text-[var(--text-primary)]">
                {title}
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="text-xs text-[var(--text-muted)] mt-1">
                  {description}
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0 transition-colors"
              aria-label="بستن"
            >
              <X className="w-4 h-4" />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
