// @ts-check
// The snowpack's worker: snowpackJobs.js's handlers on a module Worker's thread (snowpackThread.js is the page's side).
import { serveJobs } from '../threads/jobServer.js';
import { createSnowpackJobs } from './snowpackJobs.js';

serveJobs(createSnowpackJobs());
