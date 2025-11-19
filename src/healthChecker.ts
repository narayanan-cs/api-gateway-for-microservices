import axios from 'axios';
import config from './config';
import type Registry from './registry';
import type { ServiceRecord } from './types';

export default class HealthChecker {
  private registry: Registry;
  private interval: number;
  private failThreshold: number;
  private timer: NodeJS.Timeout | null = null;

  constructor(registry: Registry) {
    this.registry = registry;
    this.interval = config.health.intervalMs;
    this.failThreshold = config.health.failThreshold;
  }

  start() {
    if (this.timer) return;
    console.log('HealthChecker started');
    // Run immediately, then periodically
    this.checkAll().catch(err =>
      console.error('HealthChecker initial run error', err)
    );

    this.timer = setInterval(() => {
      this.checkAll().catch(err =>
        console.error('HealthChecker run error', err)
      );
    }, this.interval);
  }

  stop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  private async checkAll() {
    const services:ServiceRecord[] = this.registry.list();
    const checks = services.map(svc => this.checkService(svc));
    await Promise.all(checks);
  }

  private async checkService(service: ServiceRecord) {
    try {
      const url = service.healthCheckURL;
      if (!url) {
        console.warn(`[HealthChecker] No health check URL for service '${service.serviceName}'`);
        return;
      }
    

    
      const response = await axios.get(url, {
        timeout: config.health.timeoutMs,
        validateStatus: () => true
      });

      if (response.status >= 200 && response.status < 300) {
        // Successful health check → reset failures
        service.failCount = 0;
        return;
      }

      // Non-2xx HTTP failure
      this.handleFailure(service, `HTTP ${response.status}`);
    } catch (err: any) {
      this.handleFailure(service, err.message || 'Unknown error');
    }
  }

  private handleFailure(service: ServiceRecord, reason: string) {
    service.failCount += 1;

    console.warn(
      `[HealthChecker] Service "${service.serviceName}" failed (${service.failCount}/${this.failThreshold}). Reason: ${reason}`
    );

    if (service.failCount >= this.failThreshold) {
      console.error(
        `[HealthChecker] Deregistering service "${service.serviceName}" due to repeated failures.`
      );
      this.registry.deregister(service.serviceName,service.id);
    }
  }
}
