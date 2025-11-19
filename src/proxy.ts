import httpProxy from 'http-proxy';
import { URL } from 'url';
import type Registry from './registry';
import express, { Request, Response, NextFunction } from 'express';
import {rateLimiterMiddleware} from './rateLimiter';
import {authenticateJWT} from './auth';

export function createProxy(registry: Registry) {
  const app = express();
  
  const proxy = httpProxy.createProxyServer({});

  proxy.on('error', (err: any, req: any, res: any) => {
    console.error('Proxy error', err.message);
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Bad gateway', details: err.message }));
  });

  app.all('/api/:serviceName/*',authenticateJWT, rateLimiterMiddleware,  (req: any, res: any, next: any) => {
    
    const serviceName = req.params.serviceName;
    const service = registry.pick(serviceName);
    if (!service) {
      res.statusCode = 502;
      return res.end(JSON.stringify({ error: 'Service unavailable' }));
    }

    const originalPath = req.url!.replace(`/api/${serviceName}`, '') || '/';
    const target = new URL(service.baseURL);
    target.pathname = target.pathname.replace(/\/$/, '') + originalPath;

    // set req.url for proxy
    req.url = target.pathname + (target.search || '');
    proxy.web(req, res, { target: target.origin, changeOrigin: true, selfHandleResponse: false });
  });
  return app 
}