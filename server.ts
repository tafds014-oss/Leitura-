import express from 'express';
import http from 'http';
import path from 'path';
import dns from 'dns/promises';
import net from 'net';
import { WebSocketServer, WebSocket } from 'ws';
import * as cheerio from 'cheerio';
import dotenv from 'dotenv';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// =====================================================
// SSRF & URL Validation Helpers
// =====================================================
function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(lower.replace('::ffff:', ''));
    }
    return false;
  }
  return true;
}

async function validateExternalUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Apenas URLs HTTP e HTTPS são permitidas.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === '0.0.0.0'
  ) {
    throw new Error('Endereço interno não permitido.');
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error('Endereço IP privado não permitido.');
    }
  } else {
    const lookedUp = await dns.lookup(hostname, { all: true });
    if (!lookedUp.length) {
      throw new Error('Domínio não encontrado.');
    }
    for (const entry of lookedUp) {
      if (isPrivateOrBlockedIp(entry.address)) {
        throw new Error('Domínio resolve para endereço privado.');
      }
    }
  }
  return parsed;
}

// =====================================================
// Manga Chapter Image Extraction Engine
// =====================================================
const NOISE_URL_RE = /(?:^|[/._-])(logo|avatar|icon|favicon|banner|ads|advert|sponsor|discord|patreon|paypal|ko-fi|kofi|badge|emoji|spinner|loading|placeholder|1x1|pixel|gravatar|themesia|wp-content\/themes|assets\/images\/site)(?:[/._-]|$)/i;
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|avif|gif)(\?.*)?$/i;

function normalizeImageUrl(raw: string, baseUrl: string): string | null {
  const cleaned = raw.trim().replace(/\\u002F/gi, '/').replace(/\\\//g, '/');
  if (!cleaned || cleaned.startsWith('data:image/svg') || cleaned.startsWith('javascript:')) return null;
  try {
    const resolved = new URL(cleaned, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
    if (NOISE_URL_RE.test(resolved.href)) return null;
    return resolved.href;
  } catch {
    return null;
  }
}

function collectImagesFromJson(node: unknown, baseUrl: string, out: Set<string>, depth = 0): void {
  if (depth > 8 || node == null) return;
  if (typeof node === 'string') {
    if (IMAGE_EXT_RE.test(node) || /\/(chapter|manga|manhwa|page|uploads|media|cdn|images)\//i.test(node)) {
      const normalized = normalizeImageUrl(node, baseUrl);
      if (normalized && (IMAGE_EXT_RE.test(normalized) || normalized.includes('/image'))) {
        out.add(normalized);
      }
    }
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectImagesFromJson(item, baseUrl, out, depth + 1);
    return;
  }
  if (typeof node === 'object') {
    for (const val of Object.values(node as Record<string, unknown>)) {
      collectImagesFromJson(val, baseUrl, out, depth + 1);
    }
  }
}

function extractImagesFromHtml(html: string, baseUrl: string): { images: string[]; title: string } {
  const $ = cheerio.load(html);
  const title = ($('title').first().text() || $('h1').first().text() || 'Capítulo').trim().slice(0, 120);
  const found = new Set<string>();

  const readerSelectors = [
    '.reading-content img',
    '.page-break img',
    '#readerarea img',
    '.reader-area img',
    '.chapter-content img',
    '.container-chapter-reader img',
    '.chapter-images img',
    '.reader img',
    '#reader img',
    'img.wp-manga-chapter-img',
    '[data-page] img',
    'article img',
    'main img'
  ];

  const extractImgElement = ($img: ReturnType<typeof $>) => {
    const candidates = [
      $img.attr('data-src'),
      $img.attr('data-lazy-src'),
      $img.attr('data-original'),
      $img.attr('data-cfsrc'),
      $img.attr('data-url'),
      $img.attr('src')
    ];
    const srcset = $img.attr('srcset');
    if (srcset) {
      const parts = srcset.split(',').map((s) => s.trim().split(/\s+/)[0]).filter(Boolean);
      if (parts.length) candidates.unshift(parts[parts.length - 1]);
    }
    for (const candidate of candidates) {
      if (!candidate || candidate.startsWith('data:image/gif;base64,R0lGOD')) continue;
      const norm = normalizeImageUrl(candidate, baseUrl);
      if (norm) {
        found.add(norm);
        break;
      }
    }
  };

  for (const selector of readerSelectors) {
    $(selector).each((_, el) => extractImgElement($(el)));
    if (found.size >= 3) break;
  }

  // Fallback: scan all <img> if dedicated reader containers yielded < 2 images
  if (found.size < 2) {
    $('img').each((_, el) => {
      const $img = $(el);
      const w = Number($img.attr('width') || 0);
      const h = Number($img.attr('height') || 0);
      if ((w > 0 && w < 120) || (h > 0 && h < 120)) return;
      extractImgElement($img);
    });
  }

  // Extract from __NEXT_DATA__ or inline scripts (ts_reader, pages, chapter_images)
  const nextData = $('#__NEXT_DATA__').html();
  if (nextData) {
    try {
      collectImagesFromJson(JSON.parse(nextData), baseUrl, found);
    } catch {
      // ignore invalid JSON
    }
  }

  $('script').each((_, el) => {
    const scriptText = $(el).html() || '';
    if (!scriptText || scriptText.length > 350000) return;

    // Match ts_reader.run({...})
    const tsMatch = scriptText.match(/ts_reader\.run\((\{[\s\S]*?\})\)/);
    if (tsMatch) {
      try {
        collectImagesFromJson(JSON.parse(tsMatch[1]), baseUrl, found);
      } catch {
        // ignore
      }
    }

    // Match URL arrays inside scripts
    const urlMatches = scriptText.match(/https?:\\?\/\\?\/[^"'\s<>]+\.(?:jpe?g|png|webp|avif)(?:\?[^"'\s<>]*)?/gi);
    if (urlMatches) {
      for (const raw of urlMatches) {
        const norm = normalizeImageUrl(raw, baseUrl);
        if (norm) found.add(norm);
      }
    }
  });

  // Also check <noscript> fallback images inside reader blocks
  $('noscript').each((_, el) => {
    const inner = $(el).html() || '';
    if (inner.includes('<img')) {
      const sub$ = cheerio.load(inner);
      sub$('img').each((__, imgEl) => {
        const src = sub$(imgEl).attr('src') || sub$(imgEl).attr('data-src');
        if (src) {
          const norm = normalizeImageUrl(src, baseUrl);
          if (norm) found.add(norm);
        }
      });
    }
  });

  return { images: Array.from(found), title };
}

function isCloudflareBlocked(status: number, html: string, headers: Headers): boolean {
  const lower = html.toLowerCase();
  if (headers.get('cf-mitigated') === 'challenge') return true;
  if (status === 403 || status === 503) {
    if (
      lower.includes('attention required! | cloudflare') ||
      lower.includes('just a moment...') ||
      lower.includes('cf-browser-verification') ||
      lower.includes('sorry, you have been blocked') ||
      lower.includes('ddos-guard')
    ) {
      return true;
    }
  }
  return (
    lower.includes('attention required! | cloudflare') ||
    lower.includes('cf-error-details') ||
    lower.includes('enable javascript and cookies to continue')
  );
}

// =====================================================
// Express + WebSocket Setup
// =====================================================
async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Manga Chapter Extractor Endpoint
  app.post('/api/extract-chapter', async (req, res) => {
    try {
      const { url, rawHtml, manualLinks } = req.body as {
        url?: string;
        rawHtml?: string;
        manualLinks?: string;
      };

      // Mode 1: Direct list of image links pasted by the user ("Importar por Si Mesmo")
      if (manualLinks && typeof manualLinks === 'string') {
        const lines = manualLinks
          .split(/[\n,\s]+/)
          .map((l) => l.trim())
          .filter((l) => /^https?:\/\//i.test(l));
        const validatedImages: string[] = [];
        let refererOrigin = '';
        if (url && /^https?:\/\//i.test(url)) {
          try {
            refererOrigin = new URL(url).origin;
          } catch {
            refererOrigin = '';
          }
        }
        for (const link of lines.slice(0, 250)) {
          try {
            const parsed = await validateExternalUrl(link);
            const ref = refererOrigin || parsed.origin;
            validatedImages.push(
              `/api/image-proxy?url=${encodeURIComponent(parsed.href)}&ref=${encodeURIComponent(ref)}`
            );
          } catch {
            // Skip invalid/blocked single URL
          }
        }
        if (validatedImages.length === 0) {
          return res.status(400).json({ error: 'Nenhum link de imagem válido encontrado.' });
        }
        return res.json({
          blocked: false,
          images: validatedImages,
          title: 'Capítulo Importado',
          sourceUrl: url || ''
        });
      }

      // Mode 2: Pasted raw HTML from the user's browser ("Importar por Si Mesmo" via HTML)
      if (rawHtml && typeof rawHtml === 'string') {
        const base = url && /^https?:\/\//i.test(url) ? url : 'https://mangadash.net/';
        const { images, title } = extractImagesFromHtml(rawHtml, base);
        if (images.length === 0) {
          return res.status(400).json({
            error: 'Não encontramos imagens de capítulo no HTML colado. Tente colar os links diretos das imagens.'
          });
        }
        const origin = new URL(base).origin;
        const proxied = images.slice(0, 250).map(
          (img) => `/api/image-proxy?url=${encodeURIComponent(img)}&ref=${encodeURIComponent(origin)}`
        );
        return res.json({
          blocked: false,
          images: proxied,
          title,
          sourceUrl: base
        });
      }

      if (!url || typeof url !== 'string') {
        return res.status(400).json({ error: 'Informe a URL do capítulo.' });
      }

      const parsedUrl = await validateExternalUrl(url);

      // Direct single-image URL check
      if (IMAGE_EXT_RE.test(parsedUrl.pathname)) {
        return res.json({
          blocked: false,
          images: [`/api/image-proxy?url=${encodeURIComponent(parsedUrl.href)}&ref=${encodeURIComponent(parsedUrl.origin)}`],
          title: 'Imagem Direta',
          sourceUrl: parsedUrl.href
        });
      }

      // MangaDex official API support
      const mdMatch = parsedUrl.href.match(/mangadex\.org\/chapter\/([a-f0-9-]+)/i);
      if (mdMatch) {
        const chapterId = mdMatch[1];
        const mdResp = await fetch(`https://api.mangadex.org/at-home/server/${chapterId}`, {
          headers: { 'User-Agent': 'LerJuntos/1.0' }
        });
        if (mdResp.ok) {
          const mdData = (await mdResp.json()) as {
            baseUrl: string;
            chapter: { hash: string; data: string[]; dataSaver: string[] };
          };
          const files = mdData.chapter.data?.length ? mdData.chapter.data : mdData.chapter.dataSaver;
          const folder = mdData.chapter.data?.length ? 'data' : 'data-saver';
          const images = files.slice(0, 250).map(
            (file) =>
              `/api/image-proxy?url=${encodeURIComponent(`${mdData.baseUrl}/${folder}/${mdData.chapter.hash}/${file}`)}&ref=${encodeURIComponent('https://mangadex.org')}`
          );
          return res.json({
            blocked: false,
            images,
            title: `MangaDex Capítulo`,
            sourceUrl: parsedUrl.href
          });
        }
      }

      // Standard HTTP fetch with realistic browser headers
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 14000);
      let response: Response;
      try {
        response = await fetch(parsedUrl.href, {
          signal: controller.signal,
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
            'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
            Referer: parsedUrl.origin + '/',
            'Cache-Control': 'no-cache'
          }
        });
      } finally {
        clearTimeout(timeout);
      }

      const html = await response.text();
      if (isCloudflareBlocked(response.status, html, response.headers)) {
        return res.json({
          blocked: true,
          reason: 'cloudflare',
          message: 'Este site não permite exibição direta. Use o botão abaixo para abrir no navegador.',
          sourceUrl: parsedUrl.href,
          images: []
        });
      }

      if (!response.ok) {
        return res.status(502).json({
          blocked: true,
          message: 'Este site não permite exibição direta. Use o botão abaixo para abrir no navegador.',
          sourceUrl: parsedUrl.href,
          images: []
        });
      }

      const { images, title } = extractImagesFromHtml(html, parsedUrl.href);
      if (images.length === 0) {
        return res.json({
          blocked: true,
          reason: 'no_images',
          message: 'Este site não permite exibição direta. Use o botão abaixo para abrir no navegador.',
          sourceUrl: parsedUrl.href,
          images: []
        });
      }

      const proxied = images.slice(0, 250).map(
        (img) => `/api/image-proxy?url=${encodeURIComponent(img)}&ref=${encodeURIComponent(parsedUrl.origin)}`
      );

      return res.json({
        blocked: false,
        images: proxied,
        title,
        sourceUrl: parsedUrl.href
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao processar link do capítulo.';
      return res.status(400).json({ error: msg });
    }
  });

  // Safe Image Proxy (bypasses hotlink Referer blocks while enforcing SSRF checks)
  app.get('/api/image-proxy', async (req, res) => {
    try {
      const target = String(req.query.url || '');
      const ref = String(req.query.ref || '');
      if (!target) return res.status(400).send('Missing url');

      const parsedTarget = await validateExternalUrl(target);
      let safeRef = parsedTarget.origin + '/';
      if (ref) {
        try {
          const parsedRef = await validateExternalUrl(ref);
          safeRef = parsedRef.origin + '/';
        } catch {
          // keep target origin
        }
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      let upstream: Response;
      try {
        upstream = await fetch(parsedTarget.href, {
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Referer: safeRef,
            Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
          }
        });
      } finally {
        clearTimeout(timeout);
      }

      if (!upstream.ok) {
        return res.status(upstream.status).send('Image fetch failed');
      }

      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        return res.status(415).send('Unsupported content type');
      }

      const arrayBuffer = await upstream.arrayBuffer();
      if (arrayBuffer.byteLength > 15 * 1024 * 1024) {
        return res.status(413).send('Image too large');
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.send(Buffer.from(arrayBuffer));
    } catch {
      return res.status(400).send('Invalid image request');
    }
  });

  // Vite Dev Middleware or Static Production Build
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // HTTP + WebSocket Server for Real-Time Presence, Reading Room Sync & Typing
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  interface ClientMeta {
    ws: WebSocket;
    uid: string | null;
    roomId: string | null;
  }

  interface RoomLiveState {
    leaderId: string;
    scrollRatio: number;
    currentPage: number;
    currentChapterId: string | null;
    status: 'active' | 'paused' | 'closed';
    autoScroll: boolean;
    autoScrollSpeed: 'slow' | 'medium' | 'fast';
    youtubeVideoId: string;
    youtubePlaying: boolean;
    youtubeTime: number;
    updatedAt: number;
  }

  const clients = new Set<ClientMeta>();
  const roomStates = new Map<string, RoomLiveState>();

  function getOnlineUids(): string[] {
    const set = new Set<string>();
    for (const c of clients) {
      if (c.uid && c.ws.readyState === WebSocket.OPEN) set.add(c.uid);
    }
    return Array.from(set);
  }

  function broadcastPresence() {
    const payload = JSON.stringify({ type: 'presence:list', onlineUids: getOnlineUids() });
    for (const c of clients) {
      if (c.ws.readyState === WebSocket.OPEN) c.ws.send(payload);
    }
  }

  function broadcastToRoom(roomId: string, payloadObj: unknown, exclude?: WebSocket) {
    const payload = JSON.stringify(payloadObj);
    for (const c of clients) {
      if (c.roomId === roomId && c.ws !== exclude && c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(payload);
      }
    }
  }

  function getRoomParticipants(roomId: string): string[] {
    const set = new Set<string>();
    for (const c of clients) {
      if (c.roomId === roomId && c.uid && c.ws.readyState === WebSocket.OPEN) {
        set.add(c.uid);
      }
    }
    return Array.from(set);
  }

  wss.on('connection', (ws) => {
    const meta: ClientMeta = { ws, uid: null, roomId: null };
    clients.add(meta);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        const type = String(msg.type || '');

        if (type === 'presence:auth') {
          meta.uid = typeof msg.uid === 'string' ? msg.uid : null;
          broadcastPresence();
          return;
        }

        if (type === 'room:join') {
          const roomId = String(msg.roomId || '');
          if (!roomId) return;
          const prevRoom = meta.roomId;
          meta.roomId = roomId;
          if (prevRoom && prevRoom !== roomId) {
            broadcastToRoom(prevRoom, {
              type: 'room:participants',
              roomId: prevRoom,
              uids: getRoomParticipants(prevRoom)
            });
          }

          if (!roomStates.has(roomId) && typeof msg.leaderId === 'string') {
            roomStates.set(roomId, {
              leaderId: msg.leaderId,
              scrollRatio: 0,
              currentPage: Number(msg.currentPage || 0),
              currentChapterId: typeof msg.currentChapterId === 'string' ? msg.currentChapterId : null,
              status: (msg.status as 'active' | 'paused' | 'closed') || 'active',
              autoScroll: Boolean(msg.autoScroll),
              autoScrollSpeed: (msg.autoScrollSpeed as 'slow' | 'medium' | 'fast') || 'medium',
              youtubeVideoId: String(msg.youtubeVideoId || ''),
              youtubePlaying: Boolean(msg.youtubePlaying),
              youtubeTime: 0,
              updatedAt: Date.now()
            });
          }

          const state = roomStates.get(roomId);
          if (state) {
            ws.send(JSON.stringify({ type: 'room:state', roomId, state }));
          }
          broadcastToRoom(roomId, {
            type: 'room:participants',
            roomId,
            uids: getRoomParticipants(roomId)
          });
          return;
        }

        if (type === 'room:leave') {
          const roomId = meta.roomId;
          meta.roomId = null;
          if (roomId) {
            broadcastToRoom(roomId, {
              type: 'room:participants',
              roomId,
              uids: getRoomParticipants(roomId)
            });
          }
          return;
        }

        if (type === 'room:sync') {
          const roomId = String(msg.roomId || meta.roomId || '');
          if (!roomId || !meta.uid) return;
          const existing = roomStates.get(roomId);
          // Enforce leader authority when state exists
          if (existing && existing.leaderId && existing.leaderId !== meta.uid) {
            return;
          }
          const patch = (msg.patch || {}) as Partial<RoomLiveState>;
          const nextState: RoomLiveState = {
            leaderId: patch.leaderId || existing?.leaderId || meta.uid,
            scrollRatio: typeof patch.scrollRatio === 'number' ? patch.scrollRatio : existing?.scrollRatio ?? 0,
            currentPage: typeof patch.currentPage === 'number' ? patch.currentPage : existing?.currentPage ?? 0,
            currentChapterId:
              patch.currentChapterId !== undefined ? patch.currentChapterId : existing?.currentChapterId ?? null,
            status: patch.status || existing?.status || 'active',
            autoScroll: typeof patch.autoScroll === 'boolean' ? patch.autoScroll : existing?.autoScroll ?? false,
            autoScrollSpeed: patch.autoScrollSpeed || existing?.autoScrollSpeed || 'medium',
            youtubeVideoId:
              typeof patch.youtubeVideoId === 'string' ? patch.youtubeVideoId : existing?.youtubeVideoId ?? '',
            youtubePlaying:
              typeof patch.youtubePlaying === 'boolean' ? patch.youtubePlaying : existing?.youtubePlaying ?? false,
            youtubeTime: typeof patch.youtubeTime === 'number' ? patch.youtubeTime : existing?.youtubeTime ?? 0,
            updatedAt: Date.now()
          };
          roomStates.set(roomId, nextState);
          broadcastToRoom(roomId, { type: 'room:state', roomId, state: nextState }, ws);
          return;
        }

        if (type === 'room:close') {
          const roomId = String(msg.roomId || meta.roomId || '');
          if (!roomId || !meta.uid) return;
          const existing = roomStates.get(roomId);
          if (existing && existing.leaderId !== meta.uid) return;
          roomStates.delete(roomId);
          broadcastToRoom(roomId, { type: 'room:closed', roomId });
          return;
        }

        if (type === 'chat:typing') {
          const convId = String(msg.convId || '');
          const targets = Array.isArray(msg.participantIds) ? msg.participantIds.map(String) : [];
          const typing = Boolean(msg.typing);
          if (!convId || !meta.uid) return;
          const payload = JSON.stringify({ type: 'chat:typing', convId, uid: meta.uid, typing });
          for (const c of clients) {
            if (c.uid && c.uid !== meta.uid && targets.includes(c.uid) && c.ws.readyState === WebSocket.OPEN) {
              c.ws.send(payload);
            }
          }
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      const leftRoom = meta.roomId;
      clients.delete(meta);
      broadcastPresence();
      if (leftRoom) {
        broadcastToRoom(leftRoom, {
          type: 'room:participants',
          roomId: leftRoom,
          uids: getRoomParticipants(leftRoom)
        });
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
