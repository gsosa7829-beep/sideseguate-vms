/**
 * GLOBAL TECH CCTV — EZVIZ HTTPS Proxy Worker
 *
 * Bridges browser requests from Chrome 158+ (which rejects EZVIZ's legacy
 * GlobalSign Root CA - R3 chain on *.ezvizlife.com) through Cloudflare's
 * modern TLS certificate.
 *
 * Routes:
 *   GET  /health            -> Health check
 *   *    /api/*             -> https://iusopen.ezvizlife.com/api/*
 *   *    /open-api/*        -> https://open.ezvizlife.com/api/*
 *   GET  /hls?url=<encoded> -> Proxies https://*.ezvizlife.com(:4443)? HLS manifests & segments
 */

const ALLOWED_HLS_PORTS = new Set(['', '443', '4443']);

function buildCorsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, Range, X-Requested-With',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(),
    },
  });
}

function isAllowedEzvizHost(urlObj) {
  if (urlObj.protocol !== 'https:') return false;
  const host = urlObj.hostname.toLowerCase();
  if (host !== 'ezvizlife.com' && !host.endsWith('.ezvizlife.com')) return false;
  if (!ALLOWED_HLS_PORTS.has(urlObj.port)) return false;
  return true;
}

function rewriteHlsPlaylist(playlistText, baseUrl, workerOrigin) {
  const lines = playlistText.split(/\r?\n/);
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Rewrite URI="..." inside #EXT-X-KEY or #EXT-X-MAP tags
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, rawUri) => {
          try {
            const abs = new URL(rawUri, baseUrl);
            if (isAllowedEzvizHost(abs)) {
              return `URI="${workerOrigin}/hls?url=${encodeURIComponent(abs.toString())}"`;
            }
          } catch {
            // Keep original URI if unparseable
          }
          return `URI="${rawUri}"`;
        });
      }

      // Rewrite segment / child playlist URL line
      try {
        const abs = new URL(trimmed, baseUrl);
        if (isAllowedEzvizHost(abs)) {
          return `${workerOrigin}/hls?url=${encodeURIComponent(abs.toString())}`;
        }
      } catch {
        // Keep original line if unparseable
      }
      return line;
    })
    .join('\n');
}

async function forwardApi(request, targetUrl) {
  const headers = new Headers();
  const contentType = request.headers.get('Content-Type');
  if (contentType) headers.set('Content-Type', contentType);
  const accept = request.headers.get('Accept');
  if (accept) headers.set('Accept', accept);

  const method = request.method.toUpperCase();
  const init = {
    method,
    headers,
    redirect: 'follow',
  };

  if (method !== 'GET' && method !== 'HEAD') {
    init.body = request.body;
  }

  const upstream = await fetch(targetUrl, init);
  const outHeaders = new Headers();
  const upstreamCt = upstream.headers.get('Content-Type');
  if (upstreamCt) outHeaders.set('Content-Type', upstreamCt);
  outHeaders.set('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(buildCorsHeaders())) {
    outHeaders.set(k, v);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: outHeaders,
  });
}

async function handleHlsProxy(request, url) {
  const rawTarget = url.searchParams.get('url');
  if (!rawTarget) {
    return jsonResponse({ error: 'Missing url parameter' }, 400);
  }

  let targetUrl;
  try {
    targetUrl = new URL(rawTarget);
  } catch {
    return jsonResponse({ error: 'Invalid target URL' }, 400);
  }

  if (!isAllowedEzvizHost(targetUrl)) {
    return jsonResponse({ error: 'Host not allowed' }, 403);
  }

  const reqHeaders = new Headers();
  const range = request.headers.get('Range');
  if (range) reqHeaders.set('Range', range);

  const upstream = await fetch(targetUrl.toString(), {
    method: 'GET',
    headers: reqHeaders,
    redirect: 'follow',
  });

  const contentType = upstream.headers.get('Content-Type') || '';
  const isPlaylist =
    targetUrl.pathname.toLowerCase().endsWith('.m3u8') ||
    contentType.toLowerCase().includes('mpegurl');

  const outHeaders = new Headers();
  if (contentType) outHeaders.set('Content-Type', contentType);
  const contentRange = upstream.headers.get('Content-Range');
  if (contentRange) outHeaders.set('Content-Range', contentRange);
  outHeaders.set('Cache-Control', isPlaylist ? 'no-cache, no-store' : 'public, max-age=30');
  for (const [k, v] of Object.entries(buildCorsHeaders())) {
    outHeaders.set(k, v);
  }

  if (isPlaylist && upstream.ok) {
    const text = await upstream.text();
    const rewritten = rewriteHlsPlaylist(text, targetUrl.toString(), url.origin);
    return new Response(rewritten, {
      status: upstream.status,
      headers: outHeaders,
    });
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: outHeaders,
  });
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders() });
    }

    const url = new URL(request.url);
    const { pathname, search } = url;

    try {
      if (pathname === '/' || pathname === '/health') {
        return jsonResponse({
          ok: true,
          service: 'global-tech-ezviz-proxy',
          upstream: 'iusopen.ezvizlife.com',
        });
      }

      if (pathname.startsWith('/api/')) {
        return await forwardApi(request, `https://iusopen.ezvizlife.com${pathname}${search}`);
      }

      if (pathname.startsWith('/open-api/')) {
        const stripped = pathname.replace(/^\/open-api/, '/api');
        return await forwardApi(request, `https://open.ezvizlife.com${stripped}${search}`);
      }

      if (pathname === '/hls') {
        return await handleHlsProxy(request, url);
      }

      return jsonResponse({ error: 'Not Found' }, 404);
    } catch (err) {
      console.error(JSON.stringify({ level: 'error', pathname, message: String(err) }));
      return jsonResponse({ error: 'Upstream gateway error', detail: String(err) }, 502);
    }
  },
};
