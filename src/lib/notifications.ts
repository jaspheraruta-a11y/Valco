// Modular notification & real-time SSE event broadcaster for VALCO Cafe
// External channels (Telegram / Email / SMS / Viber) only dispatch when configured via env vars.
import type { Response } from 'express';

export type AdminEventType =
  | 'order_created'
  | 'order_updated'
  | 'payment_proof_uploaded'
  | 'reservation_created'
  | 'platter_order_created'
  | 'event_inquiry_created'
  | 'review_submitted';

export interface AdminRealtimeEvent {
  type: AdminEventType;
  reference: string;
  summary: string;
  timestamp: string;
}

export interface OrderTrackRealtimeEvent {
  type: 'connected' | 'updated';
  reference: string;
  status?: string;
  paymentStatus?: string;
  timestamp: string;
}

const sseClients = new Set<Response>();
const orderTrackClients = new Map<string, Set<Response>>();

export function registerAdminSseClient(res: Response) {
  sseClients.add(res);
  res.on('close', () => {
    sseClients.delete(res);
  });
}

export function broadcastAdminEvent(event: AdminRealtimeEvent) {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

export function registerOrderTrackClient(reference: string, res: Response) {
  const key = reference.trim().toUpperCase();
  let bucket = orderTrackClients.get(key);
  if (!bucket) {
    bucket = new Set<Response>();
    orderTrackClients.set(key, bucket);
  }
  bucket.add(res);
  res.on('close', () => {
    const set = orderTrackClients.get(key);
    if (!set) return;
    set.delete(res);
    if (set.size === 0) orderTrackClients.delete(key);
  });
}

export function broadcastOrderTrackUpdate(
  reference: string,
  update: { status?: string; paymentStatus?: string },
) {
  const key = reference.trim().toUpperCase();
  const bucket = orderTrackClients.get(key);
  if (!bucket || bucket.size === 0) return;

  const event: OrderTrackRealtimeEvent = {
    type: 'updated',
    reference: key,
    status: update.status,
    paymentStatus: update.paymentStatus,
    timestamp: new Date().toISOString(),
  };
  const payload = `event: updated\ndata: ${JSON.stringify(event)}\n\n`;
  for (const client of bucket) {
    try {
      client.write(payload);
    } catch {
      bucket.delete(client);
    }
  }
}

export async function dispatchExternalNotification(event: AdminRealtimeEvent): Promise<{
  delivered: boolean;
  channels: string[];
}> {
  const channels: string[] = [];

  // Telegram Bot adapter (only activates if both credentials are configured in environment)
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (botToken && chatId) {
    try {
      const text = `[VALCO Cafe] ${event.summary} (${event.reference})`;
      const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
      });
      if (resp.ok) {
        channels.push('telegram');
      }
    } catch (err) {
      console.error('Telegram notification dispatch failed:', err);
    }
  }

  return {
    delivered: channels.length > 0,
    channels,
  };
}
