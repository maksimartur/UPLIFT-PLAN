/**
 * Plain-words formatting for the booking page. Time comes from studio stamps (core/time.ts),
 * money from formatCents (seams/booking.ts). No Date anywhere.
 */
import type { Stamp } from '../../core/time.ts';
import { addMinutes, dayOf, formatClock, formatShortDay, sameDay, weekdayOf } from '../../core/time.ts';
import type { CardSummary, CustomerCard, Slot } from '../../seams/booking.ts';
import { formatCents } from '../../seams/booking.ts';

/** "0 of 5 cards active, $0.00 to spend" */
export function summaryLine(summary: CardSummary): string {
  const noun = summary.total === 1 ? 'card' : 'cards';
  return `${summary.active} of ${summary.total} ${noun} active, ${formatCents(summary.spendableCents)} to spend`;
}

/** "30 min", "3 hr", "1 hr 30 min" */
export function formatLength(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

/** "Today, Saturday", "Tomorrow, Sunday", "Tuesday, Dec 8" */
export function dayHeading(stamp: Stamp, now: Stamp): string {
  if (sameDay(stamp, now)) return `Today, ${weekdayOf(stamp)}`;
  if (sameDay(stamp, addMinutes(`${dayOf(now)}T00:00`, 24 * 60))) return `Tomorrow, ${weekdayOf(stamp)}`;
  return `${weekdayOf(stamp)}, ${formatShortDay(stamp)}`;
}

/** "Tuesday, Dec 8 at 12:00 PM" (or "Today at 1:00 PM") */
export function slotWhen(stamp: Stamp, now: Stamp): string {
  if (sameDay(stamp, now)) return `Today at ${formatClock(stamp)}`;
  return `${weekdayOf(stamp)}, ${formatShortDay(stamp)} at ${formatClock(stamp)}`;
}

export interface SlotDay {
  day: string;
  heading: string;
  slots: Slot[];
}

/** Slots are already soonest first; keep that order inside each day. */
export function groupSlots(slots: Slot[], now: Stamp): SlotDay[] {
  const days: SlotDay[] = [];
  for (const slot of slots) {
    const day = dayOf(slot.startsAt);
    let group = days.find((d) => d.day === day);
    if (!group) {
      group = { day, heading: dayHeading(slot.startsAt, now), slots: [] };
      days.push(group);
    }
    group.slots.push(slot);
  }
  return days;
}

export function stateWord(card: CustomerCard): string {
  return card.state === 'active' ? 'Active' : 'Locked';
}

/** "Tattoo card, 4 of 5" */
export function cardPosition(card: CustomerCard, index: number, total: number): string {
  return `${card.label} card, ${index + 1} of ${total}`;
}

/** What the live region says when the current card changes. */
export function cardAnnouncement(card: CustomerCard, index: number, total: number): string {
  return `${cardPosition(card, index, total)}. Balance ${formatCents(card.balanceCents)}. ${stateWord(card)}.`;
}
