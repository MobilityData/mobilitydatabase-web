/**
 * @jest-environment node
 */
import { DuckDBInstance, type DuckDBConnection } from '@duckdb/node-api';
import {
  type CalendarRawViews,
  activeDatesTableSql,
  serviceDatesTableSql,
  servicesTableSql,
} from './calendar-derive';
import { CALENDAR_FIELDS } from './calendar-rows';

/**
 * Raw tables over two weeks, Mon 1 to Sun 14 June 2026, shaped like the
 * build writes them (unchanged rows compact: b_ NULL where equal):
 *
 *   WK    modified: Mon–Sat → Mon–Fri, "no service" exception on Wed 3 added
 *   EXT   modified: Mon–Fri, period 1–7 → 1–14
 *   RED   modified: "no service" exception added on Sun 7, a day it never ran
 *   CAL   modified: by exception only (Tue 2) → calendar.txt Tuesdays added
 *   SAT   added (Saturdays); XMAS added (Wed 10 only, by exception)
 *   OLD   deleted (Mon–Fri)
 *   SAME  unchanged, with an unchanged "no service" exception on Fri 5
 */

const sql = (v: string | null): string =>
  v == null ? 'NULL' : `'${v.replace(/'/g, "''")}'`;

function cal(days: string, start = '20260601', end = '20260614'): string[] {
  return [...days.split(''), start, end];
}

const V: CalendarRawViews = {
  calendar: 'raw_calendar',
  dates: 'raw_dates',
  trips: 'raw_trips',
};

let db: DuckDBInstance;
let con: DuckDBConnection;

const read = async (q: string): Promise<Array<Record<string, unknown>>> =>
  (await con.runAndReadAll(q)).getRowObjectsJS();

beforeAll(async () => {
  db = await DuckDBInstance.create(':memory:');
  con = await db.connect();
  const fields = CALENDAR_FIELDS.flatMap((f) => [`b_${f}`, `n_${f}`]);
  await con.run(`CREATE TABLE raw_calendar (action VARCHAR, key VARCHAR,
    ${fields.map((c) => `${c} VARCHAR`).join(', ')})`);
  const calRow = (
    action: string,
    id: string,
    b: string[] | null,
    n: string[] | null,
  ): string =>
    `(${sql(action)}, ${sql(id)}, ${CALENDAR_FIELDS.map(
      (_, i) => `${sql(b?.[i] ?? null)}, ${sql(n?.[i] ?? null)}`,
    ).join(', ')})`;
  await con.run(`INSERT INTO raw_calendar VALUES
    ${calRow('modified', 'WK', cal('1111110'), cal('1111100'))},
    ${calRow('modified', 'EXT', cal('1111100', '20260601', '20260607'), cal('1111100'))},
    ${calRow('unchanged', 'RED', null, cal('1111100'))},
    ${calRow('added', 'CAL', null, cal('0100000'))},
    ${calRow('added', 'SAT', null, cal('0000010'))},
    ${calRow('deleted', 'OLD', cal('1111100'), null)},
    ${calRow('unchanged', 'SAME', null, cal('1111100'))}`);

  await con.run(`CREATE TABLE raw_dates (action VARCHAR, key VARCHAR,
    b_date VARCHAR, n_date VARCHAR, b_exception_type VARCHAR, n_exception_type VARCHAR)`);
  await con.run(`INSERT INTO raw_dates VALUES
    ('added', 'WK', NULL, '20260603', NULL, '2'),
    ('added', 'RED', NULL, '20260607', NULL, '2'),
    ('unchanged', 'CAL', NULL, '20260602', NULL, '1'),
    ('added', 'XMAS', NULL, '20260610', NULL, '1'),
    ('unchanged', 'SAME', NULL, '20260605', NULL, '2')`);

  await con.run(`CREATE TABLE raw_trips (action VARCHAR, b_service_id VARCHAR,
    n_service_id VARCHAR, b_route_id VARCHAR, n_route_id VARCHAR)`);
  await con.run(`INSERT INTO raw_trips VALUES
    ('unchanged', NULL, 'WK', NULL, 'R1'),
    ('modified', 'WK', 'WK', 'R1', 'R2'),
    ('id_only', NULL, 'EXT', NULL, 'R3'),
    ('added', NULL, 'SAT', NULL, 'R2'),
    ('deleted', 'OLD', NULL, 'R1', NULL)`);

  await con.run(activeDatesTableSql(V, 'active'));
  await con.run(servicesTableSql(V, 'active', 'services'));
  await con.run(serviceDatesTableSql(V, 'active', 'days'));
});

afterAll(() => {
  con.closeSync();
  db.closeSync();
});

describe('services derived from the raw tables', () => {
  it('gives each service its status, routes, trips and active days', async () => {
    const rows = await read(`SELECT service_id, status,
        route_ids_base::VARCHAR AS rb, route_ids_new::VARCHAR AS rn, trips_base, trips_new,
        active_days_base, active_days_new, first_date_base, last_date_base,
        first_date_new, last_date_new, gained, lost
      FROM services ORDER BY service_id`);
    const row = (
      service_id: string,
      status: string,
      [rb, rn]: [string, string],
      [trips_base, trips_new]: [number, number],
      [active_days_base, active_days_new]: [number | null, number | null],
      [first_date_base, last_date_base]: [string | null, string | null],
      [first_date_new, last_date_new]: [string | null, string | null],
      [gained, lost]: [number, number],
    ): Record<string, unknown> => ({
      service_id,
      status,
      rb,
      rn,
      trips_base,
      trips_new,
      active_days_base,
      active_days_new,
      first_date_base,
      last_date_base,
      first_date_new,
      last_date_new,
      gained,
      lost,
    });
    const D = (d: number): string => `202606${String(d).padStart(2, '0')}`;
    // prettier-ignore
    expect(rows).toEqual([
      row('CAL', 'modified', ['[]', '[]'], [0, 0], [1, 2], [D(2), D(2)], [D(2), D(9)], [1, 0]),
      row('EXT', 'modified', ['[R3]', '[R3]'], [1, 1], [5, 10], [D(1), D(5)], [D(1), D(12)], [5, 0]),
      row('OLD', 'deleted', ['[R1]', '[]'], [1, 0], [10, null], [D(1), D(12)], [null, null], [0, 0]),
      row('RED', 'modified', ['[]', '[]'], [0, 0], [10, 10], [D(1), D(12)], [D(1), D(12)], [0, 0]),
      row('SAME', 'unchanged', ['[]', '[]'], [0, 0], [9, 9], [D(1), D(12)], [D(1), D(12)], [0, 0]),
      row('SAT', 'added', ['[]', '[R2]'], [0, 1], [null, 2], [null, null], [D(6), D(13)], [0, 0]),
      row('WK', 'modified', ['[R1]', '[R1, R2]'], [2, 2], [12, 9], [D(1), D(13)], [D(1), D(12)], [0, 3]),
      row('XMAS', 'added', ['[]', '[]'], [0, 0], [null, 1], [null, null], [D(10), D(10)], [0, 0]),
    ]);
  });

  it('lists every service-day change with the reason a kept service changed', async () => {
    const rows = await read(
      `SELECT date, service_id, change, reason_code FROM days`,
    );
    const D = (d: number): string => `202606${String(d).padStart(2, '0')}`;
    const old = (d: number): Record<string, unknown> => ({
      date: D(d),
      service_id: 'OLD',
      change: 'removed',
      reason_code: null,
    });
    const ext = (d: number): Record<string, unknown> => ({
      date: D(d),
      service_id: 'EXT',
      change: 'gained',
      reason_code: 'period_extended',
    });
    const wk = (d: number, reason_code: string): Record<string, unknown> => ({
      date: D(d),
      service_id: 'WK',
      change: 'lost',
      reason_code,
    });
    const added = (d: number, service_id: string): Record<string, unknown> => ({
      date: D(d),
      service_id,
      change: 'added',
      reason_code: null,
    });
    expect(rows).toEqual([
      old(1),
      old(2),
      old(3),
      wk(3, 'exception_added'),
      old(4),
      old(5),
      added(6, 'SAT'),
      wk(6, 'weekday_removed'),
      {
        date: D(7),
        service_id: 'RED',
        change: 'exception_only',
        reason_code: 'exception_added',
      },
      ext(8),
      old(8),
      {
        date: D(9),
        service_id: 'CAL',
        change: 'gained',
        reason_code: 'calendar_added',
      },
      ext(9),
      old(9),
      ext(10),
      old(10),
      added(10, 'XMAS'),
      ext(11),
      old(11),
      ext(12),
      old(12),
      added(13, 'SAT'),
      wk(13, 'weekday_removed'),
    ]);
  });

  it('derives empty tables when the feeds have no calendar files', async () => {
    const none: CalendarRawViews = { calendar: null, dates: null, trips: null };
    await con.run(activeDatesTableSql(none, 'active_none'));
    await con.run(servicesTableSql(none, 'active_none', 'services_none'));
    await con.run(serviceDatesTableSql(none, 'active_none', 'days_none'));
    expect(
      await read(`SELECT (SELECT count(*) FROM services_none)::INTEGER AS s,
        (SELECT count(*) FROM days_none)::INTEGER AS d`),
    ).toEqual([{ s: 0, d: 0 }]);
  });

  it('rejects view names that are not identifiers', () => {
    expect(() =>
      activeDatesTableSql({ ...V, calendar: 'x; DROP TABLE y' }, 'a'),
    ).toThrow('Bad view');
  });
});
