import express from 'express';
import Registry from './registry';
import { createProxy } from './proxy';
import { authenticateJWT, AuthenticatedRequest } from './auth';
import RateLimiter from './rateLimiter';
import HealthChecker from './healthChecker';
import config from './config';

let Redis: any = null;
let redisClient: any = null;

if (config.useRedis) {
  Redis = require('ioredis');
  redisClient = new Redis(config.redisUrl);
}

const registry = new Registry(redisClient);
const rateLimiter = new RateLimiter(redisClient);

// IMPORTANT: createProxy() returns an *express app*, so we extend it.
const app = createProxy(registry);

const healthChecker = new HealthChecker(registry);

app.use(express.json());

/********************************************
 * 1. IP-BASED RATE LIMITING (applies to all)
 ********************************************/
app.use(async (req, res, next) => {
  try {
    // Force user = undefined so only IP is counted
    (req as AuthenticatedRequest).user = undefined;

    const result = await rateLimiter.isAllowed(req as AuthenticatedRequest);

    if (!result.allowed) {
      return res.status(429).json({ error: 'Too many requests', by: 'ip' });
    }

    next();
  } catch (err: any) {
    console.error('IP Rate Limiter Error:', err);
    return res.status(500).json({ error: 'IP rate limiter failure', details: err.message });
  }
});

/********************************************
 * 2. SERVICE REGISTRATION (before auth)
 ********************************************/
app.post('/register', async (req, res) => {
  try {
    const rec = await registry.register(req.body);
    return res.json(rec);
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

/********************************************
 * 3. LIST SERVICES
 ********************************************/
app.get('/services', (req, res) => {
  return res.json(registry.list());
});

/********************************************
 * 4. AUTHENTICATION (sets req.user)
 ********************************************/
//app.use(authenticateJWT);

/********************************************
 * 5. USER-BASED RATE LIMITING (after JWT)
 ********************************************/
/*
app.use(async (req: AuthenticatedRequest, res, next) => {
  try {
    const result = await rateLimiter.isAllowed(req);

    if (!result.allowed) {
      return res.status(429).json({ error: 'Too many requests', by: 'user' });
    }

    next();
  } catch (err: any) {
    console.error('User Rate Limiter Error:', err);
    return res.status(500).json({ error: 'User rate limiter failure', details: err.message });
  }
});
*/
/********************************************
 * 6. PROXY TO MICROSERVICES
 *
 * createProxy() already defines:
 *    app.all("/api/:serviceName/*", ...)
 *
 * so we DO NOT add proxy routes here.
 ********************************************/

/********************************************
 * 7. HEALTH CHECK
 ********************************************/
//app.get('/health', (req, res) => res.json({ status: 'ok' }));

/********************************************
 * 8. START SERVER
 ********************************************/
const server = app.listen(config.port, () => {
  console.log(`API Gateway listening on ${config.port}`);
  healthChecker.start();
});

/********************************************
 * 9. GRACEFUL SHUTDOWN
 ********************************************/
process.on('SIGINT', () => {
  console.log('Shutting down...');
  healthChecker.stop();
  server.close(() => process.exit(0));
});
