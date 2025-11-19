import { v4 as uuidv4 } from 'uuid';
import type { Redis } from 'ioredis';
import type { ServiceRecord } from './types';

export default class Registry {
  private services: Map<string, Map<string, ServiceRecord>> = new Map();
  private redis?: Redis | null;

  constructor(redisClient?: Redis | null) {
    this.redis = redisClient;
  }

  async register(payload: { serviceName: string; baseURL: string; healthCheckURL?: string; meta?: Record<string, any> }): Promise<ServiceRecord> {
    const { serviceName, baseURL, healthCheckURL, meta } = payload;
    if (!serviceName || !baseURL) throw new Error('serviceName and baseURL required');
    const id = uuidv4();
    const rec: ServiceRecord = { id, serviceName, baseURL, healthCheckURL, meta: meta ?? {}, lastSeen: Date.now(), failCount: 0 };
    if (!this.services.has(serviceName)) this.services.set(serviceName, new Map());
    this.services.get(serviceName)!.set(id, rec);
    if (this.redis) await this.redis.hset(`gateway:services:${serviceName}`, id, JSON.stringify(rec));
    console.log(`Service registered: ${serviceName} (${id})`);
    return rec;
  }

  async deregister(serviceName: string, id: string): Promise<boolean> {
    const bucket = this.services.get(serviceName);
    if (!bucket) return false;
    const deleted = bucket.delete(id);
    if (bucket.size === 0) this.services.delete(serviceName);
    if (this.redis) await this.redis.hdel(`gateway:services:${serviceName}`, id);
    return deleted;
  }

  list(serviceName?: string): ServiceRecord[] {
    if (!serviceName) {
      return Array.from(this.services.values()).flatMap(m => Array.from(m.values()));
    }
    const bucket = this.services.get(serviceName);
    return bucket ? Array.from(bucket.values()) : [];
  }

  pick(serviceName: string): ServiceRecord | null {
    const list = this.list(serviceName);
    if (!list || list.length === 0) return null;
    return list[Math.floor(Math.random() * list.length)];
  }

  async markFail(serviceName: string, id: string): Promise<number | undefined> {
    const bucket = this.services.get(serviceName);
    if (!bucket) return undefined;
    const rec = bucket.get(id);
    if (!rec) return undefined;
    rec.failCount = (rec.failCount || 0) + 1;
    if (this.redis) await this.redis.hset(`gateway:services:${serviceName}`, id, JSON.stringify(rec));
    return rec.failCount;
  }

  async markHealthy(serviceName: string, id: string): Promise<ServiceRecord | undefined> {
    const bucket = this.services.get(serviceName);
    if (!bucket) return undefined;
    const rec = bucket.get(id);
    if (!rec) return undefined;
    rec.failCount = 0;
    rec.lastSeen = Date.now();
    if (this.redis) await this.redis.hset(`gateway:services:${serviceName}`, id, JSON.stringify(rec));
    return rec;
  }
}