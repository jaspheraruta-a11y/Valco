import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from './primitives';
import { cn } from '../../lib/utils';

const DEFAULT_STORAGE_KEY = 'valco.demoPreview.seen';
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** sessionStorage can throw (private mode, disabled storage) — always fail safe. */
function hasSeenDemoPreview(storageKey: string): boolean {
  try {
    return window.sessionStorage.getItem(storageKey) === '1';
  } catch {
    return false;
  }
}

function rememberDemoPreviewSeen(storageKey: string): void {
  try {
    window.sessionStorage.setItem(storageKey, '1');
  } catch {
    // Storage unavailable: the notice still shows, it simply cannot be remembered.
  }
}

export interface DemoPreviewModalProps {
  /** Session-scoped key used to show the notice only once per browser session. */
  storageKey?: string;
  title?: string;
  description?: string;
  noticeTitle?: string;
  notice?: string;
  ctaLabel?: string;
  className?: string;
}

/**
 * One-per-session demonstration notice.
 * Marks itself as seen as soon as it is displayed, so SPA navigation and page
 * refreshes within the same browser session never reopen it.
 */
export function DemoPreviewModal({
  storageKey = DEFAULT_STORAGE_KEY,
  title = 'Welcome to the Demo Preview',
  description = "You're currently viewing a demonstration version of this website, prepared to showcase its proposed features, interface, and functionality.",
  noticeTitle = 'Important Notice',
  notice = 'Please note that some information may be sample data, and certain features may be simulated or not fully functional. This preview is intended for evaluation and presentation purposes only.',
  ctaLabel = 'Explore Demo',
  className,
}: DemoPreviewModalProps) {
  const [open, setOpen] = useState(() => !hasSeenDemoPreview(storageKey));
  const panelRef = useRef<HTMLDivElement>(null);
  const primaryButtonRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const noticeId = useId();

  const dismiss = useCallback(() => setOpen(false), []);

  // Record the visit on first display so refreshes/navigation in this session stay quiet.
  useEffect(() => {
    if (open) rememberDemoPreviewSeen(storageKey);
  }, [open, storageKey]);

  // Scroll lock, initial focus, focus trap, Escape handling, and focus restoration.
  useEffect(() => {
    if (!open) return;

    const body = document.body;
    const html = document.documentElement;
    const previousBodyOverflow = body.style.overflow;
    const previousHtmlOverflow = html.style.overflow;
    const previousPaddingRight = body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - html.clientWidth;

    // `html` sets overflow-x: clip, which stops body overflow from propagating to the
    // viewport — so lock both elements to truly freeze the page behind the dialog.
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => primaryButtonRef.current?.focus(), 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dismiss();
        return;
      }
      if (event.key !== 'Tab') return;

      const panel = panelRef.current;
      if (!panel) return;

      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((node) => node.getClientRects().length > 0);

      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !panel.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !panel.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      html.style.overflow = previousHtmlOverflow;
      body.style.overflow = previousBodyOverflow;
      body.style.paddingRight = previousPaddingRight;
      previouslyFocused?.focus?.();
    };
  }, [open, dismiss]);

  if (!open) return null;

  return (
    <div
      className="valco-demo-overlay fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-[#30251D]/55 p-4 backdrop-blur-[2px] sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={`${descriptionId} ${noticeId}`}
        tabIndex={-1}
        className={cn(
          'valco-demo-panel relative my-auto w-full max-w-md rounded-2xl border border-[#E8DDD0] bg-white shadow-[0_24px_60px_-16px_rgba(61,40,23,0.45)] outline-none sm:max-w-lg',
          className,
        )}
      >
        <button
          type="button"
          onClick={dismiss}
          aria-label="Close demo preview notice"
          className="absolute right-3 top-3 inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#82776D] transition-colors hover:bg-[#FAF6F0] hover:text-[#3D2817] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C98A3E] touch-manipulation sm:right-4 sm:top-4"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="px-6 pb-6 pt-8 sm:px-8 sm:pb-8 sm:pt-9">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#E8DDD0] bg-[#FAF6F0] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#82776D]">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#C98A3E]" aria-hidden="true" />
            Preview Version
          </span>

          <h2
            id={titleId}
            className="mt-4 pr-9 font-serif text-[1.375rem] font-semibold leading-snug text-[#3D2817] sm:text-2xl"
          >
            {title}
          </h2>

          <p id={descriptionId} className="mt-3 text-sm leading-relaxed text-[#82776D]">
            {description}
          </p>

          <div className="mt-5 rounded-xl border border-[#E8DDD0] bg-[#FAF6F0] p-4 sm:p-5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#3D2817]">
              {noticeTitle}
            </h3>
            <p id={noticeId} className="mt-2 text-sm leading-relaxed text-[#82776D]">
              {notice}
            </p>
          </div>

          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              ref={primaryButtonRef}
              size="md"
              onClick={dismiss}
              className="w-full sm:w-auto"
            >
              {ctaLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
