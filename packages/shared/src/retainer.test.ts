import { describe, expect, it } from 'vitest';
import { burnPct, closeMonth, isBreached, roundUpMinutes, slaDueAt } from './retainer';

const terms = { monthlyMinutes: 600, rolloverCapPct: 25, overageRate: 12_000 };

describe('retainers', () => {
  it('rounds work up to the billing increment', () => {
    expect(roundUpMinutes(1, 15)).toBe(15);
    expect(roundUpMinutes(15, 15)).toBe(15);
    expect(roundUpMinutes(16, 15)).toBe(30);
    expect(() => roundUpMinutes(0, 15)).toThrow();
  });

  it('caps rollover and expires the rest', () => {
    const r = closeMonth(terms, 0, 300);
    expect(r.rolloverOut).toBe(150);
    expect(r.expired).toBe(150);
    expect(r.overageMinutes).toBe(0);
  });

  it('consumes rollover first and expires what is left of it', () => {
    const r = closeMonth(terms, 100, 50);
    expect(r.rolloverOut).toBe(150);
    expect(r.expired).toBe(600 - 150 + 50);
  });

  it('bills overage per minute', () => {
    const r = closeMonth(terms, 60, 720);
    expect(r.overageMinutes).toBe(60);
    expect(r.overageAmount).toBe(12_000);
    expect(r.rolloverOut).toBe(0);
    expect(r.expired).toBe(0);
  });

  it('tracks SLA breaches', () => {
    const due = slaDueAt('2026-03-02T08:00:00.000Z', 'P1');
    expect(due).toBe('2026-03-02T12:00:00.000Z');
    expect(isBreached(due, '2026-03-02T11:59:00.000Z', '2026-03-03T00:00:00.000Z')).toBe(false);
    expect(isBreached(due, null, '2026-03-02T12:01:00.000Z')).toBe(true);
  });

  it('computes burn', () => {
    expect(burnPct(450, 600)).toBe(75);
    expect(burnPct(5, 0)).toBe(100);
  });
});
