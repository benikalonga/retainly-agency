import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { PRIORITIES, isBreached, roundUpMinutes, slaDueAt, type Priority, type TicketStatus } from '@retainly/shared';
import { Card, Field, PendingTag, Tag } from '../components/ui';
import { db, hours, type Ticket } from '../db/local';
import { useScope } from '../hooks/useScope';
import { queue, today } from '../sync/queue';

const COLUMNS: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED'];

export function Board() {
  const { code } = useScope();
  const tickets = useLiveQuery(() => db.tickets.where('clientCode').equals(code).toArray(), [code], []);
  const retainer = useLiveQuery(() => db.retainers.get(code), [code]);
  const [selected, setSelected] = useState<string | null>(null);
  const now = new Date().toISOString();
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Tickets · {code}</h1>
          <p>Response targets: P1 4 h, P2 24 h, P3 72 h. The first work log counts as the first response.</p>
        </div>
      </div>
      <div className="board">
        {COLUMNS.map((col) => (
          <div className="col" key={col}>
            <h3>{col.replace('_', ' ')} ({tickets.filter((t) => t.status === col).length})</h3>
            {tickets.filter((t) => t.status === col).sort((a, b) => a.dueAt.localeCompare(b.dueAt)).map((t) => {
              const late = isBreached(t.dueAt, t.firstResponseAt, now);
              return (
                <article key={t.id} className={`ticket ${t.priority} ${late ? 'late' : ''}`}>
                  <div className="spread"><strong>{t.ref}</strong><span className="row"><Tag>{t.priority}</Tag>{late && <Tag tone="danger">SLA</Tag>}</span></div>
                  <span>{t.summary}</span>
                  <span className="muted">{hours(t.loggedMinutes)} logged · due {new Date(t.dueAt).toLocaleString()} <PendingTag pending={t._pending} /></span>
                  {t.status !== 'RESOLVED' && <button className="small" onClick={() => setSelected(selected === t.id ? null : t.id)}>{selected === t.id ? 'Close' : 'Log work'}</button>}
                  {selected === t.id && <LogForm t={t} increment={retainer?.incrementMinutes ?? 15} />}
                </article>
              );
            })}
          </div>
        ))}
      </div>
      <OpenTicket clientCode={code} />
    </>
  );
}

function LogForm({ t, increment }: { t: Ticket; increment: number }) {
  const [minutes, setMinutes] = useState('30');
  const [note, setNote] = useState('');
  const [day, setDay] = useState(today());
  const m = Math.max(0, Math.trunc(Number(minutes) || 0));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const billed = roundUpMinutes(m, increment);
    const id = crypto.randomUUID();
    await queue('work', 'log', { id, ticketId: t.id, minutes: m, workedOn: day, note }, { table: 'logs', row: { id, ticketId: t.id, clientCode: t.clientCode, minutes: m, billedMinutes: billed, workedOn: day, note } });
    await db.tickets.update(t.id, { loggedMinutes: t.loggedMinutes + billed, status: 'IN_PROGRESS' });
    setNote('');
  };
  const resolve = () => void queue('ticket', 'resolve', { ticketId: t.id }, { table: 'tickets', row: { ...t, status: 'RESOLVED', resolvedAt: new Date().toISOString() } });
  return (
    <form className="form" onSubmit={submit}>
      <div className="form-row">
        <Field label="Minutes" hint={m > 0 ? `Billed ${roundUpMinutes(m, increment)} min (${increment}-min increments)` : undefined}><input type="number" min={1} max={720} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>
        <Field label="Day"><input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
      </div>
      <Field label="Note"><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="row"><button className="primary" disabled={m < 1}>Log</button><button type="button" onClick={resolve} disabled={t.loggedMinutes === 0}>Resolve</button></div>
    </form>
  );
}

function OpenTicket({ clientCode }: { clientCode: string }) {
  const [ref, setRef] = useState('');
  const [priority, setPriority] = useState<Priority>('P2');
  const [summary, setSummary] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const id = crypto.randomUUID();
    const openedAt = new Date().toISOString();
    const data = { id, clientCode, ref, priority, summary, openedAt };
    await queue('ticket', 'open', data, { table: 'tickets', row: { ...data, status: 'OPEN', dueAt: slaDueAt(openedAt, priority), firstResponseAt: null, resolvedAt: null, loggedMinutes: 0 } });
    setRef('');
    setSummary('');
  };
  return (
    <Card title="Open a ticket">
      <form className="form" onSubmit={submit}>
        <div className="form-row">
          <Field label="Reference"><input value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} placeholder="TK_0042" required pattern="[A-Z0-9][A-Z0-9_\-]{0,31}" /></Field>
          <Field label="Priority"><select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></Field>
        </div>
        <Field label="Summary"><input value={summary} onChange={(e) => setSummary(e.target.value)} minLength={3} maxLength={140} required /></Field>
        <button className="primary">Open ticket</button>
      </form>
    </Card>
  );
}
