import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export function createAiLedger(path, clock = () => new Date()) {
  const db = new DatabaseSync(path);
  db.exec(`
    pragma busy_timeout = 5000;
    create table if not exists ai_reservations (
      id text primary key, owner text not null, month text not null, day text not null,
      amount integer not null check (amount >= 0), settled integer not null default 0
    );
    create index if not exists ai_reservations_period on ai_reservations(owner, month, day);
  `);
  const usage = db.prepare(`select coalesce(sum(amount), 0) as total,
    count(case when day = ? then 1 end) as requests from ai_reservations where owner = ? and month = ?`);
  const insert = db.prepare('insert into ai_reservations(id, owner, month, day, amount) values (?, ?, ?, ?, ?)');
  const settle = db.prepare('update ai_reservations set amount = ?, settled = 1 where id = ? and amount >= ? and settled = 0');
  return {
    reserve({ owner, month, maximum, limit, dailyLimit }) {
      if (!owner || ![maximum, limit, dailyLimit].every(value => Number.isSafeInteger(value) && value > 0)) return null;
      const day = clock().toISOString().slice(0, 10);
      if (day.slice(0, 7) !== month) return null;
      db.exec('begin immediate');
      try {
        const { total, requests } = usage.get(day, owner, month);
        let id = null;
        if (maximum <= limit - total && requests < dailyLimit) {
          id = randomUUID();
          insert.run(id, owner, month, day, maximum);
        }
        db.exec('commit');
        return id;
      } catch (error) {
        db.exec('rollback');
        throw error;
      }
    },
    settle(id, actual) {
      return Number.isSafeInteger(actual) && actual >= 0 && settle.run(actual, id, actual).changes === 1;
    },
    close: () => db.close(),
  };
}
