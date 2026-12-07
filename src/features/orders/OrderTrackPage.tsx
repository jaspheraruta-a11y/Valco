import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Search,
  Upload,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  CalendarDays,
  Users,
  MapPin,
  Lock,
  Phone,
  ShieldCheck,
  Trash2,
  Star,
} from 'lucide-react';
import { toast } from 'sonner';
import { ApiError, apiRequest } from '../../lib/api';
import {
  clearRecentOrders,
  getOrderTrackingToken,
  getRecentOrders,
  saveRecentOrder,
  type RecentOrderEntry,
  type TrackableRecordType,
} from '../../lib/recentOrders';
import { useAuth } from '../../providers/AuthProvider';
import type { OrderReview } from '../../types/cafe';
import { Button, FieldLabel, Input } from '../../components/ui/primitives';
import { DeliveryLocationPicker } from '../../components/map/DeliveryLocationPicker';
import {
  isReviewPromptDismissed,
  markReviewPromptDismissed,
  OrderReviewModal,
  StarRatingDisplay,
} from '../../components/orders/OrderReviewModal';
import { CustomerRiderTracker } from './CustomerRiderTracker';
import {
  formatOrderStatus,
  formatPaymentMethod,
  formatPaymentStatus,
  formatPhp,
} from '../../lib/utils';

const ORDER_STEPS = [
  { key: 'new', label: 'Received' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready / Out for Delivery' },
  { key: 'completed', label: 'Completed' },
];

const PLATTER_STEPS = [
  { key: 'pending', label: 'Pending Review' },
  { key: 'approved', label: 'Approved' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'completed', label: 'Completed' },
];

const RESERVATION_STEPS = [
  { key: 'pending', label: 'Requested' },
  { key: 'approved', label: 'Confirmed' },
  { key: 'completed', label: 'Completed' },
];

const INQUIRY_STEPS = [
  { key: 'new', label: 'Submitted' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'quotation_sent', label: 'Quote Sent' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'completed', label: 'Completed' },
];

const TERMINAL_STATUSES = new Set(['completed', 'cancelled', 'rejected']);

function getStepConfig(recordType: string, status: string) {
  if (recordType === 'party_platter') {
    const idx =
      status === 'pending'
        ? 0
        : status === 'approved'
          ? 1
          : status === 'preparing'
            ? 2
            : status === 'ready'
              ? 3
              : status === 'completed'
                ? 4
                : -1;
    return { steps: PLATTER_STEPS, stepIdx: idx };
  }
  if (recordType === 'reservation') {
    const idx = status === 'pending' ? 0 : status === 'approved' ? 1 : status === 'completed' ? 2 : -1;
    return { steps: RESERVATION_STEPS, stepIdx: idx };
  }
  if (recordType === 'event_inquiry') {
    const idx =
      status === 'new'
        ? 0
        : status === 'contacted'
          ? 1
          : status === 'quotation_sent'
            ? 2
            : status === 'confirmed'
              ? 3
              : status === 'completed'
                ? 4
                : -1;
    return { steps: INQUIRY_STEPS, stepIdx: idx };
  }
  const idx =
    status === 'new'
      ? 0
      : status === 'confirmed'
        ? 1
        : status === 'preparing'
          ? 2
          : status === 'ready_for_pickup' || status === 'out_for_delivery'
            ? 3
            : status === 'completed'
              ? 4
              : -1;
  return { steps: ORDER_STEPS, stepIdx: idx };
}

function formatRecordTypeBadge(recordType?: string) {
  switch (recordType) {
    case 'party_platter':
      return 'Party Platter Request';
    case 'reservation':
      return 'Group Table Reservation';
    case 'event_inquiry':
      return 'Drink Station Catering';
    default:
      return 'Cafe Order';
  }
}

export function OrderTrackPage() {
  const { reference: urlRef } = useParams();
  const navigate = useNavigate();
  const { accessToken, loading: authLoading } = useAuth();
  const [inputRef, setInputRef] = useState(urlRef || '');
  const [order, setOrder] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentOrders, setRecentOrders] = useState<RecentOrderEntry[]>([]);
  const [copied, setCopied] = useState(false);
  const [activeTrackingToken, setActiveTrackingToken] = useState<string | null>(null);

  // Private order ownership verification state (when opening an order on another device)
  const [verificationRef, setVerificationRef] = useState<string | null>(null);
  const [verifyPhone, setVerifyPhone] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);

  const lastKnownRef = useRef<{
    reference: string;
    status: string;
    paymentStatus?: string;
  } | null>(null);

  // Proof upload state
  const [phoneConfirm, setPhoneConfirm] = useState('');
  const [refNumber, setRefNumber] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setRecentOrders(getRecentOrders());
  }, [urlRef]);

  const fetchOrder = useCallback(
    async (code: string, options?: { silent?: boolean; overrideToken?: string | null }) => {
      const cleaned = code.trim().replace(/^#/, '').toUpperCase();
      if (!cleaned) return;
      const orderToken =
        options?.overrideToken !== undefined
          ? options.overrideToken
          : getOrderTrackingToken(cleaned);

      if (!options?.silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await apiRequest<{
          order: any | null;
          requiresVerification?: boolean;
          code?: string;
        }>('/api/orders/track/lookup', {
          method: 'POST',
          token: accessToken,
          body: {
            reference: cleaned,
            trackingToken: orderToken || undefined,
          },
        });

        if (res.requiresVerification || !res.order) {
          if (!options?.silent) {
            setOrder(null);
            lastKnownRef.current = null;
            setActiveTrackingToken(null);
            setVerificationRef(cleaned);
            setVerifyError(null);
            setError(null);
          }
          return;
        }

        const next = res.order;
        const prev = lastKnownRef.current;
        const justCompleted =
          Boolean(prev && prev.reference === next.orderReference && prev.status !== 'completed') &&
          next.status === 'completed';

        if (prev && prev.reference === next.orderReference) {
          if (next.status !== prev.status) {
            toast.success(`Order status updated: ${formatOrderStatus(next.status)}`);
          } else if (next.paymentStatus && next.paymentStatus !== prev.paymentStatus) {
            toast.success(`Payment status updated: ${formatPaymentStatus(next.paymentStatus)}`);
          }
        }
        lastKnownRef.current = {
          reference: next.orderReference,
          status: next.status,
          paymentStatus: next.paymentStatus,
        };
        setActiveTrackingToken(orderToken || null);
        setVerificationRef(null);
        setVerifyError(null);
        setOrder(next);

        if (next.status === 'completed' && !next.review) {
          if (justCompleted || !isReviewPromptDismissed(next.orderReference)) {
            setReviewModalOpen(true);
          }
        }
      } catch (err: any) {
        if (!options?.silent) {
          setOrder(null);
          lastKnownRef.current = null;
          setActiveTrackingToken(null);
          if (
            err instanceof ApiError &&
            (err.status === 403 || err.code === 'ORDER_VERIFICATION_REQUIRED')
          ) {
            setVerificationRef(cleaned);
            setVerifyError(null);
            setError(null);
          } else {
            setVerificationRef(null);
            setError(err.message || 'Order or booking reference not found.');
          }
        }
      } finally {
        if (!options?.silent) {
          setLoading(false);
        }
      }
    },
    [accessToken],
  );

  useEffect(() => {
    if (!urlRef) return;
    const cleaned = decodeURIComponent(urlRef).trim().replace(/^#/, '').toUpperCase();
    setInputRef(cleaned);
    // If no device token is saved yet, wait briefly for AuthProvider so signed-in staff/owners unlock immediately
    if (authLoading && !getOrderTrackingToken(cleaned)) return;
    void fetchOrder(cleaned);
  }, [urlRef, authLoading, fetchOrder]);

  // Real-time auto-updates via scoped SSE stream + silent background sync fallback
  const activeRef = order?.orderReference as string | undefined;
  const isTerminal = order?.status ? TERMINAL_STATUSES.has(order.status) : false;

  useEffect(() => {
    if (!activeRef || isTerminal) return;

    const streamParams = new URLSearchParams();
    if (activeTrackingToken) {
      streamParams.set('token', activeTrackingToken);
    } else if (accessToken) {
      streamParams.set('authToken', accessToken);
    }
    const qs = streamParams.toString();

    let es: EventSource | null = null;
    try {
      es = new EventSource(
        `/api/orders/track/${encodeURIComponent(activeRef)}/stream${qs ? `?${qs}` : ''}`,
      );
      const handleStreamEvent = (event: MessageEvent) => {
        try {
          const payload = JSON.parse(event.data || '{}');
          if (payload?.type === 'connected') return;
        } catch {
          // Proceed with silent refresh
        }
        void fetchOrder(activeRef, { silent: true, overrideToken: activeTrackingToken });
      };
      es.addEventListener('updated', handleStreamEvent);
      es.onmessage = handleStreamEvent;
    } catch {
      // Fallback interval below keeps tracking synchronized if EventSource is unavailable
    }

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchOrder(activeRef, { silent: true, overrideToken: activeTrackingToken });
      }
    }, 12_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchOrder(activeRef, { silent: true, overrideToken: activeTrackingToken });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      es?.close();
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [activeRef, isTerminal, activeTrackingToken, accessToken, fetchOrder]);

  const handleVerifyOwnership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verificationRef || !verifyPhone.trim()) {
      setVerifyError('Please enter the mobile number you used when placing this order.');
      return;
    }
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await apiRequest<{
        trackingToken: string;
        referenceCode: string;
        recordType: TrackableRecordType;
      }>('/api/orders/track/verify', {
        method: 'POST',
        body: {
          reference: verificationRef,
          phone: verifyPhone.trim(),
        },
      });
      saveRecentOrder({
        referenceCode: res.referenceCode,
        recordType: res.recordType,
        label: formatRecordTypeBadge(res.recordType),
        trackingToken: res.trackingToken,
      });
      setRecentOrders(getRecentOrders());
      setVerifyPhone('');
      toast.success('Order verified and unlocked on this device.');
      await fetchOrder(res.referenceCode, { overrideToken: res.trackingToken });
    } catch (err: any) {
      setVerifyError(
        err?.message || 'Reference code and mobile number do not match any order.',
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleClearDeviceOrders = () => {
    clearRecentOrders();
    setRecentOrders([]);
    setActiveTrackingToken(null);
    setOrder(null);
    lastKnownRef.current = null;
    toast.success('Cleared saved order history from this device.');
  };

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputRef.trim().replace(/^#/, '').toUpperCase();
    if (!cleaned) return;
    setInputRef(cleaned);
    const currentUrlRef = urlRef ? decodeURIComponent(urlRef).trim().toUpperCase() : '';
    if (cleaned === currentUrlRef) {
      void fetchOrder(cleaned);
    } else {
      navigate(`/track/${encodeURIComponent(cleaned)}`);
    }
  };

  const handleCopyRef = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success('Reference code copied');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.info(code);
    }
  };

  const handleUploadProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || !proofFile || !phoneConfirm.trim()) {
      toast.error('Please enter your phone number and select your payment receipt image.');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('proof', proofFile);
      fd.append('phone', phoneConfirm.trim());
      if (refNumber.trim()) fd.append('referenceNumber', refNumber.trim());
      await apiRequest(`/api/orders/${order.orderReference}/payment-proof`, {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      toast.success('Payment proof uploaded! Our staff will verify it shortly.');
      setProofFile(null);
      await fetchOrder(order.orderReference, { silent: true });
    } catch (err: any) {
      toast.error(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const recordType = order?.recordType || 'order';
  const { steps, stepIdx } = order ? getStepConfig(recordType, order.status) : { steps: ORDER_STEPS, stepIdx: -1 };
  const isTerminalNegative = order?.status === 'cancelled' || order?.status === 'rejected';
  const totalItemCount = Array.isArray(order?.items)
    ? order.items.reduce((sum: number, it: any) => sum + Number(it.quantity || 0), 0)
    : 0;
  const computedSubtotal =
    typeof order?.subtotal === 'number'
      ? order.subtotal
      : Array.isArray(order?.items)
        ? order.items.reduce((sum: number, it: any) => sum + Number(it.lineTotal || 0), 0)
        : 0;
  const deliveryFeeAmount = Number(order?.deliveryFee || 0);
  const totalAmount = Number(order?.totalAmount ?? computedSubtotal + deliveryFeeAmount);
  const downpaymentAmount =
    typeof order?.downpaymentRequired === 'number' ? order.downpaymentRequired : 0;
  const remainingBalance = Math.max(0, totalAmount - downpaymentAmount);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div className="text-center mb-6 sm:mb-8">
        <p className="text-xs font-medium text-[#C98A3E]">Live Status Tracking</p>
        <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817] mt-1">
          Track Your VALCO Order
        </h1>
        <p className="text-sm text-[#82776D] mt-2">
          Enter your reference code (<span className="font-mono">VAL-...</span>,{' '}
          <span className="font-mono">PLT-...</span>, <span className="font-mono">RES-...</span>, or{' '}
          <span className="font-mono">CAT-...</span>) to view live progress.
        </p>
      </div>

      <form
        onSubmit={handleLookup}
        className="flex flex-col sm:flex-row gap-3 bg-white border border-[#E8DDD0] rounded-2xl p-4"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#82776D] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={inputRef}
            onChange={(e) => setInputRef(e.target.value)}
            placeholder="Enter Reference Code (e.g. VAL-20261205-XXXXXX)"
            className="pl-10 font-mono uppercase"
          />
        </div>
        <Button type="submit" disabled={loading}>
          {loading ? 'Searching…' : 'Track Order'}
        </Button>
      </form>

      {/* One-tap Recent Orders saved privately on this device */}
      {recentOrders.length > 0 && (
        <div className="mt-4 bg-white border border-[#E8DDD0] rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#82776D]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#5B7A43]" />
              <span>Your Orders on This Device</span>
            </div>
            <button
              type="button"
              onClick={handleClearDeviceOrders}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#82776D] hover:text-[#A63A2B] transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear Device History</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {recentOrders.map((rec) => {
              const active = order?.orderReference === rec.referenceCode;
              return (
                <button
                  key={rec.referenceCode}
                  type="button"
                  onClick={() => {
                    setInputRef(rec.referenceCode);
                    if (rec.referenceCode === urlRef?.toUpperCase()) {
                      void fetchOrder(rec.referenceCode);
                    } else {
                      navigate(`/track/${encodeURIComponent(rec.referenceCode)}`);
                    }
                  }}
                  className={`inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 max-w-full min-h-[40px] px-3 py-2 rounded-xl border text-xs text-left transition-colors touch-manipulation ${
                    active
                      ? 'border-[#3D2817] bg-[#3D2817] text-[#FAF6F0]'
                      : 'border-[#E8DDD0] bg-[#FAF6F0] text-[#3D2817] hover:border-[#C98A3E]'
                  }`}
                >
                  <span className="font-mono font-semibold break-all">{rec.referenceCode}</span>
                  <span className={active ? 'text-[#E8DDD0]' : 'text-[#82776D]'}>
                    · {rec.label}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[#82776D]">
            Saved privately to this browser. On a shared phone or computer, clear history when done.
          </p>
        </div>
      )}

      {/* Private Order Ownership Verification Prompt */}
      {verificationRef && !order && (
        <form
          onSubmit={handleVerifyOwnership}
          className="mt-6 bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-8 space-y-5"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-[#C98A3E]" />
            </div>
            <div>
              <p className="text-xs font-medium text-[#C98A3E]">Private Order Protection</p>
              <h2 className="font-serif text-xl font-semibold text-[#3D2817] mt-0.5">
                Verify It&apos;s Your Order
              </h2>
              <p className="text-sm text-[#82776D] mt-1 leading-relaxed">
                To keep every customer&apos;s details private, only the person who placed{' '}
                <span className="font-mono font-semibold text-[#3D2817]">{verificationRef}</span>{' '}
                can view it. Enter the mobile number used at checkout to unlock it on this device.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <div className="flex-1">
              <FieldLabel required htmlFor="verify-order-phone">
                Mobile Number Used at Checkout
              </FieldLabel>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#82776D] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <Input
                  id="verify-order-phone"
                  type="tel"
                  value={verifyPhone}
                  onChange={(e) => setVerifyPhone(e.target.value)}
                  placeholder="e.g. 0917 123 4567"
                  className="pl-10"
                  required
                  autoFocus
                />
              </div>
            </div>
            <Button type="submit" disabled={verifying}>
              {verifying ? 'Verifying…' : 'Verify & View Order'}
            </Button>
          </div>

          {verifyError && (
            <p className="text-xs font-medium text-[#A63A2B] bg-[#A63A2B]/8 border border-[#A63A2B]/20 rounded-lg px-3.5 py-2.5">
              {verifyError}
            </p>
          )}
        </form>
      )}

      {error && (
        <div className="mt-6 bg-white border border-[#E8DDD0] rounded-xl p-6 text-center text-sm text-[#A63A2B]">
          {error}
        </div>
      )}

      {order && (
        <div className="mt-8 bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#E8DDD0]">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#C98A3E]">
                {formatRecordTypeBadge(recordType)}
              </p>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <h2 className="font-mono text-lg sm:text-2xl font-bold text-[#3D2817] break-all">
                  {order.orderReference}
                </h2>
                <button
                  type="button"
                  onClick={() => void handleCopyRef(order.orderReference)}
                  aria-label="Copy reference code"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E8DDD0] text-[#82776D] hover:text-[#3D2817] hover:bg-[#FAF6F0] shrink-0 touch-manipulation"
                >
                  {copied ? <Check className="w-4 h-4 text-[#5B7A43]" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-sm text-[#82776D] mt-1">
                Hi {order.customerFirstName}
                {order.fulfillmentType ? (
                  <>
                    {' '}
                    · <span className="capitalize">{order.fulfillmentType.replace('_', ' ')}</span> (
                    {order.orderTiming === 'asap'
                      ? 'ASAP'
                      : `${order.scheduledDate || ''} ${order.scheduledTime || ''}`.trim()}
                    )
                  </>
                ) : null}
              </p>
            </div>
            <div className="text-left sm:text-right space-y-1 shrink-0">
              <p className="text-xs text-[#82776D]">Current Status</p>
              <p
                className={`text-base font-semibold ${
                  isTerminalNegative ? 'text-[#A63A2B]' : 'text-[#5B7A43]'
                }`}
              >
                {formatOrderStatus(order.status)}
              </p>
              {recordType === 'order' && (
                <p className="text-xs text-[#82776D] flex items-center sm:justify-end gap-1">
                  <Clock className="w-3.5 h-3.5 shrink-0" /> Est. {order.estimatedPrepMinutes || 20} mins
                </p>
              )}
              {recordType === 'order' && order.riderFirstName && (
                <p className="text-xs font-medium text-[#3D2817]">
                  Rider: {order.riderFirstName}
                </p>
              )}
              {!isTerminal && (
                <p className="text-[11px] text-[#82776D] pt-0.5">
                  Updates automatically — no refresh needed
                </p>
              )}
            </div>
          </div>

          {/* Status Stepper */}
          {isTerminalNegative ? (
            <div className="p-4 rounded-xl bg-[#A63A2B]/10 text-[#A63A2B] text-sm font-medium">
              This request has been {order.status}. Please contact VALCO Cafe if you have any
              questions.
            </div>
          ) : (
            <div
              className={`grid gap-2.5 sm:gap-3 ${
                steps.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-5'
              }`}
            >
              {steps.map((st, idx) => {
                const done = idx <= stepIdx;
                return (
                  <div
                    key={st.key}
                    className={`p-3 rounded-xl border text-center ${
                      steps.length === 5 && idx === 4 ? 'col-span-2 sm:col-span-1' : ''
                    } ${
                      done
                        ? 'border-[#5B7A43] bg-[#5B7A43]/10 text-[#3D2817]'
                        : 'border-[#E8DDD0] bg-[#FAF6F0] text-[#82776D]'
                    }`}
                  >
                    <CheckCircle2
                      className={`w-4 h-4 mx-auto mb-1 ${
                        done ? 'text-[#5B7A43]' : 'text-[#82776D]/40'
                      }`}
                    />
                    <span className="text-xs font-medium block leading-tight">{st.label}</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Live rider location for an active delivery */}
          <CustomerRiderTracker
            order={order}
            trackingToken={activeTrackingToken}
            accessToken={accessToken}
          />

          {/* Reservation Details */}
          {recordType === 'reservation' && (
            <div className="pt-4 border-t border-[#E8DDD0] grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="flex items-start gap-2.5">
                <CalendarDays className="w-4 h-4 text-[#C98A3E] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-[#82776D]">Requested Schedule</p>
                  <p className="font-medium text-[#3D2817]">
                    {order.scheduledDate} at {order.scheduledTime}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Users className="w-4 h-4 text-[#C98A3E] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-[#82776D]">Party Size</p>
                  <p className="font-medium text-[#3D2817]">
                    {order.guestCount} guests {order.needsLongTable ? '· Long Table Requested' : ''}
                  </p>
                </div>
              </div>
              {order.preferredGroupMealName && (
                <div className="sm:col-span-2 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] text-xs text-[#30251D]">
                  Preferred Group Meal: <strong className="text-[#3D2817]">{order.preferredGroupMealName}</strong>
                </div>
              )}
            </div>
          )}

          {/* Drink Station Inquiry Details */}
          {recordType === 'event_inquiry' && (
            <div className="pt-4 border-t border-[#E8DDD0] grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="flex items-start gap-2.5">
                <CalendarDays className="w-4 h-4 text-[#C98A3E] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-[#82776D]">Event Type & Date</p>
                  <p className="font-medium text-[#3D2817]">
                    {order.eventType} · {order.eventDate}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#C98A3E] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-[#82776D]">Venue & Estimated Guests</p>
                  <p className="font-medium text-[#3D2817]">
                    {order.eventVenue} ({order.estimatedGuests} guests)
                  </p>
                </div>
              </div>
              <div className="sm:col-span-2 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] text-xs text-[#30251D]">
                Selected Package: <strong className="text-[#3D2817]">{order.preferredPackage}</strong>
              </div>
              {typeof order.venueLatitude === 'number' &&
                typeof order.venueLongitude === 'number' && (
                  <div className="sm:col-span-2 space-y-2 pt-2">
                    <p className="text-xs font-medium text-[#82776D]">
                      Pinned Event Venue Location
                    </p>
                    <DeliveryLocationPicker
                      value={{ lat: order.venueLatitude, lng: order.venueLongitude }}
                      readOnly
                      showRouteFromStore
                      heightClass="h-44"
                      routeLabel="VALCO Cafe → Event Venue"
                    />
                  </div>
                )}
            </div>
          )}

          {/* Pinned Delivery Map Confirmation (for Delivery Orders with coordinates) */}
          {recordType === 'order' &&
            order.fulfillmentType === 'delivery' &&
            !(order.status === 'out_for_delivery' && order.riderFirstName) &&
            typeof order.deliveryLatitude === 'number' &&
            typeof order.deliveryLongitude === 'number' && (
              <div className="pt-4 border-t border-[#E8DDD0] space-y-2">
                <p className="text-xs font-medium text-[#82776D]">
                  Pinned Delivery Location ({order.deliveryBarangay || 'Valencia City'})
                </p>
                <DeliveryLocationPicker
                  value={{ lat: order.deliveryLatitude, lng: order.deliveryLongitude }}
                  readOnly
                  heightClass="h-44"
                />
              </div>
            )}

          {/* Items & Full Cost Breakdown (Cafe Orders & Party Platters) */}
          {Array.isArray(order.items) && order.items.length > 0 && (
            <div className="pt-4 border-t border-[#E8DDD0] space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#82776D]">
                Order Summary
              </h3>
              <div className="space-y-2.5">
                {order.items.map((it: any) => (
                  <div key={it.id} className="flex justify-between gap-4 text-sm">
                    <div>
                      <p className="font-medium text-[#3D2817]">
                        {it.quantity} × {it.productName}
                        {it.quantity > 1 && typeof it.unitPrice === 'number' && (
                          <span className="text-xs font-normal text-[#82776D] ml-1.5 font-mono">
                            ({formatPhp(it.unitPrice)} each)
                          </span>
                        )}
                      </p>
                      {it.modifiers?.length > 0 && (
                        <p className="text-xs text-[#82776D] mt-0.5">
                          {it.modifiers
                            .map((m: any) =>
                              Number(m.priceDelta) > 0
                                ? `${m.optionName} (+${formatPhp(m.priceDelta)})`
                                : m.optionName,
                            )
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                    <span className="font-mono tabular-nums text-[#3D2817] shrink-0">
                      {formatPhp(it.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-[#E8DDD0] space-y-2 text-sm">
                <div className="flex justify-between text-[#82776D]">
                  <span>
                    Items Subtotal ({totalItemCount} {totalItemCount === 1 ? 'item' : 'items'})
                  </span>
                  <span className="font-mono tabular-nums text-[#30251D]">
                    {formatPhp(computedSubtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-[#82776D]">
                  <span>
                    {order.fulfillmentType === 'delivery'
                      ? `Delivery Fee (${order.deliveryBarangay || 'Valencia City'})`
                      : order.fulfillmentType === 'dine_in'
                        ? 'Dine-In Service'
                        : 'Store Pickup'}
                  </span>
                  <span className="font-mono tabular-nums text-[#30251D]">
                    {order.fulfillmentType === 'delivery'
                      ? formatPhp(deliveryFeeAmount)
                      : 'Free (₱0)'}
                  </span>
                </div>
                <div className="flex justify-between text-[#82776D]">
                  <span>Service Fee</span>
                  <span className="font-mono tabular-nums text-[#30251D]">₱0</span>
                </div>
                <div className="pt-2.5 border-t border-[#E8DDD0] flex justify-between text-base font-semibold text-[#3D2817]">
                  <span>Total Amount</span>
                  <span className="font-mono tabular-nums">{formatPhp(totalAmount)}</span>
                </div>
              </div>

              {recordType === 'order' && (
                <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#82776D]">
                    Payment Method:{' '}
                    <strong className="text-[#3D2817]">
                      {formatPaymentMethod(order.paymentMethod)}
                    </strong>
                  </span>
                  <span className="text-[#82776D]">
                    Payment Status:{' '}
                    <strong className="text-[#3D2817]">
                      {formatPaymentStatus(order.paymentStatus)}
                    </strong>
                  </span>
                </div>
              )}

              {recordType === 'party_platter' && typeof order.downpaymentRequired === 'number' && (
                <div className="p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] space-y-1.5 text-xs">
                  <div className="flex justify-between text-[#3D2817]">
                    <span>Required Downpayment (upon staff approval)</span>
                    <strong className="font-mono tabular-nums">
                      {formatPhp(downpaymentAmount)}
                    </strong>
                  </div>
                  <div className="flex justify-between text-[#82776D]">
                    <span>Remaining Balance (on fulfillment)</span>
                    <span className="font-mono tabular-nums">{formatPhp(remainingBalance)}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Customer Review Section (Completed Orders) */}
          {order.status === 'completed' && (
            <div className="pt-5 border-t border-[#E8DDD0]">
              {order.review ? (
                <div className="p-5 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <StarRatingDisplay rating={order.review.rating} size="sm" />
                      <span className="text-xs font-medium text-[#3D2817]">
                        Your Review ·{' '}
                        <span className="font-mono tabular-nums">{order.review.rating}/5</span>
                      </span>
                    </div>
                    <span className="text-[11px] text-[#82776D]">
                      {new Date(order.review.createdAt).toLocaleDateString('en-PH', {
                        timeZone: 'Asia/Manila',
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                  {order.review.comment ? (
                    <p className="text-sm text-[#30251D] leading-relaxed">
                      “{order.review.comment}”
                    </p>
                  ) : (
                    <p className="text-xs text-[#82776D]">
                      Thank you for rating your VALCO Cafe experience!
                    </p>
                  )}
                </div>
              ) : (
                <div className="p-5 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-[#C98A3E]">Order Completed</p>
                    <h3 className="font-serif text-lg font-semibold text-[#3D2817] mt-0.5">
                      How was your VALCO Cafe order?
                    </h3>
                    <p className="text-xs text-[#82776D] mt-0.5">
                      Rate your experience from 1 to 5 stars and leave a quick comment.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setReviewModalOpen(true)}
                  >
                    <Star className="w-4 h-4" />
                    <span>Leave a Review</span>
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Re-upload or submit QR proof (Cafe Orders only) */}
          {recordType === 'order' &&
            order.paymentMethod === 'qr_gcash_maya' &&
            order.paymentStatus !== 'paid' && (
              <form
                onSubmit={handleUploadProof}
                className="p-5 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] space-y-4"
              >
                <div>
                  <h3 className="font-serif text-lg font-semibold text-[#3D2817]">
                    {order.hasPaymentProof
                      ? 'Upload Updated Payment Proof'
                      : 'Upload Payment Proof'}
                  </h3>
                  <p className="text-xs text-[#82776D] mt-0.5">
                    Attach your GCash / Maya / QRPh receipt screenshot for staff verification.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <FieldLabel required htmlFor="trk-phone">
                      Confirm Your Mobile Number
                    </FieldLabel>
                    <Input
                      id="trk-phone"
                      value={phoneConfirm}
                      onChange={(e) => setPhoneConfirm(e.target.value)}
                      placeholder="Same number used at checkout"
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="trk-ref">Reference Number</FieldLabel>
                    <Input
                      id="trk-ref"
                      value={refNumber}
                      onChange={(e) => setRefNumber(e.target.value)}
                      placeholder="Optional receipt ref #"
                    />
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                  <label className="flex-1 min-w-0 max-w-full overflow-hidden flex items-center justify-center gap-2 h-11 px-4 rounded-lg border border-dashed border-[#C98A3E] bg-white text-xs font-medium text-[#3D2817] cursor-pointer">
                    <Upload className="w-4 h-4 text-[#C98A3E] shrink-0" />
                    <span className="truncate min-w-0">
                      {proofFile ? proofFile.name : 'Select receipt screenshot (JPG/PNG)'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  <Button type="submit" disabled={uploading || !proofFile} className="w-full sm:w-auto">
                    {uploading ? 'Uploading…' : 'Submit Proof'}
                  </Button>
                </div>
              </form>
            )}
        </div>
      )}

      {/* Auto-popup Review Modal when Order is Marked Completed */}
      {order && order.status === 'completed' && !order.review && (
        <OrderReviewModal
          open={reviewModalOpen}
          orderReference={order.orderReference}
          trackingToken={activeTrackingToken}
          onClose={() => {
            markReviewPromptDismissed(order.orderReference);
            setReviewModalOpen(false);
          }}
          onSubmitted={(savedReview: OrderReview) => {
            markReviewPromptDismissed(order.orderReference);
            setReviewModalOpen(false);
            setOrder((prev: any) => (prev ? { ...prev, review: savedReview } : prev));
          }}
        />
      )}
    </div>
  );
}
