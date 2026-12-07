import { emit } from '../sync/engine';
import { pool, withTx } from './pool';

/** Two demo retainers, identified by client codes only. */
const MONTH = new Date().toISOString().slice(0, 7);
const RETAINERS = [
  { client: 'CL_001', hours: 40, cap: 25, rate: 9_500, inc: 15 },
  { client: 'CL_002', hours: 12, cap: 0, rate: 12_000, inc: 30 },
];

async function main(): Promise<void> {
  await withTx(async (conn) => {
    for (const r of RETAINERS) {
      await conn.query(
        "INSERT IGNORE INTO retainers (client_code, monthly_minutes, rollover_cap_pct, overage_rate, increment_minutes, start_month, created_by) VALUES (?, ?, ?, ?, ?, ?, 'SEED')",
        [r.client, r.hours * 60, r.cap, r.rate, r.inc, MONTH],
      );
      await emit(conn, [{
        entity: 'retainer', id: r.client, scope: r.client,
        data: { id: r.client, monthlyMinutes: r.hours * 60, rolloverCapPct: r.cap, overageRate: r.rate, incrementMinutes: r.inc, rolloverBalance: 0, lastClosedMonth: null, startMonth: MONTH, usedThisMonth: 0, month: MONTH },
      }]);
    }
  });
  console.log('Seed complete.');
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
