export interface ServiceRecord {
  id: string;
  serviceName: string;
  baseURL: string;
  healthCheckURL?: string;
  meta?: Record<string, any>;
  lastSeen: number;
  failCount: number;
}