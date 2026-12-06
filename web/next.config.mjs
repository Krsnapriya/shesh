/** @type {import('next').NextConfig} */
// Production: a static export served by the Shesh server (server.mjs) next to the engine in /public.
// Development: `next dev` proxies the API and the engine files to a Shesh server on :3000.
import { fileURLToPath } from 'node:url'
const dev = process.env.NODE_ENV === 'development'
const root = fileURLToPath(new URL('.', import.meta.url))
const nextConfig = {
  output: dev ? undefined : 'export',
  images: { unoptimized: true },
  // A fixed build id keeps the build reproducible, so CI can tell when the copy committed in public/ is stale.
  generateBuildId: async () => 'shesh',
  turbopack: { root },
  outputFileTracingRoot: root,
  trailingSlash: false,
  ...(dev && {
    async rewrites() {
      return [
        { source: '/api/:path*', destination: 'http://localhost:3000/api/:path*' },
        { source: '/:file(conversation|meaninglock|reconcile|casefile|diagnose|speech-text|readback-i18n|fixture|breaker-core).js', destination: 'http://localhost:3000/:file.js' },
        { source: '/:img(sample-[a-z0-9-]+).png', destination: 'http://localhost:3000/:img.png' },
      ]
    },
  }),
}
export default nextConfig
