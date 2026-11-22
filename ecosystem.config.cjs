const { join } = require('path');

// a log per game (api-<game>.log); api.log with every game in one process
const logFile = join(
  __dirname,
  'logs',
  process.env.GAME ? `api-${process.env.GAME}.log` : 'api.log',
);
// WORKER_ENABLED="false" leaves the collection to GET /api/v1/<game>/ingestion/run,
// called by an external scheduler
const workerEnabled = process.env.WORKER_ENABLED !== 'false';

module.exports = {
  apps: [
    {
      name: 'node-backend',
      script: 'dist/main.js',
      cwd: __dirname,
      // number of processes; 'max' runs one per CPU core
      instances: process.env.PM2_INSTANCES || 1,
      exec_mode: 'cluster',
      max_memory_restart: '512M',
      // time for the app to finish in-flight requests on stop/reload before
      // PM2 kills it (the default is 1.6s)
      kill_timeout: 10000,
      error_file: logFile,
      out_file: logFile,
      merge_logs: true,
      env: {
        NODE_ENV: 'production',
        TZ: 'America/Sao_Paulo',
      },
    },
    // collects the matches: always a single process (fork), so the jobs do
    // not run twice
    workerEnabled && {
      name: 'worker',
      script: 'dist/worker.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '512M',
      kill_timeout: 10000,
      error_file: logFile,
      out_file: logFile,
      merge_logs: true,
      env: {
        NODE_ENV: 'production',
        TZ: 'America/Sao_Paulo',
      },
    },
  ].filter(Boolean),
};
