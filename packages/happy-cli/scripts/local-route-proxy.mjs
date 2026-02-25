#!/usr/bin/env node

import http from 'node:http';
import process from 'node:process';
import { URL } from 'node:url';
import httpProxy from 'http-proxy';

function getArg(name) {
  const argv = process.argv.slice(2);
  const long = `--${name}`;
  const eq = argv.find((item) => item.startsWith(`${long}=`));
  if (eq) {
    return eq.slice(long.length + 1);
  }
  const idx = argv.indexOf(long);
  if (idx >= 0 && idx + 1 < argv.length) {
    return argv[idx + 1];
  }
  return undefined;
}

const target = getArg('target') || process.env.HAPPY_ROUTER_TARGET || 'http://118.196.100.121:3005';
const host = getArg('host') || process.env.HAPPY_ROUTER_HOST || '127.0.0.1';
const port = Number(getArg('port') || process.env.HAPPY_ROUTER_PORT || '3005');

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error(`[happy-router] Invalid port: ${port}`);
  process.exit(1);
}

let parsedTarget;
try {
  parsedTarget = new URL(target);
} catch (error) {
  console.error(`[happy-router] Invalid target URL: ${target}`);
  process.exit(1);
}

const proxy = httpProxy.createProxyServer({
  target: parsedTarget.origin,
  ws: true,
  changeOrigin: true,
  xfwd: true,
  secure: false,
});

proxy.on('error', (error, req, res) => {
  const method = req?.method || 'UNKNOWN';
  const url = req?.url || '/';
  console.error(`[happy-router] Proxy error for ${method} ${url}: ${error.message}`);

  if (res && typeof res.writeHead === 'function' && !res.headersSent) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Bad gateway', message: error.message }));
  }
});

const server = http.createServer((req, res) => {
  proxy.web(req, res);
});

server.on('upgrade', (req, socket, head) => {
  proxy.ws(req, socket, head);
});

server.on('listening', () => {
  console.log(`[happy-router] listening on http://${host}:${port}`);
  console.log(`[happy-router] forwarding to ${parsedTarget.origin}`);
});

server.on('error', (error) => {
  console.error(`[happy-router] Server error: ${error.message}`);
  process.exit(1);
});

function shutdown(signal) {
  console.log(`[happy-router] received ${signal}, shutting down`);
  server.close(() => {
    proxy.close(() => process.exit(0));
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

server.listen(port, host);
