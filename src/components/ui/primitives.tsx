import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { X } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'sm' | 'md' | 'lg' | 'icon';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'secondary', size = 'md', type = 'button', ...props }, ref) => {
    const variantCls = {
      primary:
        'bg-[var(--accent-primary)] text-white hover:brightness-110 border border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] active:scale-[0.985]',
      secondary:
        'bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] shadow-[var(--inner-edge)]',
      outline:
        'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] border border-[var(--border-strong)]',
      ghost: 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]',
      danger: 'bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 border border-rose-500/30'
    }[variant];

    const sizeCls = {
      sm: 'h-8 px-2.5 text-xs rounded-lg gap-1.5',
      md: 'h-9 px-3.5 text-sm rounded-lg gap-2',
      lg: 'h-10 px-4 text-sm rounded-xl gap-2',
      icon: 'h-8 w-8 rounded-lg p-0 justify-center'
    }[size];

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center font-medium transition-[background-color,border-color,color,opacity,transform] duration-150 cursor-pointer disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary-ink)]/70 whitespace-nowrap shrink-0',
          variantCls,
          sizeCls,
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'w-full h-9 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:outline-none focus:border-[var(--accent-primary-ink)]/65 focus:ring-2 focus:ring-[var(--accent-primary-soft)] transition-[border-color,box-shadow] duration-150',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:outline-none focus:border-[var(--accent-primary-ink)]/65 focus:ring-2 focus:ring-[var(--accent-primary-soft)] transition-[border-color,box-shadow] duration-150 resize-y',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export function Switch({
  checked,
  onCheckedChange,
  id,
  ariaLabel,
  disabled
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  id?: string;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <SwitchPrimitive.Root
      id={id}
      aria-label={ariaLabel}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onCheckedChange}
      className={cn(
        'w-10 h-5.5 rounded-full p-0.5 transition-colors duration-150 cursor-pointer border flex items-center shrink-0 disabled:opacity-45 disabled:cursor-not-allowed',
        checked
          ? 'bg-[var(--accent-primary)] border-[var(--accent-primary-border)] justify-end'
          : 'bg-[var(--bg-input)] border-[var(--border-strong)] justify-start'
      )}
    >
      <SwitchPrimitive.Thumb className="block w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-150" />
    </SwitchPrimitive.Root>
  );
}

export function PrecisionSlider({
  value,
  min,
  max,
  step = 1,
  onChange,
  ariaLabel,
  className,
  disabled
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => onChange(Number(e.target.value))}
      className={cn('alta-slider w-full disabled:opacity-40 disabled:cursor-not-allowed', className)}
    />
  );
}

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({
  children,
  className,
  title,
  description
}: {
  children: React.ReactNode;
  className?: string;
  title: string;
  description?: string;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/65 animate-in" />
      <DialogPrimitive.Content
        dir="rtl"
        lang="fa"
        className={cn(
          'fixed z-50 top-1/2 start-1/2 -translate-x-1/2 -translate-y-1/2 rtl:translate-x-1/2 w-[calc(100vw-2rem)] max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bento-elevated p-5 md:p-6 text-[var(--text-primary)] focus:outline-none alta-modal-pop',
          className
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
  );
}

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;

export function PopoverContent({
  children,
  className,
  align = 'start'
}: {
  children: React.ReactNode;
  className?: string;
  align?: 'start' | 'center' | 'end';
}) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        dir="rtl"
        lang="fa"
        align={align}
        sideOffset={6}
        className={cn(
          'z-50 rounded-2xl bento-elevated p-3 text-[var(--text-primary)] focus:outline-none animate-in',
          className
        )}
      >
        {children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  );
}

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({ children }: { children: React.ReactNode }) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        dir="rtl"
        lang="fa"
        sideOffset={6}
        className="z-50 rounded-lg bento-elevated px-2.5 py-1.5 text-xs text-[var(--text-primary)] max-w-xs"
      >
        {children}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}
