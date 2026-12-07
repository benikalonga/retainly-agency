import type { Table } from 'dexie';
import type { Priority, TicketStatus } from '@retainly/shared';
import { BASE_STORES, BaseDb, type Pending } from './base';

export interface Retainer { id: string; monthlyMinutes: number; rolloverCapPct: number; overageRate: number; incrementMinutes: number; rolloverBalance: number; lastClosedMonth: string | null; startMonth: string; usedThisMonth: number; month: string }
export interface Ticket extends Pending { id: string; clientCode: string; ref: string; priority: Priority; summary: string; status: TicketStatus; openedAt: string; dueAt: string; firstResponseAt: string | null; resolvedAt: string | null; loggedMinutes: number }
export interface WorkLog extends Pending { id: string; ticketId: string; clientCode: string; staffCode?: string; minutes: number; billedMinutes?: number; workedOn: string; note: string }
export interface Statement { id: string; clientCode: string; month: string; rolloverIn: number; available: number; used: number; overageMinutes: number; overageAmount: number; rolloverOut: number; expired: number }

class RetainlyDb extends BaseDb {
  declare retainers: Table<Retainer, string>;
  declare tickets: Table<Ticket, string>;
  declare logs: Table<WorkLog, string>;
  declare statements: Table<Statement, string>;

  constructor() {
    super('retainly');
    this.version(1).stores({
      ...BASE_STORES,
      retainers: 'id',
      tickets: 'id, clientCode, status',
      logs: 'id, ticketId, clientCode, workedOn',
      statements: 'id, clientCode, month',
    });
  }
}

export const db = new RetainlyDb();

export const ENTITY_TABLES: Record<string, string> = {
  retainer: 'retainers',
  ticket: 'tickets',
  workLog: 'logs',
  statement: 'statements',
};

export const hours = (min: number) => `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
