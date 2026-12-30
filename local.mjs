import { randomBytes } from 'node:crypto'

if (process.env.NODE_ENV === 'production' || process.env.RENDER) {
  throw new Error('Use npm start with configured JWT secrets in production')
}
for (const key of ['JWT_SECRET', 'JWT_REFRESH_SECRET']) {
  process.env[key] ||= randomBytes(32).toString('hex')
}
process.env.BIND_HOST = '127.0.0.1'
process.env.DEFAULT_ADMIN_SEED = 'false'
await import('./backend/dist/server.js')
