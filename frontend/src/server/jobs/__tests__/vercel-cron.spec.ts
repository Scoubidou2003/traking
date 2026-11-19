import { readFileSync } from 'fs';
import { resolve } from 'path';
import { toVercelSchedule } from '../../core/cron';
import { listJobs } from '../index';

/** vercel.json must schedule exactly the backend's jobs, on their schedules. */
it('vercel.json declares every job with its schedule', () => {
  const vercel = JSON.parse(readFileSync(resolve(__dirname, '../../../../vercel.json'), 'utf8')) as {
    crons: { path: string; schedule: string }[];
  };
  const expected = listJobs()
    .map(j => ({ path: `/api/cron/${j.name}`, schedule: toVercelSchedule(j.expression) }))
    .sort((a, b) => a.path.localeCompare(b.path));
  const declared = [...vercel.crons].sort((a, b) => a.path.localeCompare(b.path));
  expect(declared).toEqual(expected);
});
