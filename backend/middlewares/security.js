// HTTP hardening: security headers, CORS, client IP and JSON error responses.
import cors from 'cors';

// Content Security Policy for the built React app: scripts and API calls are
// same-origin; Google Fonts supplies the stylesheet and font files; React sets
// some inline style attributes, so styles allow 'unsafe-inline' (scripts never
// do). frame-ancestors lets Hugging Face embed the demo.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self' https://huggingface.co",
].join('; ');

export const securityHeaders = (req, res, next) => {
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  next();
};

// The website is served from the same origin as the API, so no cross-origin
// access is needed. Extra origins can be allowed with CORS_ORIGIN (comma list);
// in development the Vite dev server (http://localhost:5173) is allowed too.
// Auth uses a bearer token, not cookies, so credentials are never allowed.
export const allowedOrigins = (env = process.env) => [
  ...(env.NODE_ENV === 'development' ? ['http://localhost:5173'] : []),
  ...String(env.CORS_ORIGIN || '').split(',').map((o) => o.trim()).filter(Boolean),
];

export const corsPolicy = (env = process.env) => {
  const origins = allowedOrigins(env);
  return cors({ origin: (origin, done) => done(null, Boolean(origin) && origins.includes(origin)), credentials: false });
};

// Client IP for rate limits. Behind a reverse proxy the nearest proxy appends
// the address it saw to X-Forwarded-For, so the LAST entry is the one a client
// cannot forge (earlier entries can be anything the client sent).
export const clientIp = (req) => {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  return forwarded.length ? forwarded[forwarded.length - 1] : req.ip || req.socket?.remoteAddress || 'unknown';
};

// Body-parser errors and anything unexpected become JSON, never HTML or a stack trace.
// eslint-disable-next-line no-unused-vars
export const jsonErrorHandler = (err, req, res, next) => {
  if (res.headersSent) return res.end();
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ success: false, error: 'Invalid JSON body' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ success: false, error: 'Request body too large' });
  if (err?.status >= 400 && err?.status < 500 && err?.expose) {
    return res.status(err.status).json({ success: false, error: 'Bad request' });
  }
  console.error('Unhandled error:', err?.message || err);
  return res.status(500).json({ success: false, error: 'Something went wrong. Please try again.' });
};
