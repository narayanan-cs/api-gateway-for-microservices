import dotenv from 'dotenv';
dotenv.config();

export default {
  port: Number(process.env.PORT || 3000),
  jwtSecret: process.env.GATEWAY_SECRET || 'change_me',
  useRedis: (process.env.USE_REDIS || 'false').toLowerCase() === 'true',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  rateLimit: {
    windowSeconds: Number(process.env.RATE_LIMIT_WINDOW_SECONDS || 60),
    ip: Number(process.env.RATE_LIMIT_IP || 100),
    user: Number(process.env.RATE_LIMIT_USER || 1000)
  },
  health: {
    intervalMs: Number(process.env.HEALTH_CHECK_INTERVAL_MS || 15000),
    failThreshold: Number(process.env.HEALTH_FAIL_THRESHOLD || 3),
    timeoutMs: Number(process.env.HEALTH_TIMEOUT_MS || 4000)
  }
} as const;