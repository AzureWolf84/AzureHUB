import { cronJobs } from 'convex/server';
import { internal } from './_generated/api.js';

const crons = cronJobs();
crons.interval('limpa envios vencidos', { hours: 1 }, internal.den.sweep, {});
export default crons;
