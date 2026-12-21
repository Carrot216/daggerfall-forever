// DFF LOOPBACK-ONLY LOCAL SERVICE BRIDGE FOR MODS
//
// Plain Node CommonJS (no Electron imports) so it can be unit-tested directly.
// Enforces:
// - Hardcoded IPv4 loopback host '127.0.0.1' (no DNS, no external hosts)
// - Unprivileged port range 1024..65535 explicitly declared in mod's manifest.localPorts
// - GET / POST only, no redirects, header allowlist, body & response size caps.

'use strict';

const http = require('node:http');

const LOOPBACK_HOST = '127.0.0.1';
const MIN_PORT = 1024;
const MAX_PORT = 65535;
const DEFAULT_TIMEOUT_MS = 10000;
const MAX_TIMEOUT_MS = 30000;
const MAX_REQUEST_BODY_BYTES = 2 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 25 * 1024 * 1024;
const ALLOWED_METHODS = new Set(['GET', 'POST']);
const ALLOWED_REQ_HEADERS = new Set(['content-type', 'accept']);

function normalizeLocalPorts(manifest) {
  const raw = manifest?.localPorts;
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const p of raw) {
    if (Number.isInteger(p) && p >= MIN_PORT && p <= MAX_PORT && !seen.has(p)) {
      seen.add(p);
      out.push(p);
    }
  }
  return out;
}

function validateLocalFetchRequest(req, allowedPorts) {
  if (!req || typeof req !== 'object') {
    return { ok: false, error: 'Invalid local fetch request.' };
  }
  const port = req.port;
  if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
    return { ok: false, error: `Invalid port: ${port}` };
  }
  if (!Array.isArray(allowedPorts) || !allowedPorts.includes(port)) {
    return { ok: false, error: `Port ${port} is not declared in manifest.localPorts.` };
  }

  const reqPath = req.path;
  if (
    typeof reqPath !== 'string' ||
    !reqPath.startsWith('/') ||
    reqPath.startsWith('//') ||
    /[\r\n\0]/.test(reqPath)
  ) {
    return { ok: false, error: 'Invalid request path.' };
  }
  const qIdx = reqPath.indexOf('?');
  const pathPart = qIdx >= 0 ? reqPath.slice(0, qIdx) : reqPath;
  if (pathPart.includes('://')) {
    return { ok: false, error: 'Invalid request path.' };
  }

  const method = String(req.method || 'GET').toUpperCase();
  if (!ALLOWED_METHODS.has(method)) {
    return { ok: false, error: `Unsupported HTTP method: ${method}` };
  }

  const filteredHeaders = {};
  if (req.headers && typeof req.headers === 'object') {
    for (const [k, v] of Object.entries(req.headers)) {
      const low = String(k).toLowerCase();
      if (!ALLOWED_REQ_HEADERS.has(low) || typeof v !== 'string' || /[\r\n\0]/.test(v)) continue;
      filteredHeaders[low] = v;
    }
  }

  let bodyBuf = null;
  if (req.body != null && method === 'POST') {
    if (typeof req.body === 'string') {
      bodyBuf = Buffer.from(req.body, 'utf8');
    } else if (req.body instanceof Uint8Array || Buffer.isBuffer(req.body)) {
      bodyBuf = Buffer.from(req.body.buffer, req.body.byteOffset, req.body.byteLength);
    } else if (req.body instanceof ArrayBuffer) {
      bodyBuf = Buffer.from(req.body);
    } else {
      return { ok: false, error: 'Invalid request body type.' };
    }
    if (bodyBuf.length > MAX_REQUEST_BODY_BYTES) {
      return { ok: false, error: 'Request body exceeds 2 MB limit.' };
    }
    filteredHeaders['content-length'] = String(bodyBuf.length);
  }

  const rawTimeout = Number(req.timeoutMs);
  const timeoutMs = Number.isFinite(rawTimeout)
    ? Math.max(500, Math.min(MAX_TIMEOUT_MS, Math.trunc(rawTimeout)))
    : DEFAULT_TIMEOUT_MS;

  return { ok: true, port, path: reqPath, method, headers: filteredHeaders, bodyBuf, timeoutMs };
}

function fetchLocalService(req, allowedPorts) {
  const v = validateLocalFetchRequest(req, allowedPorts);
  if (!v.ok) {
    return Promise.resolve({ ok: false, status: 0, contentType: '', bytes: new Uint8Array(0), error: v.error });
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    let clientReq;
    try {
      clientReq = http.request(
        {
          host: LOOPBACK_HOST,
          port: v.port,
          path: v.path,
          method: v.method,
          headers: v.headers,
          timeout: v.timeoutMs,
        },
        (res) => {
          const status = Number(res.statusCode) || 0;
          if (status >= 300 && status < 400) {
            res.resume();
            finish({
              ok: false,
              status,
              contentType: String(res.headers['content-type'] || ''),
              bytes: new Uint8Array(0),
              error: 'Redirects are disabled for local mod requests.',
            });
            return;
          }

          const chunks = [];
          let total = 0;

          res.on('data', (chunk) => {
            total += chunk.length;
            if (total > MAX_RESPONSE_BYTES) {
              clientReq.destroy(new Error('Response exceeds size limit.'));
              return;
            }
            chunks.push(chunk);
          });

          res.on('end', () => {
            const buf = Buffer.concat(chunks, total);
            const bytes = new Uint8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
            finish({
              ok: status >= 200 && status < 300,
              status,
              contentType: String(res.headers['content-type'] || ''),
              bytes,
              error: status >= 200 && status < 300 ? null : `HTTP ${status}`,
            });
          });

          res.on('error', (err) => {
            finish({ ok: false, status, contentType: '', bytes: new Uint8Array(0), error: err?.message ?? String(err) });
          });
        },
      );

      clientReq.on('timeout', () => {
        clientReq.destroy(new Error('Local service request timed out.'));
      });

      clientReq.on('error', (err) => {
        finish({ ok: false, status: 0, contentType: '', bytes: new Uint8Array(0), error: err?.message ?? String(err) });
      });

      if (v.bodyBuf && v.bodyBuf.length > 0) {
        clientReq.write(v.bodyBuf);
      }
      clientReq.end();
    } catch (err) {
      finish({ ok: false, status: 0, contentType: '', bytes: new Uint8Array(0), error: err?.message ?? String(err) });
    }
  });
}

function createModLocalFetcher(modsStorage) {
  return async function fetchForMod(req) {
    if (!req || typeof req !== 'object' || typeof req.modId !== 'string' || !req.modId.trim()) {
      return { ok: false, status: 0, contentType: '', bytes: new Uint8Array(0), error: 'Missing modId.' };
    }
    const mods = modsStorage?.listMods?.() || [];
    const mod = mods.find((m) => m && m.id === req.modId && !m.error);
    if (!mod) {
      return { ok: false, status: 0, contentType: '', bytes: new Uint8Array(0), error: `Mod '${req.modId}' not found.` };
    }
    const allowedPorts = normalizeLocalPorts(mod.manifest);
    return fetchLocalService(req, allowedPorts);
  };
}

module.exports = {
  LOOPBACK_HOST,
  MIN_PORT,
  MAX_PORT,
  MAX_RESPONSE_BYTES,
  normalizeLocalPorts,
  validateLocalFetchRequest,
  fetchLocalService,
  createModLocalFetcher,
};
