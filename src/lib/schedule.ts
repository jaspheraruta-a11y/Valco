export interface StoreHourRow {
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  dayName: string;
  isOpen: boolean;
  openTime: string; // HH:mm
  closeTime: string; // HH:mm
  dineInLastOrder: string; // HH:mm
  pickupLastOrder: string; // HH:mm
  deliveryLastOrder: string; // HH:mm
}

export interface SpecialClosureRow {
  closureDate: string; // YYYY-MM-DD
  reason: string;
  isFullDay: boolean;
  openTime: string | null;
  closeTime: string | null;
}

export interface StoreSettingsStatusInput {
  timezone: string;
  isTemporarilyClosed: boolean;
  temporaryClosureMessage: string | null;
  isOnlineOrderingPaused: boolean;
  pauseMessage: string | null;
  isDeliveryEnabled: boolean;
}

export interface StoreLiveStatus {
  isOpen: boolean;
  isOnlineOrderingPaused: boolean;
  isTemporarilyClosed: boolean;
  headline: string;
  subtext: string;
  closedBanner: string | null;
  nextOpeningText: string;
  manilaTimeDisplay: string;
  manilaDateIso: string;
  canOrderAsap: {
    pickup: boolean;
    delivery: boolean;
    dine_in: boolean;
  };
  canScheduleAdvance: boolean;
  activeCutoffs: {
    dineInLastOrder: string | null;
    pickupLastOrder: string | null;
    deliveryLastOrder: string | null;
  };
}

export function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  let h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function getManilaNowParts(now: Date = new Date(), timeZone = 'Asia/Manila') {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0;
  const minute = Number(get('minute'));
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const dayOfWeek = weekdayMap[get('weekday')] ?? 0;
  const isoDate = `${year}-${month}-${day}`;
  const currentMinutes = hour * 60 + minute;
  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  return {
    isoDate,
    dayOfWeek,
    currentMinutes,
    hhmm,
    displayTime: formatTime12h(hhmm),
  };
}

function addDaysToIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function isWithinCutoff(
  openMin: number,
  cutoffMin: number,
  currentMin: number,
  isOvernightCarryover: boolean,
): boolean {
  const crossesMidnight = cutoffMin <= openMin;
  if (!crossesMidnight) {
    if (isOvernightCarryover) return false;
    return currentMin >= openMin && currentMin <= cutoffMin;
  }
  // Crosses midnight (e.g., open 18:00, cutoff 01:30)
  if (isOvernightCarryover) {
    return currentMin <= cutoffMin;
  }
  return currentMin >= openMin;
}

export function computeStoreStatus(
  hours: StoreHourRow[],
  closures: SpecialClosureRow[],
  settings: StoreSettingsStatusInput,
  now: Date = new Date(),
): StoreLiveStatus {
  const tz = settings.timezone || 'Asia/Manila';
  const manila = getManilaNowParts(now, tz);
  const hoursByDay = new Map<number, StoreHourRow>(hours.map((h) => [h.dayOfWeek, h]));
  const closuresByDate = new Map<string, SpecialClosureRow>(
    closures.map((c) => [c.closureDate, c]),
  );

  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const findNextOpening = (): string => {
    for (let offset = 0; offset <= 7; offset++) {
      const targetDate = addDaysToIso(manila.isoDate, offset);
      const targetDay = (manila.dayOfWeek + offset) % 7;
      const closure = closuresByDate.get(targetDate);
      if (closure && closure.isFullDay) continue;

      const row = hoursByDay.get(targetDay);
      if (!row || !row.isOpen) continue;

      const openTime = closure?.openTime || row.openTime;
      const openMin = timeToMinutes(openTime);
      if (offset === 0 && openMin <= manila.currentMinutes) continue;

      const labelDay =
        offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : dayNames[targetDay];
      return `Opens ${labelDay} at ${formatTime12h(openTime)}`;
    }
    return 'Check schedule for next opening';
  };

  const nextOpeningText = findNextOpening();

  if (settings.isTemporarilyClosed) {
    return {
      isOpen: false,
      isOnlineOrderingPaused: settings.isOnlineOrderingPaused,
      isTemporarilyClosed: true,
      headline: 'Temporarily Closed',
      subtext:
        settings.temporaryClosureMessage?.trim() ||
        'We are temporarily closed. Pre-orders remain available for upcoming openings.',
      closedBanner:
        settings.temporaryClosureMessage?.trim() ||
        "We're currently closed. You can still place a pre-order for our next opening.",
      nextOpeningText,
      manilaTimeDisplay: manila.displayTime,
      manilaDateIso: manila.isoDate,
      canOrderAsap: { pickup: false, delivery: false, dine_in: false },
      canScheduleAdvance: !settings.isOnlineOrderingPaused,
      activeCutoffs: {
        dineInLastOrder: null,
        pickupLastOrder: null,
        deliveryLastOrder: null,
      },
    };
  }

  // Check overnight carry-over from yesterday
  const yesterdayIso = addDaysToIso(manila.isoDate, -1);
  const yesterdayDay = (manila.dayOfWeek + 6) % 7;
  const yesterdayClosure = closuresByDate.get(yesterdayIso);
  const yesterdayRow = hoursByDay.get(yesterdayDay);

  let isOpenNow = false;
  let activeCloseTime: string | null = null;
  let activeRow: StoreHourRow | null = null;
  let activeOpenMin = 0;
  let isOvernightCarryover = false;

  if (yesterdayRow && yesterdayRow.isOpen && !(yesterdayClosure && yesterdayClosure.isFullDay)) {
    const yOpen = timeToMinutes(yesterdayClosure?.openTime || yesterdayRow.openTime);
    const yClose = timeToMinutes(yesterdayClosure?.closeTime || yesterdayRow.closeTime);
    if (yClose <= yOpen && manila.currentMinutes < yClose) {
      isOpenNow = true;
      activeCloseTime = yesterdayClosure?.closeTime || yesterdayRow.closeTime;
      activeRow = yesterdayRow;
      activeOpenMin = yOpen;
      isOvernightCarryover = true;
    }
  }

  // Otherwise check today's window
  if (!isOpenNow) {
    const todayClosure = closuresByDate.get(manila.isoDate);
    const todayRow = hoursByDay.get(manila.dayOfWeek);

    if (todayClosure && todayClosure.isFullDay) {
      return {
        isOpen: false,
        isOnlineOrderingPaused: settings.isOnlineOrderingPaused,
        isTemporarilyClosed: false,
        headline: `Closed (${todayClosure.reason}) — ${nextOpeningText}`,
        subtext: "We're currently closed. You can still place a pre-order for our next opening.",
        closedBanner: `Closed today for ${todayClosure.reason}. You can still place a pre-order for our next opening.`,
        nextOpeningText,
        manilaTimeDisplay: manila.displayTime,
        manilaDateIso: manila.isoDate,
        canOrderAsap: { pickup: false, delivery: false, dine_in: false },
        canScheduleAdvance: !settings.isOnlineOrderingPaused,
        activeCutoffs: {
          dineInLastOrder: null,
          pickupLastOrder: null,
          deliveryLastOrder: null,
        },
      };
    }

    if (todayRow && todayRow.isOpen) {
      const tOpenStr = todayClosure?.openTime || todayRow.openTime;
      const tCloseStr = todayClosure?.closeTime || todayRow.closeTime;
      const tOpen = timeToMinutes(tOpenStr);
      const tClose = timeToMinutes(tCloseStr);
      const crossesMidnight = tClose <= tOpen;

      if (
        (!crossesMidnight && manila.currentMinutes >= tOpen && manila.currentMinutes < tClose) ||
        (crossesMidnight && manila.currentMinutes >= tOpen)
      ) {
        isOpenNow = true;
        activeCloseTime = tCloseStr;
        activeRow = todayRow;
        activeOpenMin = tOpen;
      }
    }
  }

  if (settings.isOnlineOrderingPaused) {
    return {
      isOpen: isOpenNow,
      isOnlineOrderingPaused: true,
      isTemporarilyClosed: false,
      headline: isOpenNow
        ? `Open Now — Online Ordering Paused`
        : `Closed — ${nextOpeningText}`,
      subtext:
        settings.pauseMessage ||
        'Online ordering is temporarily paused. Please check back shortly.',
      closedBanner:
        settings.pauseMessage ||
        'Online ordering is temporarily paused due to high in-store volume.',
      nextOpeningText,
      manilaTimeDisplay: manila.displayTime,
      manilaDateIso: manila.isoDate,
      canOrderAsap: { pickup: false, delivery: false, dine_in: false },
      canScheduleAdvance: false,
      activeCutoffs: activeRow
        ? {
            dineInLastOrder: activeRow.dineInLastOrder,
            pickupLastOrder: activeRow.pickupLastOrder,
            deliveryLastOrder: activeRow.deliveryLastOrder,
          }
        : { dineInLastOrder: null, pickupLastOrder: null, deliveryLastOrder: null },
    };
  }

  if (!isOpenNow || !activeRow || !activeCloseTime) {
    return {
      isOpen: false,
      isOnlineOrderingPaused: false,
      isTemporarilyClosed: false,
      headline: `Closed — ${nextOpeningText}`,
      subtext: 'Pre-orders Available for our next opening.',
      closedBanner:
        "We're currently closed. You can still place a pre-order for our next opening.",
      nextOpeningText,
      manilaTimeDisplay: manila.displayTime,
      manilaDateIso: manila.isoDate,
      canOrderAsap: { pickup: false, delivery: false, dine_in: false },
      canScheduleAdvance: true,
      activeCutoffs: {
        dineInLastOrder: null,
        pickupLastOrder: null,
        deliveryLastOrder: null,
      },
    };
  }

  const canPickup = isWithinCutoff(
    activeOpenMin,
    timeToMinutes(activeRow.pickupLastOrder),
    manila.currentMinutes,
    isOvernightCarryover,
  );
  const canDineIn = isWithinCutoff(
    activeOpenMin,
    timeToMinutes(activeRow.dineInLastOrder),
    manila.currentMinutes,
    isOvernightCarryover,
  );
  const canDelivery =
    settings.isDeliveryEnabled &&
    isWithinCutoff(
      activeOpenMin,
      timeToMinutes(activeRow.deliveryLastOrder),
      manila.currentMinutes,
      isOvernightCarryover,
    );

  const anyAsap = canPickup || canDineIn || canDelivery;

  return {
    isOpen: true,
    isOnlineOrderingPaused: false,
    isTemporarilyClosed: false,
    headline: `Open Now — Closes at ${formatTime12h(activeCloseTime)}`,
    subtext: anyAsap
      ? `Same-day ordering open · Kitchen last order at ${formatTime12h(activeRow.pickupLastOrder)}`
      : 'Kitchen last order has passed for today — pre-orders open for our next opening.',
    closedBanner: anyAsap
      ? null
      : 'Same-day kitchen cutoff has passed. You can still schedule a pre-order for our next opening.',
    nextOpeningText,
    manilaTimeDisplay: manila.displayTime,
    manilaDateIso: manila.isoDate,
    canOrderAsap: {
      pickup: canPickup,
      delivery: canDelivery,
      dine_in: canDineIn,
    },
    canScheduleAdvance: true,
    activeCutoffs: {
      dineInLastOrder: activeRow.dineInLastOrder,
      pickupLastOrder: activeRow.pickupLastOrder,
      deliveryLastOrder: activeRow.deliveryLastOrder,
    },
  };
}

export function validateScheduledOrderWindow(
  scheduledDate: string,
  scheduledTime: string,
  fulfillmentType: 'pickup' | 'delivery' | 'dine_in',
  hours: StoreHourRow[],
  closures: SpecialClosureRow[],
): { valid: boolean; reason?: string } {
  const closure = closures.find((c) => c.closureDate === scheduledDate);
  if (closure && closure.isFullDay) {
    return {
      valid: false,
      reason: `VALCO Cafe is closed on ${scheduledDate} (${closure.reason}). Please select another date.`,
    };
  }

  const [y, m, d] = scheduledDate.split('-').map(Number);
  if (!y || !m || !d) return { valid: false, reason: 'Please provide a valid date.' };
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const row = hours.find((h) => h.dayOfWeek === dayOfWeek);
  if (!row || !row.isOpen) {
    return {
      valid: false,
      reason: `VALCO Cafe is closed on that day. Please select an open day.`,
    };
  }

  const openStr = closure?.openTime || row.openTime;
  const cutoffStr =
    fulfillmentType === 'delivery'
      ? row.deliveryLastOrder
      : fulfillmentType === 'dine_in'
        ? row.dineInLastOrder
        : row.pickupLastOrder;

  const openMin = timeToMinutes(openStr);
  const cutoffMin = timeToMinutes(cutoffStr);
  const targetMin = timeToMinutes(scheduledTime);
  const crossesMidnight = cutoffMin <= openMin;

  const inRange = crossesMidnight
    ? targetMin >= openMin || targetMin <= cutoffMin
    : targetMin >= openMin && targetMin <= cutoffMin;

  if (!inRange) {
    return {
      valid: false,
      reason: `Please pick a time between ${formatTime12h(openStr)} and ${formatTime12h(cutoffStr)} for ${fulfillmentType.replace('_', ' ')} on ${row.dayName}s.`,
    };
  }

  return { valid: true };
}
