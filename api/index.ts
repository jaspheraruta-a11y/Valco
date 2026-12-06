import express, { type NextFunction, type Request, type Response } from 'express';
import apiRouter from '../src/server/api.ts';

/**
 * Vercel serverless entry point for the VALCO API.
 *
 * `vercel.json` rewrites every `/api/*` request to this function while keeping the
 * original request path, so the same Express router used by `server.ts` works here.
 */
const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Mount Supabase-backed API routes
app.use('/api', apiRouter);

// Keep error responses JSON, matching the long-running server in server.ts
app.use(
  (
    err: Error,
    _req: Request,
    res: Response,
    _next: NextFunction,
  ) => {
    console.error('Unhandled server error:', err);
    res.status(400).json({ error: err.message || 'Request could not be processed.' });
  },
);

export default app;
