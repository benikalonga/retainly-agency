import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { burnPct, formatMinor, toMinor } from '@retainly/shared';
import { Card, Empty, Field, Meter, Stat } from '../components/ui';
import { db, hours } from '../db/local';
import { useScope } from '../hooks/useScope';
import { queue } from '../sync/queue';

export function Bank() {
  const { code, hasRole } = useScope();
  const r = useLiveQuery(() => db.retainers.get(code), [code]);
  const logs = useLiveQuery(() => db.logs.where('clientCode').equals(code).reverse().sortBy('workedOn'), [code], []);
  if (!r) return hasRole('ACCOUNT_LEAD') ? <CreateRetainer clientCode={code} /> : <Card><Empty>No retainer synced for {code} yet.</Empty></Card>;
  const available = r.monthlyMinutes + r.rolloverBalance;
  const pct = burnPct(r.usedThisMonth, available);
  return (
    <>
      <div className="page-head"><div><h1>Hour bank · {r.month}</h1><p>Rolled-over minutes are used first. Up to {r.rolloverCapPct} % of the bank rolls into next month.</p></div></div>
      <div className="stats">
        <Stat label="Monthly bank" value={hours(r.monthlyMinutes)} />
        <Stat label="Rolled over" value={hours(r.rolloverBalance)} />
        <Stat label="Used" value={hours(r.usedThisMonth)} tone={pct > 100 ? 'danger' : pct > 80 ? 'warn' : 'ok'} />
        <Stat label="Overage rate" value={`${formatMinor(r.overageRate, 'USD')}/h`} />
      </div>
      <Meter value={r.usedThisMonth} max={available} tone={pct > 100 ? 'danger' : pct > 80 ? 'warn' : 'ok'} />
      <Card title="Recent work">
        {logs.length === 0 ? <Empty>No work logged yet.</Empty> : (
          <table>
            <thead><tr><th>Day</th><th>Staff</th><th>Note</th><th className="num">Worked</th><th className="num">Billed</th></tr></thead>
            <tbody>{logs.slice(0, 40).map((l) => <tr key={l.id}><td>{l.workedOn}</td><td>{l.staffCode ?? 'this device'}</td><td>{l.note}</td><td className="num">{l.minutes}</td><td className="num">{l.billedMinutes ?? '…'}</td></tr>)}</tbody>
          </table>
        )}
      </Card>
    </>
  );
}

function CreateRetainer({ clientCode }: { clientCode: string }) {
  const [f, setF] = useState({ hours: '20', cap: '25', rate: '95.00', inc: '15' });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await queue('retainer', 'create', { clientCode, monthlyHours: Number(f.hours), rolloverCapPct: Number(f.cap), overageRate: toMinor(f.rate, 'USD'), incrementMinutes: Number(f.inc), startMonth: new Date().toISOString().slice(0, 7) });
  };
  return (
    <Card title={`Set up the retainer for ${clientCode}`}>
      <form className="form" onSubmit={submit}>
        <div className="form-row">
          <Field label="Hours per month"><input type="number" min={1} value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} /></Field>
          <Field label="Rollover cap %"><input type="number" min={0} max={100} value={f.cap} onChange={(e) => setF({ ...f, cap: e.target.value })} /></Field>
          <Field label="Overage per hour"><input inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} /></Field>
          <Field label="Billing increment"><select value={f.inc} onChange={(e) => setF({ ...f, inc: e.target.value })}>{['6', '10', '15', '30'].map((i) => <option key={i} value={i}>{i} min</option>)}</select></Field>
        </div>
        <button className="primary">Create retainer</button>
      </form>
    </Card>
  );
}
