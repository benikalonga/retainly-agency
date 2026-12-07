import {
  closeMonth,
  closeMonthSchema,
  createRetainerSchema,
  logWorkSchema,
  openTicketSchema,
  resolveSchema,
  roundUpMinutes,
  slaDueAt,
} from '@retainly/shared';
import type { Conn } from '../db/pool';
import { DomainError, NotFoundError, invariant } from '../errors';
import type { RequestContext } from '../http/context';
import type { Change, CommandRegistry } from '../sync/engine';

const sqlTime = (iso: string) => iso.slice(0, 23).replace('T', ' ');
const isoTime = (v: string | null) => (v ? `${v.replace(' ', 'T')}Z` : null);

function requireRole(ctx: RequestContext, role: string): void {
  if (!ctx.roles.includes(role)) throw new DomainError(`Requires role ${role}`, 'FORBIDDEN');
}
function requireScope(ctx: RequestContext, client: string): void {
  if (!ctx.scopes.includes(client)) throw new DomainError(`Device is not scoped to ${client}`, 'FORBIDDEN');
}

async function retainerChange(conn: Conn, client: string): Promise<Change> {
  const [r] = await conn.query('SELECT * FROM retainers WHERE client_code = ?', [client]);
  if (!r) throw new NotFoundError(`Retainer ${client}`);
  const month = new Date().toISOString().slice(0, 7);
  const [used] = await conn.query("SELECT COALESCE(SUM(billed_minutes), 0) AS m FROM work_logs WHERE client_code = ? AND DATE_FORMAT(worked_on, '%Y-%m') = ?", [client, month]);
  return {
    entity: 'retainer', id: client, scope: client,
    data: {
      id: client, monthlyMinutes: r.monthly_minutes, rolloverCapPct: r.rollover_cap_pct, overageRate: Number(r.overage_rate), incrementMinutes: r.increment_minutes,
      rolloverBalance: r.rollover_balance, lastClosedMonth: r.last_closed_month, startMonth: r.start_month, usedThisMonth: Number(used.m), month,
    },
  };
}

async function ticketChange(conn: Conn, id: string): Promise<Change> {
  const [t] = await conn.query('SELECT * FROM tickets WHERE id = ?', [id]);
  if (!t) throw new NotFoundError('Ticket');
  return {
    entity: 'ticket', id, scope: t.client_code,
    data: {
      id, clientCode: t.client_code, ref: t.ref, priority: t.priority, summary: t.summary, status: t.status, openedAt: isoTime(t.opened_at),
      dueAt: isoTime(t.due_at), firstResponseAt: isoTime(t.first_response_at), resolvedAt: isoTime(t.resolved_at), loggedMinutes: t.logged_minutes,
    },
  };
}

export const retainerCommands: CommandRegistry = {
  'retainer.create': async (conn, raw, ctx) => {
    const d = createRetainerSchema.parse(raw);
    requireRole(ctx, 'ACCOUNT_LEAD');
    requireScope(ctx, d.clientCode);
    await conn.query(
      'INSERT INTO retainers (client_code, monthly_minutes, rollover_cap_pct, overage_rate, increment_minutes, start_month, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [d.clientCode, d.monthlyHours * 60, d.rolloverCapPct, d.overageRate, d.incrementMinutes, d.startMonth, ctx.actorId],
    );
    return [await retainerChange(conn, d.clientCode)];
  },

  'ticket.open': async (conn, raw, ctx) => {
    const d = openTicketSchema.parse(raw);
    requireScope(ctx, d.clientCode);
    const [r] = await conn.query('SELECT client_code FROM retainers WHERE client_code = ?', [d.clientCode]);
    invariant(r, `No retainer for ${d.clientCode}`);
    invariant(Date.parse(d.openedAt) <= Date.now() + 5 * 60_000, 'Opened time is in the future');
    await conn.query('INSERT INTO tickets (id, client_code, ref, priority, summary, opened_at, due_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      d.id, d.clientCode, d.ref, d.priority, d.summary, sqlTime(d.openedAt), sqlTime(slaDueAt(d.openedAt, d.priority)),
    ]);
    return [await ticketChange(conn, d.id)];
  },

  'work.log': async (conn, raw, ctx) => {
    const d = logWorkSchema.parse(raw);
    const [t] = await conn.query('SELECT t.*, r.increment_minutes, r.last_closed_month FROM tickets t JOIN retainers r ON r.client_code = t.client_code WHERE t.id = ? FOR UPDATE', [d.ticketId]);
    if (!t) throw new NotFoundError('Ticket');
    requireScope(ctx, t.client_code);
    invariant(t.status !== 'RESOLVED', 'Ticket is resolved; reopen it as a new ticket');
    invariant(!t.last_closed_month || d.workedOn.slice(0, 7) > t.last_closed_month, `Month ${d.workedOn.slice(0, 7)} is already closed`);
    invariant(d.workedOn >= String(t.opened_at).slice(0, 10), 'Work date is before the ticket was opened');
    const billed = roundUpMinutes(d.minutes, t.increment_minutes);
    await conn.query('INSERT INTO work_logs (id, ticket_id, client_code, staff_code, worked_on, raw_minutes, billed_minutes, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
      d.id, d.ticketId, t.client_code, ctx.actorId, d.workedOn, d.minutes, billed, d.note,
    ]);
    await conn.query(
      "UPDATE tickets SET logged_minutes = logged_minutes + ?, status = IF(status = 'OPEN', 'IN_PROGRESS', status), first_response_at = COALESCE(first_response_at, CURRENT_TIMESTAMP(3)) WHERE id = ?",
      [billed, d.ticketId],
    );
    return [
      { entity: 'workLog', id: d.id, scope: t.client_code, data: { ...d, clientCode: t.client_code, staffCode: ctx.actorId, billedMinutes: billed } },
      await ticketChange(conn, d.ticketId),
      await retainerChange(conn, t.client_code),
    ];
  },

  'ticket.resolve': async (conn, raw, ctx) => {
    const d = resolveSchema.parse(raw);
    const [t] = await conn.query('SELECT client_code, status, logged_minutes FROM tickets WHERE id = ? FOR UPDATE', [d.ticketId]);
    if (!t) throw new NotFoundError('Ticket');
    requireScope(ctx, t.client_code);
    invariant(t.status !== 'RESOLVED', 'Ticket is already resolved');
    invariant(t.logged_minutes > 0, 'Log the work before resolving the ticket');
    await conn.query("UPDATE tickets SET status = 'RESOLVED', resolved_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [d.ticketId]);
    return [await ticketChange(conn, d.ticketId)];
  },

  'month.close': async (conn, raw, ctx) => {
    const d = closeMonthSchema.parse(raw);
    requireRole(ctx, 'FINANCE');
    const [r] = await conn.query('SELECT * FROM retainers WHERE client_code = ? FOR UPDATE', [d.clientCode]);
    if (!r) throw new NotFoundError(`Retainer ${d.clientCode}`);
    invariant(d.month >= r.start_month, 'Month is before the retainer started');
    invariant(!r.last_closed_month || d.month > r.last_closed_month, `${d.month} is already closed`);
    invariant(d.month < new Date().toISOString().slice(0, 7), 'Only past months can be closed');
    const [used] = await conn.query("SELECT COALESCE(SUM(billed_minutes), 0) AS m FROM work_logs WHERE client_code = ? AND DATE_FORMAT(worked_on, '%Y-%m') = ?", [d.clientCode, d.month]);
    const result = closeMonth({ monthlyMinutes: r.monthly_minutes, rolloverCapPct: r.rollover_cap_pct, overageRate: Number(r.overage_rate) }, r.rollover_balance, Number(used.m));
    await conn.query(
      `INSERT INTO month_statements (client_code, month, rollover_in, available_minutes, used_minutes, overage_minutes, overage_amount, rollover_out, expired_minutes, closed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [d.clientCode, d.month, r.rollover_balance, result.available, result.used, result.overageMinutes, result.overageAmount, result.rolloverOut, result.expired, ctx.actorId],
    );
    await conn.query('UPDATE retainers SET rollover_balance = ?, last_closed_month = ? WHERE client_code = ?', [result.rolloverOut, d.month, d.clientCode]);
    return [
      { entity: 'statement', id: `${d.clientCode}:${d.month}`, scope: d.clientCode, data: { id: `${d.clientCode}:${d.month}`, clientCode: d.clientCode, month: d.month, rolloverIn: r.rollover_balance, ...result } },
      await retainerChange(conn, d.clientCode),
    ];
  },
};
