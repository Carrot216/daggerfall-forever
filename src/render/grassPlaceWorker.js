// @ts-check
// The grass worker: cells placed off the page's thread for grassPlaceClient.js, by grassPlaceJob.js's law.
import { serveJobs } from '../systems/threads/jobServer.js';
import { createGrassPlaceServer } from './grassPlaceJob.js';

serveJobs({ jobs: createGrassPlaceServer() });
