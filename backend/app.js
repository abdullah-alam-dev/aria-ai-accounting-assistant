// The Express application (no database connection or listening here, so tests
// can import it). server.js prepares the database and starts it.
import express from 'express';
import morgan from 'morgan';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import userRoutes from './routes/userRoutes.js';
import ariaRoutes from './routes/ariaRoutes.js';
import { securityHeaders, corsPolicy, jsonErrorHandler } from './middlewares/security.js';

export const createApp = ({ env = process.env, websiteDir } = {}) => {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false); // client IPs come from clientIp() (see middlewares/security.js)

  if (env.NODE_ENV !== 'test') app.use(morgan(env.NODE_ENV === 'production' ? 'tiny' : 'dev'));
  app.use(securityHeaders);
  app.use(corsPolicy(env));
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/aria', ariaRoutes);
  // Unknown API routes get a JSON 404 (not the website)
  app.use('/api', (req, res) => res.status(404).json({ success: false, error: 'Not found' }));

  // Website: when the frontend has been built (frontend/dist), serve it from this
  // same server so the browser talks to the API on the same origin; any other GET
  // falls back to index.html for client-side routing.
  const dir = websiteDir ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../frontend/dist');
  if (fs.existsSync(path.join(dir, 'index.html'))) {
    app.use(express.static(dir));
    app.use((req, res, next) => ((req.method === 'GET' || req.method === 'HEAD') ? res.sendFile(path.join(dir, 'index.html')) : next()));
  } else {
    app.get('/', (req, res) => res.send('Aria API is running'));
  }

  app.use((req, res) => res.status(404).json({ success: false, error: 'Not found' }));
  app.use(jsonErrorHandler);
  return app;
};
