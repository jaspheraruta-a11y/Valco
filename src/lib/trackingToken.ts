import crypto from 'crypto';

let cachedSigningSecret: Buffer | null = null;

function getSigningSecret(): Buffer {
  if (cachedSigningSecret) return cachedSigningSecret;

  const explicitSecret = process.env.TRACKING_TOKEN_SECRET?.trim();
  if (explicitSecret && explicitSecret.length >= 16) {
    cachedSigningSecret = crypto.createHash('sha256').update(explicitSecret).digest();
    return cachedSigningSecret;
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey && serviceKey.length >= 16) {
    // Derive a domain-separated key from the server-only service key so tokens survive restarts
    cachedSigningSecret = crypto
      .createHash('sha256')
      .update(`${serviceKey}:valco-order-tracking-v1`)
      .digest();
    return cachedSigningSecret;
  }

  cachedSigningSecret = crypto.randomBytes(32);
  return cachedSigningSecret;
}

/**
 * Normalizes Philippine & international phone numbers to comparable digits
 * (e.g. "+63 917-123-4567", "639171234567", and "0917 123 4567" all -> "9171234567").
 */
export function normalizePhoneDigits(phone: string | null | undefined): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

export function phonesMatch(
  storedPhone: string | null | undefined,
  inputPhone: string | null | undefined,
): boolean {
  const a = normalizePhoneDigits(storedPhone);
  const b = normalizePhoneDigits(inputPhone);
  if (a.length < 7 || b.length < 7 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

export function createOrderTrackingToken(
  reference: string,
  phone: string | null | undefined,
): string {
  const normalizedRef = reference.trim().replace(/^#/, '').toUpperCase();
  const normalizedPhone = normalizePhoneDigits(phone);
  const payload = `valco-track-v1:${normalizedRef}:${normalizedPhone}`;
  return crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('hex');
}

export function verifyOrderTrackingToken(
  reference: string,
  phone: string | null | undefined,
  candidateToken: string | null | undefined,
): boolean {
  if (!candidateToken || typeof candidateToken !== 'string') return false;
  const trimmed = candidateToken.trim();
  if (!/^[a-f0-9]{64}$/i.test(trimmed)) return false;

  const expected = createOrderTrackingToken(reference, phone);
  const expectedBuf = Buffer.from(expected.toLowerCase(), 'utf8');
  const candidateBuf = Buffer.from(trimmed.toLowerCase(), 'utf8');
  if (expectedBuf.length !== candidateBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, candidateBuf);
}

// Sliding-window in-memory rate limiter for order verification attempts
const VERIFY_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const VERIFY_MAX_ATTEMPTS = 10;
const verifyAttempts = new Map<string, number[]>();

export function checkVerifyRateLimit(clientKey: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const cutoff = now - VERIFY_WINDOW_MS;

  // Periodic lightweight cleanup to keep memory bounded
  if (verifyAttempts.size > 500) {
    for (const [key, timestamps] of verifyAttempts.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        verifyAttempts.delete(key);
      } else {
        verifyAttempts.set(key, fresh);
      }
    }
  }

  const recent = (verifyAttempts.get(clientKey) || []).filter((ts) => ts > cutoff);
  if (recent.length >= VERIFY_MAX_ATTEMPTS) {
    const oldestInWindow = recent[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldestInWindow + VERIFY_WINDOW_MS - now) / 1000));
    verifyAttempts.set(clientKey, recent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  verifyAttempts.set(clientKey, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}
