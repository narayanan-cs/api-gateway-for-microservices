import  { Redis } from 'ioredis';
import config from './config';
import { AuthenticatedRequest } from './auth';

interface MemoryEntry { 
  resetAt: number; 
  count: number; 
  blockedUntil?: number; 
  blockLevel?: number;
}
export default class RateLimiter {
  private redis?: Redis | null;
  private window: number;
  private ipLimit: number;
  private userLimit: number;
  private memory: Map<string, MemoryEntry> = new Map();

  constructor(redisClient?: Redis | null) {
    this.redis = redisClient;
    this.window = config.rateLimit.windowSeconds;
    this.ipLimit = config.rateLimit.ip;
    this.userLimit = config.rateLimit.user;
  }

  private nowWindow(): number {
    return Math.floor(Date.now() / 1000 / this.window);
  }

  private async incrRedis(key: string): Promise<number> {
    if (!this.redis) return 0;
    const ttl = this.window;
    const multi = this.redis.multi();
    multi.incr(key);
    multi.expire(key, ttl);
    const results = await multi.exec();
    if (!results) return 0;
    const count = results[0][1] as number;
    return Number(count);
  }

  private incrMemory(key: string): number {
    const now = Date.now();
    const entry = this.memory.get(key) ?? { resetAt: now + this.window * 1000, count: 0 };
    if (now > entry.resetAt) {
      entry.count = 0;
      entry.resetAt = now + this.window * 1000;
    }
    entry.count += 1;
    this.memory.set(key, entry);
    return entry.count;
  }

  async isAllowed(req: AuthenticatedRequest): Promise<{ allowed: boolean; reason?: string }> {
    const now = Date.now();
  const ip = req.ip || req.socket?.remoteAddress || req.connection?.remoteAddress || 'unknown';
  const ipKey = `ip:${ip}:${this.nowWindow()}`;

  // Get or initialize entry
  const entry: MemoryEntry = this.memory.get(ipKey) ?? { resetAt: now + this.window * 1000, count: 0, blockLevel: 0 };

  // Check dynamic block
  if (entry.blockedUntil && now < entry.blockedUntil) {
    return { allowed: false, reason: 'ip_blocked' };
  }
// Increment request count
  let ipCount = 0;
  if (this.redis) ipCount = await this.incrRedis(ipKey);
  else ipCount = this.incrMemory(ipKey);

  // If limit exceeded, apply increasing block
  if (ipCount > this.ipLimit) {
    entry.blockLevel = (entry.blockLevel || 0) + 1;
    const blockTime = Math.min(60000 * 2 ** (entry.blockLevel - 1), 15 * 60 * 1000); // max 15 min
    entry.blockedUntil = now + blockTime;
    this.memory.set(ipKey, entry);
    return { allowed: false, reason: 'ip_blocked' };
  }

  this.memory.set(ipKey, entry);
 // Repeat for user

  if (req.user && (req.user.sub || req.user.jti || req.user.id)) {

    const userId = req.user.sub ?? req.user.jti ?? req.user.id;
    const userKey = `user:${userId}:${this.nowWindow()}`;
    const userEntry: MemoryEntry = this.memory.get(userKey) ?? { resetAt: now + this.window * 1000, count: 0, blockLevel: 0 };

    if (userEntry.blockedUntil && now < userEntry.blockedUntil) {
      return { allowed: false, reason: 'user_blocked' };
    }

    let uCount = 0;
    if (this.redis) uCount = await this.incrRedis(userKey);
    else uCount = this.incrMemory(userKey);

    if (uCount > this.userLimit) {
      userEntry.blockLevel = (userEntry.blockLevel || 0) + 1;
      const blockTime = Math.min(60000 * 2 ** (userEntry.blockLevel - 1), 15 * 60 * 1000);
      userEntry.blockedUntil = now + blockTime;
      this.memory.set(userKey, userEntry);
      return { allowed: false, reason: 'user_blocked' };
    }

    this.memory.set(userKey, userEntry);
  }
return { allowed: true };
}
}

let redisClient: Redis|null
if (config.useRedis) {

  redisClient = new Redis(config.redisUrl);
} else{
  redisClient = null
}


const limiter = new RateLimiter(redisClient);

// THIS is what Express needs
export const rateLimiterMiddleware = async (req: any, res: any, next: any) => {
  const result = await limiter.isAllowed(req);  // PASS THE REQ + AWAIT IT
  
  if (!result.allowed) {

    return res.status(429).json({
      error: "Too many requests",
      by: result.reason
    });
  }

  next();
};
