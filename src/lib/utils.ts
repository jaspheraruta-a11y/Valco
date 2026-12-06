import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPhp(amount: number): string {
  return `₱${Number(amount || 0).toLocaleString('en-PH', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatTime12h(hhmm: string): string {
  if (!hhmm) return '';
  const [hStr, mStr] = hhmm.split(':');
  let h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatOrderStatus(status: string): string {
  const map: Record<string, string> = {
    new: 'New Order',
    confirmed: 'Confirmed',
    preparing: 'Preparing',
    ready_for_pickup: 'Ready for Pickup',
    out_for_delivery: 'Out for Delivery',
    completed: 'Completed',
    cancelled: 'Cancelled',
    pending: 'Pending Review',
    approved: 'Approved',
    rejected: 'Declined',
    ready: 'Ready',
    contacted: 'Contacted',
    quotation_sent: 'Quotation Sent',
  };
  return map[status] || status.replace(/_/g, ' ');
}

export function formatPaymentMethod(method: string): string {
  const map: Record<string, string> = {
    cash_pickup: 'Cash on Pickup',
    cash_delivery: 'Cash on Delivery',
    cash_dine_in: 'Cash for Dine-In',
    qr_gcash_maya: 'GCash / Maya / QRPh',
    card_at_store: 'Card at Store',
  };
  return map[method] || method;
}

export function formatPaymentStatus(status: string): string {
  const map: Record<string, string> = {
    unpaid: 'Pay on Fulfillment',
    pending_verification: 'Pending Verification',
    paid: 'Verified Paid',
    rejected: 'Proof Rejected',
  };
  return map[status] || status;
}

export function getTomorrowIsoDate(hoursAhead = 24): string {
  const target = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(target);
}

export function getTodayIsoDate(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}
