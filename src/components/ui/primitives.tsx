import React, { useEffect, useState } from 'react';
import { Coffee, X } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'matcha' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'bg-[#3D2817] text-[#FAF6F0] hover:bg-[#2B1B0F] active:scale-[0.99] disabled:bg-[#3D2817]/40',
      secondary:
        'bg-[#C98A3E] text-white hover:bg-[#B47831] active:scale-[0.99] disabled:bg-[#C98A3E]/40',
      matcha:
        'bg-[#5B7A43] text-white hover:bg-[#4B6637] active:scale-[0.99] disabled:bg-[#5B7A43]/40',
      outline:
        'bg-white text-[#3D2817] border border-[#E8DDD0] hover:border-[#3D2817] hover:bg-[#FAF6F0]',
      ghost: 'bg-transparent text-[#30251D] hover:bg-[#E8DDD0]/50',
      danger: 'bg-[#A63A2B] text-white hover:bg-[#8B2F22] disabled:opacity-50',
    };
    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'min-h-[40px] sm:min-h-0 sm:h-9 px-3.5 py-2 sm:py-0 text-sm',
      md: 'min-h-[44px] sm:h-11 px-4 sm:px-5 py-2 sm:py-0 text-sm',
      lg: 'min-h-[48px] sm:h-12 px-5 sm:px-6 py-2.5 sm:py-0 text-base',
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-lg font-medium max-w-full text-center leading-snug sm:whitespace-nowrap shrink-0 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C98A3E] disabled:cursor-not-allowed touch-manipulation',
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'w-full min-w-0 max-w-full h-11 rounded-lg border border-[#E8DDD0] bg-white px-3.5 text-base sm:text-sm text-[#30251D] placeholder:text-[#82776D]/75 transition-colors focus:border-[#3D2817] focus:outline-none disabled:bg-[#FAF6F0] disabled:opacity-60',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'w-full min-w-0 max-w-full h-11 rounded-lg border border-[#E8DDD0] bg-white px-3.5 text-base sm:text-sm text-[#30251D] transition-colors focus:border-[#3D2817] focus:outline-none disabled:bg-[#FAF6F0] disabled:opacity-60',
      className,
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = 'Select';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full min-w-0 max-w-full rounded-lg border border-[#E8DDD0] bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#30251D] placeholder:text-[#82776D]/75 transition-colors focus:border-[#3D2817] focus:outline-none disabled:bg-[#FAF6F0] disabled:opacity-60 resize-y',
      className,
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export function FieldLabel({
  children,
  required,
  htmlFor,
}: {
  children: React.ReactNode;
  required?: boolean;
  htmlFor?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-sm font-medium text-[#30251D] mb-1.5 leading-snug"
    >
      {children}
      {required && <span className="text-[#A63A2B] ml-0.5">*</span>}
    </label>
  );
}

export function SafeImage({
  src,
  alt,
  className,
  fallbackTitle,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center bg-[#EFE7DC] text-[#82776D] p-4 text-center select-none',
          className,
        )}
        role="img"
        aria-label={alt}
      >
        <Coffee className="w-7 h-7 text-[#C98A3E] mb-2" strokeWidth={1.5} />
        <span className="text-xs font-medium text-[#3D2817]/80 line-clamp-2">
          {fallbackTitle || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn('object-cover', className)}
    />
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#30251D]/55 backdrop-blur-[1px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          'w-full max-w-[100vw] bg-white rounded-t-2xl sm:rounded-xl border border-[#E8DDD0] shadow-xl max-h-[92dvh] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0',
          maxWidthClass,
        )}
      >
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#E8DDD0] shrink-0">
          <div className="min-w-0">
            <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#3D2817] leading-snug break-words">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs sm:text-sm text-[#82776D] mt-0.5 break-words">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex items-center justify-center w-10 h-10 -mr-1.5 -mt-1 rounded-lg text-[#82776D] hover:text-[#3D2817] hover:bg-[#FAF6F0] transition-colors shrink-0 touch-manipulation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain flex-1 min-h-0">{children}</div>
      </div>
    </div>
  );
}
