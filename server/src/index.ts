import 'dotenv/config';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { app, runtime } from './app';

const dist = resolve(process.cwd(), 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(resolve(dist, 'index.html')));
}
const port = Number(process.env.PORT || 3001);
const host = runtime.config.mode === 'accounts' ? '0.0.0.0' : '127.0.0.1';
app.listen(port, host, () => console.log(`Road to Pro (${runtime.config.mode}) listening on port ${port}`));
