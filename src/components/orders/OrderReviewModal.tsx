import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../providers/AuthProvider';
import type { OrderReview } from '../../types/cafe';
import { Button, FieldLabel, Modal, Textarea } from '../ui/primitives';

const RATING_LABELS: Record<number, string> = {
  1: 'Needs improvement',
  2: 'Fair',
  3: 'Good',
  4: 'Very good',
  5: 'Loved it — Excellent',
};

const MAX_COMMENT_LENGTH = 600;
const DISMISSED_KEY = 'valco_review_dismissed_v1';

export function isReviewPromptDismissed(reference: string): boolean {
  try {
    const raw = window.sessionStorage.getItem(DISMISSED_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw);
    return Array.isArray(list) && list.includes(reference.trim().toUpperCase());
  } catch {
    return false;
  }
}

export function markReviewPromptDismissed(reference: string) {
  try {
    const ref = reference.trim().toUpperCase();
    const raw = window.sessionStorage.getItem(DISMISSED_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    if (!list.includes(ref)) {
      window.sessionStorage.setItem(DISMISSED_KEY, JSON.stringify([...list, ref]));
    }
  } catch {
    // Ignore storage access errors
  }
}

export function StarRatingDisplay({
  rating,
  size = 'sm',
}: {
  rating: number;
  size?: 'xs' | 'sm' | 'md';
}) {
  const iconClass =
    size === 'xs' ? 'w-3.5 h-3.5' : size === 'md' ? 'w-5 h-5' : 'w-4 h-4';

  return (
    <div
      className="inline-flex items-center gap-0.5"
      aria-label={`${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((value) => {
        const active = value <= rating;
        return (
          <Star
            key={value}
            className={`${iconClass} ${
              active ? 'text-[#C98A3E] fill-[#C98A3E]' : 'text-[#E8DDD0] fill-transparent'
            }`}
          />
        );
      })}
    </div>
  );
}

export function OrderReviewModal({
  open,
  orderReference,
  trackingToken,
  onClose,
  onSubmitted,
}: {
  open: boolean;
  orderReference: string;
  trackingToken?: string | null;
  onClose: () => void;
  onSubmitted: (review: OrderReview) => void;
}) {
  const { accessToken } = useAuth();
  const [rating, setRating] = useState<number>(0);
  const [hoveredRating, setHoveredRating] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setRating(0);
      setHoveredRating(0);
      setComment('');
      setError(null);
    }
  }, [open, orderReference]);

  const activeRating = hoveredRating || rating;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1 || rating > 5) {
      setError('Please tap 1 to 5 stars to rate your order.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ review: OrderReview }>('/api/orders/track/review', {
        method: 'POST',
        token: accessToken,
        body: {
          reference: orderReference,
          trackingToken: trackingToken || undefined,
          rating,
          comment: comment.trim() || undefined,
        },
      });
      toast.success('Thank you for reviewing your VALCO Cafe order!');
      onSubmitted(res.review);
    } catch (err: any) {
      setError(err?.message || 'Could not submit your review. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="How Was Your Order?"
      subtitle={`Order ${orderReference} is completed — share your feedback`}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5 sm:space-y-6">
        {/* 1 to 5 Star Selector */}
        <div className="text-center space-y-2.5">
          <p className="text-xs font-medium text-[#82776D]">
            Tap a star to rate your experience
          </p>
          <div
            className="flex items-center justify-center gap-1 sm:gap-2"
            role="radiogroup"
            aria-label="Order star rating"
            onMouseLeave={() => setHoveredRating(0)}
          >
            {[1, 2, 3, 4, 5].map((value) => {
              const filled = value <= activeRating;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={rating === value}
                  aria-label={`Rate ${value} out of 5 stars — ${RATING_LABELS[value]}`}
                  onMouseEnter={() => setHoveredRating(value)}
                  onFocus={() => setHoveredRating(value)}
                  onBlur={() => setHoveredRating(0)}
                  onClick={() => {
                    setRating(value);
                    setError(null);
                  }}
                  className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center transition-transform duration-150 hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C98A3E] touch-manipulation"
                >
                  <Star
                    className={`w-8 h-8 sm:w-9 sm:h-9 transition-colors duration-150 ${
                      filled
                        ? 'text-[#C98A3E] fill-[#C98A3E]'
                        : 'text-[#C9B9A6] hover:text-[#C98A3E]'
                    }`}
                    strokeWidth={1.75}
                  />
                </button>
              );
            })}
          </div>
          <p className="text-sm font-medium text-[#3D2817] min-h-[20px]">
            {activeRating > 0 ? (
              <>
                <span className="font-mono tabular-nums">{activeRating}/5</span> ·{' '}
                {RATING_LABELS[activeRating]}
              </>
            ) : (
              <span className="text-[#82776D] font-normal">Select 1 to 5 stars</span>
            )}
          </p>
        </div>

        {/* Description / Comment */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <FieldLabel htmlFor="order-review-comment">
              Comment or Description
            </FieldLabel>
            <span className="text-[11px] font-mono tabular-nums text-[#82776D] -mt-1.5 shrink-0">
              {comment.length}/{MAX_COMMENT_LENGTH}
            </span>
          </div>
          <Textarea
            id="order-review-comment"
            rows={4}
            maxLength={MAX_COMMENT_LENGTH}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Tell us about your food, coffee, or delivery experience (optional)..."
          />
        </div>

        {error && (
          <p className="text-xs font-medium text-[#A63A2B] bg-[#A63A2B]/8 border border-[#A63A2B]/20 rounded-lg px-3.5 py-2.5">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2 border-t border-[#E8DDD0]">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={submitting}
            className="w-full sm:w-auto"
          >
            Maybe Later
          </Button>
          <Button
            type="submit"
            disabled={submitting || rating === 0}
            className="w-full sm:w-auto"
          >
            {submitting ? 'Submitting…' : 'Submit Review'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
