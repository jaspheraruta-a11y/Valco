import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiRequest } from '../../lib/api';
import { getRecentOrders } from '../../lib/recentOrders';
import {
  isReviewPromptDismissed,
  markReviewPromptDismissed,
  OrderReviewModal,
} from './OrderReviewModal';

interface PendingReviewTarget {
  referenceCode: string;
  trackingToken: string;
}

/**
 * Watches the customer's most recent order on this device while they browse
 * other storefront pages (Menu, Home, etc.) so the review modal pops up
 * automatically as soon as their order is marked Completed.
 * Skips when already on /track (OrderTrackPage handles its own modal there).
 */
export function OrderCompletionReviewWatcher() {
  const location = useLocation();
  const isTrackRoute = location.pathname.startsWith('/track');
  const [target, setTarget] = useState<PendingReviewTarget | null>(null);

  const checkCandidateOrder = useCallback(async (ref: string, token: string) => {
    if (isReviewPromptDismissed(ref)) return;
    try {
      const res = await apiRequest<{
        order: { orderReference: string; status: string; review?: unknown } | null;
        requiresVerification?: boolean;
      }>('/api/orders/track/lookup', {
        method: 'POST',
        body: { reference: ref, trackingToken: token },
      });
      if (res.order && res.order.status === 'completed' && !res.order.review) {
        setTarget({ referenceCode: res.order.orderReference, trackingToken: token });
      }
    } catch {
      // Silent background check
    }
  }, []);

  useEffect(() => {
    if (isTrackRoute) {
      setTarget(null);
      return;
    }

    const latestWithToken = getRecentOrders().find((item) => Boolean(item.trackingToken));
    if (!latestWithToken?.trackingToken) return;

    const ref = latestWithToken.referenceCode;
    const token = latestWithToken.trackingToken;

    if (isReviewPromptDismissed(ref)) return;

    void checkCandidateOrder(ref, token);

    let es: EventSource | null = null;
    try {
      es = new EventSource(
        `/api/orders/track/${encodeURIComponent(ref)}/stream?token=${encodeURIComponent(token)}`,
      );
      const handleIncoming = (event: MessageEvent) => {
        try {
          const parsed = JSON.parse(event.data || '{}');
          if (parsed?.status === 'completed' || parsed?.type === 'updated') {
            void checkCandidateOrder(ref, token);
          }
        } catch {
          void checkCandidateOrder(ref, token);
        }
      };
      es.addEventListener('updated', handleIncoming);
      es.onmessage = handleIncoming;
    } catch {
      // Fallback interval below covers environments without EventSource
    }

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkCandidateOrder(ref, token);
      }
    }, 25_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkCandidateOrder(ref, token);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      es?.close();
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isTrackRoute, location.pathname, checkCandidateOrder]);

  if (!target || isTrackRoute) return null;

  return (
    <OrderReviewModal
      open={Boolean(target)}
      orderReference={target.referenceCode}
      trackingToken={target.trackingToken}
      onClose={() => {
        markReviewPromptDismissed(target.referenceCode);
        setTarget(null);
      }}
      onSubmitted={() => {
        markReviewPromptDismissed(target.referenceCode);
        setTarget(null);
      }}
    />
  );
}
