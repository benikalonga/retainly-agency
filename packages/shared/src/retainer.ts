import { z } from 'zod';
import { codeSchema, idSchema } from './sync';

export const PRIORITIES = ['P1', 'P2', 'P3'] as const;
export type Priority = (typeof PRIORITIES)[number];
/** Response targets in hours. */
export const SLA_HOURS: Record<Priority, number> = { P1: 4, P2: 24, P3: 72 };
export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';

export function slaDueAt(openedAtIso: string, priority: Priority): string {
  return new Date(Date.parse(openedAtIso) + SLA_HOURS[priority] * 3_600_000).toISOString();
}

export function isBreached(dueIso: string, firstResponseIso: string | null, nowIso: string): boolean {
  return (firstResponseIso ?? nowIso) > dueIso;
}

/** Work is billed in increments (e.g. 15 min): round each entry up to the next increment. */
export function roundUpMinutes(minutes: number, increment: number): number {
  if (!Number.isInteger(minutes) || minutes <= 0) throw new RangeError('minutes must be a positive integer');
  if (!Number.isInteger(increment) || increment <= 0) throw new RangeError('increment must be a positive integer');
  return Math.ceil(minutes / increment) * increment;
}

export interface RetainerTerms {
  /** Hour bank granted each month, in minutes. */
  monthlyMinutes: number;
  /** Unused minutes that may roll into next month, as a % of the monthly bank. */
  rolloverCapPct: number;
  /** Hourly overage rate in minor units. */
  overageRate: number;
}

export interface MonthClose {
  available: number;
  used: number;
  overageMinutes: number;
  overageAmount: number;
  rolloverOut: number;
  expired: number;
}

/**
 * Close a retainer month. Rolled-over minutes are consumed first, then the
 * month's bank. Unused minutes roll over up to the cap; the rest expire.
 * Minutes beyond the available bank are billed at the overage rate, prorated per minute.
 */
export function closeMonth(terms: RetainerTerms, rolloverIn: number, used: number): MonthClose {
  const available = terms.monthlyMinutes + rolloverIn;
  const overageMinutes = Math.max(0, used - available);
  const unusedBank = Math.max(0, terms.monthlyMinutes - Math.max(0, used - rolloverIn));
  const cap = Math.floor((terms.monthlyMinutes * terms.rolloverCapPct) / 100);
  const rolloverOut = Math.min(unusedBank, cap);
  const unusedRollover = Math.max(0, rolloverIn - used);
  return {
    available,
    used,
    overageMinutes,
    overageAmount: Math.round((overageMinutes * terms.overageRate) / 60),
    rolloverOut,
    expired: unusedBank - rolloverOut + unusedRollover,
  };
}

export function burnPct(used: number, available: number): number {
  return available > 0 ? Math.round((used / available) * 100) : used > 0 ? 100 : 0;
}

export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM');

export const createRetainerSchema = z.object({
  clientCode: codeSchema,
  monthlyHours: z.number().int().min(1).max(2000),
  rolloverCapPct: z.number().int().min(0).max(100),
  overageRate: z.number().int().positive(),
  incrementMinutes: z.union([z.literal(6), z.literal(10), z.literal(15), z.literal(30)]),
  startMonth: monthSchema,
});
export const openTicketSchema = z.object({ id: idSchema, clientCode: codeSchema, ref: codeSchema, priority: z.enum(PRIORITIES), summary: z.string().min(3).max(140), openedAt: z.string().datetime() });
export const logWorkSchema = z.object({ id: idSchema, ticketId: idSchema, minutes: z.number().int().min(1).max(720), workedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: z.string().max(200).default('') });
export const resolveSchema = z.object({ ticketId: idSchema });
export const closeMonthSchema = z.object({ clientCode: codeSchema, month: monthSchema });
