import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool';
import { ah, ctxOf, requireRole } from '../http/context';

export const domainRouter = Router();

/** Minutes billed per staff code and client in a month (utilisation view). */
domainRouter.get(
  '/reports/utilisation',
  requireRole('ACCOUNT_LEAD', 'FINANCE'),
  ah(async (req, res) => {
    const { month } = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }).parse(req.query);
    const ctx = ctxOf(res);
    if (!ctx.scopes.length) return res.json({ month, rows: [] });
    const rows = await pool.query(
      `SELECT staff_code, client_code, CAST(SUM(billed_minutes) AS SIGNED) AS billed, CAST(SUM(raw_minutes) AS SIGNED) AS raw
       FROM work_logs WHERE client_code IN (?) AND DATE_FORMAT(worked_on, '%Y-%m') = ? GROUP BY staff_code, client_code ORDER BY staff_code`,
      [ctx.scopes, month],
    );
    res.json({ month, rows: rows.map((r: Record<string, unknown>) => ({ staff: r.staff_code, client: r.client_code, billed: Number(r.billed), raw: Number(r.raw) })) });
  }),
);

/** SLA attainment per client and priority over the last 90 days. */
domainRouter.get(
  '/reports/sla',
  ah(async (_req, res) => {
    const ctx = ctxOf(res);
    if (!ctx.scopes.length) return res.json({ rows: [] });
    const rows = await pool.query(
      `SELECT client_code, priority, COUNT(*) AS total,
              CAST(SUM(COALESCE(first_response_at, CURRENT_TIMESTAMP(3)) > due_at) AS SIGNED) AS breached
       FROM tickets WHERE client_code IN (?) AND opened_at >= DATE_SUB(CURRENT_DATE, INTERVAL 90 DAY)
       GROUP BY client_code, priority ORDER BY client_code, priority`,
      [ctx.scopes],
    );
    res.json({ rows: rows.map((r: Record<string, unknown>) => ({ client: r.client_code, priority: r.priority, total: Number(r.total), breached: Number(r.breached) })) });
  }),
);
