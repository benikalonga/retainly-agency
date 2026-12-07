import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { formatMinor } from '@retainly/shared';
import { Card, Empty, Field } from '../components/ui';
import { db, hours } from '../db/local';
import { useScope } from '../hooks/useScope';
import { queue } from '../sync/queue';

export function Statements() {
  const { code, hasRole } = useScope();
  const statements = useLiveQuery(() => db.statements.where('clientCode').equals(code).reverse().sortBy('month'), [code], []);
  const retainer = useLiveQuery(() => db.retainers.get(code), [code]);
  const lastMonth = (() => { const d = new Date(); d.setDate(0); return d.toISOString().slice(0, 7); })();
  const [month, setMonth] = useState(lastMonth);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await queue('month', 'close', { clientCode: code, month });
  };
  return (
    <>
      <Card title="Closed months">
        {statements.length === 0 ? <Empty>No month closed yet.</Empty> : (
          <table>
            <thead><tr><th>Month</th><th className="num">Available</th><th className="num">Used</th><th className="num">Rolled over</th><th className="num">Expired</th><th className="num">Overage</th></tr></thead>
            <tbody>
              {statements.map((s) => (
                <tr key={s.id}><td>{s.month}</td><td className="num">{hours(s.available)}</td><td className="num">{hours(s.used)}</td><td className="num">{hours(s.rolloverOut)}</td><td className="num">{hours(s.expired)}</td><td className="num">{s.overageAmount ? formatMinor(s.overageAmount, 'USD') : '–'}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {hasRole('FINANCE') ? (
        <Card title="Close a month">
          <form className="form" onSubmit={submit}>
            <Field label="Month" hint={retainer?.lastClosedMonth ? `Last closed: ${retainer.lastClosedMonth}` : 'Months close in order; the current month cannot be closed.'}>
              <input type="month" value={month} max={lastMonth} onChange={(e) => setMonth(e.target.value)} />
            </Field>
            <button className="primary">Close {month}</button>
          </form>
        </Card>
      ) : <p className="muted">Month close is done by the FINANCE role.</p>}
    </>
  );
}
