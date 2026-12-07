# hf-space branch

This branch is what the live demo runs. It is `main` plus a prebuilt
`frontend/dist` for hosting under the `/aria/` path
(`VITE_BASE_URL=/aria/api/v1 npm run build -- --base=/aria/`).

The host downloads this branch, runs `npm install --omit=dev` in `backend/`
and starts `node server.js` with `PORT`, `NODE_ENV=production`, `PG_URL`,
`JWT_SECRET` and `GEMINI_API_KEY` set. A reverse proxy forwards `/aria/*` to
it with the prefix stripped; the server serves both the API and `frontend/dist`.
The proxy should stream responses (Server-Sent Events) rather than buffer them.

To refresh after changes on `main`: merge `main`, rebuild `frontend/dist` with
the command above, and commit it (`git add -f frontend/dist`).
