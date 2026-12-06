import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MessageSquareQuote, Star } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { PublicOrderReview, PublicReviewsPayload } from '../../types/cafe';
import { Button } from '../../components/ui/primitives';
import { StarRatingDisplay } from '../../components/orders/OrderReviewModal';

export function formatReviewContext(review: PublicOrderReview): string {
  if (review.recordType === 'party_platter') return 'Verified Party Platter';
  if (review.recordType === 'reservation') return 'Verified Group Dining';
  if (review.recordType === 'event_inquiry') return 'Verified Drink Station';
  if (review.fulfillmentType === 'delivery') return 'Verified Delivery Order';
  if (review.fulfillmentType === 'dine_in') return 'Verified Dine-In Order';
  if (review.fulfillmentType === 'pickup') return 'Verified Pickup Order';
  return 'Verified Order';
}

export function formatReviewDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-PH', {
      timeZone: 'Asia/Manila',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function ReviewsPage() {
  const [data, setData] = useState<PublicReviewsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [starFilter, setStarFilter] = useState<number | 'all'>('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<PublicReviewsPayload>('/api/reviews?limit=100');
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Unable to load customer reviews right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredReviews = useMemo(() => {
    const list = data?.reviews || [];
    if (starFilter === 'all') return list;
    return list.filter((rv) => rv.rating === starFilter);
  }, [data, starFilter]);

  const totalReviews = data?.totalReviews || 0;
  const averageRating = data?.averageRating || 0;
  const distribution = data?.distribution || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 sm:gap-6">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[#C98A3E]">Verified Guest Feedback</p>
          <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817] mt-1">
            Customer Reviews
          </h1>
          <p className="text-sm sm:text-base text-[#82776D] mt-3 leading-relaxed">
            Real ratings and comments shared by VALCO Cafe guests after their orders are completed.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 shrink-0">
          <Link to="/menu" className="w-full sm:w-auto">
            <Button className="w-full sm:w-auto">
              <span>Order Now</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </Link>
          <Link to="/track" className="w-full sm:w-auto">
            <Button variant="outline" className="w-full sm:w-auto">
              Track Your Order
            </Button>
          </Link>
        </div>
      </div>

      {/* Rating Summary & Breakdown */}
      {!loading && !error && totalReviews > 0 && (
        <section className="bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-center">
          <div className="md:col-span-4 md:border-r md:border-[#E8DDD0] md:pr-8 text-center md:text-left">
            <p className="text-xs font-medium text-[#82776D]">Overall Rating</p>
            <div className="flex items-baseline justify-center md:justify-start gap-2 mt-2">
              <span className="font-mono text-4xl sm:text-5xl font-bold text-[#3D2817] tabular-nums">
                {averageRating.toFixed(1)}
              </span>
              <span className="font-mono text-base text-[#82776D] tabular-nums">/ 5.0</span>
            </div>
            <div className="mt-2.5 flex justify-center md:justify-start">
              <StarRatingDisplay rating={Math.round(averageRating)} size="md" />
            </div>
            <p className="text-xs text-[#82776D] mt-2">
              Based on{' '}
              <strong className="font-mono tabular-nums text-[#3D2817]">{totalReviews}</strong>{' '}
              verified {totalReviews === 1 ? 'review' : 'reviews'}
            </p>
          </div>

          <div className="md:col-span-8 space-y-2.5 min-w-0">
            {([5, 4, 3, 2, 1] as const).map((star) => {
              const count = distribution[star] || 0;
              const pct = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
              return (
                <button
                  key={star}
                  type="button"
                  onClick={() => setStarFilter((prev) => (prev === star ? 'all' : star))}
                  className="w-full flex items-center gap-2 sm:gap-3 group text-left py-1 rounded focus-visible:outline-2 focus-visible:outline-[#C98A3E]"
                >
                  <span className="w-10 sm:w-12 text-xs font-medium text-[#3D2817] inline-flex items-center gap-1 shrink-0 font-mono tabular-nums">
                    {star}
                    <Star className="w-3.5 h-3.5 text-[#C98A3E] fill-[#C98A3E]" />
                  </span>
                  <div className="flex-1 min-w-0 h-2.5 rounded-full bg-[#EFE7DC] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#C98A3E] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-14 sm:w-16 text-right text-xs font-mono tabular-nums text-[#82776D] group-hover:text-[#3D2817] shrink-0">
                    {count} ({pct}%)
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Zero-Scroll Interactive Star Filter Grid */}
      {!loading && !error && totalReviews > 0 && (
        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1.5 bg-[#EFE7DC] p-1.5 rounded-xl w-full sm:w-auto">
          <button
            type="button"
            aria-pressed={starFilter === 'all'}
            onClick={() => setStarFilter('all')}
            className={`min-h-[38px] px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors touch-manipulation ${
              starFilter === 'all'
                ? 'bg-white text-[#3D2817] shadow-sm'
                : 'text-[#30251D]/75 hover:text-[#3D2817]'
            }`}
          >
            All <span className="font-mono tabular-nums opacity-70">({totalReviews})</span>
          </button>
          {([5, 4, 3, 2, 1] as const).map((star) => (
            <button
              key={star}
              type="button"
              aria-pressed={starFilter === star}
              onClick={() => setStarFilter(star)}
              className={`min-h-[38px] px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors touch-manipulation ${
                starFilter === star
                  ? 'bg-white text-[#3D2817] shadow-sm'
                  : 'text-[#30251D]/75 hover:text-[#3D2817]'
              }`}
            >
              {star}★{' '}
              <span className="font-mono tabular-nums opacity-70">
                ({distribution[star] || 0})
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Content Grid / States */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-white border border-[#E8DDD0] rounded-xl p-6 space-y-4 animate-pulse"
            >
              <div className="h-4 bg-[#EFE7DC] rounded w-28" />
              <div className="h-4 bg-[#EFE7DC] rounded w-full" />
              <div className="h-4 bg-[#EFE7DC] rounded w-3/4" />
              <div className="h-3 bg-[#EFE7DC] rounded w-40 pt-2" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="bg-white border border-[#E8DDD0] rounded-xl p-8 text-center space-y-4">
          <p className="text-sm text-[#A63A2B]">{error}</p>
          <Button variant="outline" onClick={() => void load()}>
            Try Again
          </Button>
        </div>
      ) : totalReviews === 0 ? (
        <div className="bg-white border border-[#E8DDD0] rounded-2xl p-10 sm:p-14 text-center max-w-2xl mx-auto">
          <MessageSquareQuote className="w-9 h-9 text-[#C98A3E] mx-auto mb-3" strokeWidth={1.6} />
          <h2 className="font-serif text-2xl font-semibold text-[#3D2817]">
            No customer reviews yet
          </h2>
          <p className="text-sm text-[#82776D] mt-2 leading-relaxed">
            Once an order is marked completed, guests can leave a 1 to 5 star rating and comment,
            and it will appear right here for new visitors.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/menu">
              <Button>Explore Our Menu</Button>
            </Link>
            <Link to="/track">
              <Button variant="outline">Review a Completed Order</Button>
            </Link>
          </div>
        </div>
      ) : filteredReviews.length === 0 ? (
        <div className="bg-white border border-[#E8DDD0] rounded-xl p-10 text-center text-sm text-[#82776D]">
          No {starFilter}-star reviews yet.{' '}
          <button
            type="button"
            onClick={() => setStarFilter('all')}
            className="text-[#3D2817] font-medium underline underline-offset-4"
          >
            View all reviews
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredReviews.map((rv) => (
            <article
              key={rv.id}
              className="bg-white border border-[#E8DDD0] rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <StarRatingDisplay rating={rv.rating} size="sm" />
                  <span className="font-mono text-xs font-semibold text-[#3D2817] tabular-nums">
                    {rv.rating}.0 / 5
                  </span>
                </div>
                {rv.comment ? (
                  <p className="text-sm text-[#30251D] leading-relaxed">“{rv.comment}”</p>
                ) : (
                  <p className="text-sm text-[#82776D] italic">
                    Rated {rv.rating} out of 5 stars.
                  </p>
                )}
              </div>

              <div className="pt-4 border-t border-[#E8DDD0] text-xs text-[#82776D] space-y-0.5">
                <p className="font-semibold text-[#3D2817] text-sm">{rv.reviewerName}</p>
                <p>
                  {formatReviewContext(rv)} · {formatReviewDate(rv.createdAt)}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
