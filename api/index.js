// Vercel entry: every /api/* request (and /healthz) runs the same handler as the Node server.
export { handler as default } from '../server.mjs';
export const config = { maxDuration: 60 };
