import dns from 'node:dns/promises';
import net from 'node:net';
import { Type, type FunctionDeclaration } from '@google/genai';

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

export interface WebImageResultItem {
  title: string;
  imageUrl: string;
  thumbnailUrl?: string;
  sourceUrl?: string;
  width?: number;
  height?: number;
}

export interface WebpageBrowseResult {
  url: string;
  title: string;
  description: string;
  content: string;
  images: Array<{ url: string; alt: string }>;
  links: Array<{ title: string; url: string }>;
  error?: string;
}

export interface ToolGroundingSource {
  title: string;
  uri: string;
}

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAX_REDIRECT_HOPS = 4;

export const WEB_BROWSER_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'web_search',
    description:
      'Search the live open web for current events, recent news, facts, articles, websites, documentation, or product/topic info. Returns real webpage titles, URLs, and text snippets.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'The search query to look up on the live web.',
        },
        maxResults: {
          type: Type.INTEGER,
          description: 'Number of results to return (1 to 10, default 6).',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'browse_webpage',
    description:
      'Fetch and read the live contents of any public http:// or https:// webpage. Extracts page title, meta description, readable main text, outgoing links, and image URLs present on the page.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description: 'Full public http:// or https:// URL to visit and read.',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'search_web_images',
    description:
      'Search the live open web for real, verified, displayable images and photos (diagrams, landmarks, people, science visuals, devices, artwork, etc.). Returns direct https:// image URLs you can embed inline in Markdown as ![Caption](imageUrl).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Descriptive search query for the web images to find.',
        },
        count: {
          type: Type.INTEGER,
          description: 'How many images to retrieve (1 to 6, default 4).',
        },
      },
      required: ['query'],
    },
  },
];

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  const family = net.isIP(normalized);
  if (family === 4) {
    return isPrivateOrReservedIpv4(normalized);
  }
  if (family === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) {
        return isPrivateOrReservedIpv4(mapped);
      }
      return true;
    }
    const firstSegment = normalized.split(':')[0] || '';
    const firstHex = parseInt(firstSegment || '0', 16);
    if (!Number.isNaN(firstHex)) {
      // fc00::/7 (ULA), fe80::/10 (link-local), ff00::/8 (multicast)
      if ((firstHex & 0xfe00) === 0xfc00) return true;
      if ((firstHex & 0xffc0) === 0xfe80) return true;
      if ((firstHex & 0xff00) === 0xff00) return true;
    }
    return false;
  }
  return true;
}

/**
 * Validates that a URL is a safe public http(s) web URL and does not target loopback,
 * private networks, or cloud metadata endpoints (SSRF protection).
 */
export async function validatePublicWebUrl(rawUrl: string): Promise<{ ok: true; url: URL } | { ok: false; reason: string }> {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { ok: false, reason: 'Missing URL.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only http:// and https:// URLs are allowed.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'URLs with embedded credentials are not allowed.' };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    return { ok: false, reason: 'URL is missing a hostname.' };
  }

  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata' ||
    hostname === 'metadata.google.internal'
  ) {
    return { ok: false, reason: 'Private or local network hostnames are blocked.' };
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      return { ok: false, reason: 'Private or loopback IP addresses are blocked.' };
    }
    return { ok: true, url: parsed };
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      return { ok: false, reason: 'Hostname could not be resolved.' };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return { ok: false, reason: 'Hostname resolves to a private or restricted IP address.' };
      }
    }
  } catch {
    return { ok: false, reason: 'DNS resolution failed for hostname.' };
  }

  return { ok: true, url: parsed };
}

/**
 * Performs an SSRF-safe public HTTP(S) fetch with manual redirect validation, timeout, and response byte cap.
 */
export async function safePublicFetch(
  initialUrl: string,
  options?: {
    timeoutMs?: number;
    maxBytes?: number;
    headers?: Record<string, string>;
  }
): Promise<{
  ok: boolean;
  status: number;
  finalUrl: string;
  contentType: string;
  buffer: Buffer;
  error?: string;
}> {
  const timeoutMs = options?.timeoutMs ?? 9000;
  const maxBytes = options?.maxBytes ?? 1_500_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let currentUrl = initialUrl.trim();
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const check = await validatePublicWebUrl(currentUrl);
      if (!check.ok) {
        return {
          ok: false,
          status: 403,
          finalUrl: currentUrl,
          contentType: '',
          buffer: Buffer.alloc(0),
          error: check.reason,
        };
      }

      const resp = await fetch(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/json,text/plain,image/*;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          ...(options?.headers || {}),
        },
      });

      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get('location');
        if (!location) {
          return {
            ok: false,
            status: resp.status,
            finalUrl: currentUrl,
            contentType: '',
            buffer: Buffer.alloc(0),
            error: 'Redirect response missing Location header.',
          };
        }
        try {
          currentUrl = new URL(location, check.url).toString();
        } catch {
          return {
            ok: false,
            status: 400,
            finalUrl: currentUrl,
            contentType: '',
            buffer: Buffer.alloc(0),
            error: 'Invalid redirect URL.',
          };
        }
        continue;
      }

      const contentType = resp.headers.get('content-type') || '';
      const contentLenHeader = Number(resp.headers.get('content-length') || '0');
      if (contentLenHeader > maxBytes) {
        return {
          ok: false,
          status: 413,
          finalUrl: check.url.toString(),
          contentType,
          buffer: Buffer.alloc(0),
          error: 'Remote content exceeds maximum allowed size.',
        };
      }

      const reader = resp.body?.getReader();
      if (!reader) {
        const arrayBuf = await resp.arrayBuffer();
        const buf = Buffer.from(arrayBuf.slice(0, maxBytes));
        return {
          ok: resp.ok,
          status: resp.status,
          finalUrl: check.url.toString(),
          contentType,
          buffer: buf,
          error: resp.ok ? undefined : `HTTP ${resp.status}`,
        };
      }

      const chunks: Uint8Array[] = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        if (received + value.byteLength > maxBytes) {
          const remaining = maxBytes - received;
          if (remaining > 0) chunks.push(value.subarray(0, remaining));
          try {
            await reader.cancel();
          } catch {
            // ignore cancel error
          }
          break;
        }
        chunks.push(value);
        received += value.byteLength;
      }

      return {
        ok: resp.ok,
        status: resp.status,
        finalUrl: check.url.toString(),
        contentType,
        buffer: Buffer.concat(chunks),
        error: resp.ok ? undefined : `HTTP ${resp.status}`,
      };
    }

    return {
      ok: false,
      status: 310,
      finalUrl: currentUrl,
      contentType: '',
      buffer: Buffer.alloc(0),
      error: 'Too many redirects.',
    };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return {
      ok: false,
      status: isAbort ? 408 : 502,
      finalUrl: initialUrl,
      contentType: '',
      buffer: Buffer.alloc(0),
      error: isAbort ? 'Request timed out.' : String(err?.message || 'Network fetch failed.'),
    };
  } finally {
    clearTimeout(timer);
  }
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function stripHtmlTags(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapDuckDuckGoUrl(rawHref: string): string {
  const cleaned = decodeHtmlEntities(rawHref).trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('//')) {
    return unwrapDuckDuckGoUrl(`https:${cleaned}`);
  }
  try {
    const parsed = new URL(cleaned, 'https://duckduckgo.com');
    const uddg = parsed.searchParams.get('uddg');
    if (uddg && /^https?:\/\//i.test(uddg)) {
      return uddg;
    }
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      if (parsed.hostname.endsWith('duckduckgo.com')) return '';
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

async function searchDuckDuckGoHtml(query: string, maxResults: number): Promise<WebSearchResultItem[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await safePublicFetch(url, {
    timeoutMs: 7500,
    maxBytes: 900_000,
    headers: {
      Referer: 'https://html.duckduckgo.com/',
    },
  });
  if (!res.ok || res.buffer.length === 0) return [];
  const html = res.buffer.toString('utf8');

  const results: WebSearchResultItem[] = [];
  const seen = new Set<string>();

  // Parse result blocks from DuckDuckGo HTML
  const blockRe = /<div[^>]*class="[^"]*\bresult\b[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;
  let blockMatch: RegExpExecArray | null;
  while ((blockMatch = blockRe.exec(html)) !== null && results.length < maxResults) {
    const block = blockMatch[1];
    const linkMatch = block.match(/<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    const realUrl = unwrapDuckDuckGoUrl(linkMatch[1]);
    if (!realUrl || seen.has(realUrl)) continue;
    const title = stripHtmlTags(linkMatch[2]);
    if (!title) continue;
    const snippetMatch = block.match(/<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/i)
      || block.match(/<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const snippet = snippetMatch ? stripHtmlTags(snippetMatch[1]) : '';
    seen.add(realUrl);
    results.push({ title: title.slice(0, 180), url: realUrl, snippet: snippet.slice(0, 340) });
  }

  // Fallback loose anchor extraction if class nesting differs
  if (results.length === 0) {
    const linkRe = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = linkRe.exec(html)) !== null && results.length < maxResults) {
      const realUrl = unwrapDuckDuckGoUrl(m[1]);
      if (!realUrl || seen.has(realUrl)) continue;
      const title = stripHtmlTags(m[2]);
      if (!title) continue;
      seen.add(realUrl);
      results.push({ title: title.slice(0, 180), url: realUrl, snippet: '' });
    }
  }

  return results;
}

async function searchDuckDuckGoLite(query: string, maxResults: number): Promise<WebSearchResultItem[]> {
  const url = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`;
  const res = await safePublicFetch(url, { timeoutMs: 7000, maxBytes: 700_000 });
  if (!res.ok || res.buffer.length === 0) return [];
  const html = res.buffer.toString('utf8');

  const results: WebSearchResultItem[] = [];
  const seen = new Set<string>();
  const linkRe = /<a[^>]*class="[^"]*result-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRe = /<td[^>]*class="[^"]*result-snippet[^"]*"[^>]*>([\s\S]*?)<\/td>/gi;

  const snippets: string[] = [];
  let sm: RegExpExecArray | null;
  while ((sm = snippetRe.exec(html)) !== null) {
    snippets.push(stripHtmlTags(sm[1]));
  }

  let lm: RegExpExecArray | null;
  let idx = 0;
  while ((lm = linkRe.exec(html)) !== null && results.length < maxResults) {
    const realUrl = unwrapDuckDuckGoUrl(lm[1]);
    const snippet = snippets[idx] || '';
    idx++;
    if (!realUrl || seen.has(realUrl)) continue;
    const title = stripHtmlTags(lm[2]);
    if (!title) continue;
    seen.add(realUrl);
    results.push({ title: title.slice(0, 180), url: realUrl, snippet: snippet.slice(0, 340) });
  }
  return results;
}

async function searchWikipediaWeb(query: string, maxResults: number): Promise<WebSearchResultItem[]> {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=${encodeURIComponent(
    String(Math.min(maxResults, 8))
  )}&format=json&utf8=1&srsearch=${encodeURIComponent(query)}`;
  const res = await safePublicFetch(url, {
    timeoutMs: 6500,
    maxBytes: 400_000,
    headers: { Accept: 'application/json' },
  });
  if (!res.ok || res.buffer.length === 0) return [];
  try {
    const data = JSON.parse(res.buffer.toString('utf8'));
    const list = Array.isArray(data?.query?.search) ? data.query.search : [];
    return list.slice(0, maxResults).map((item: any) => {
      const title = String(item?.title || '').trim();
      const slug = encodeURIComponent(title.replace(/\s+/g, '_'));
      return {
        title: `${title} — Wikipedia`,
        url: `https://en.wikipedia.org/wiki/${slug}`,
        snippet: stripHtmlTags(String(item?.snippet || '')).slice(0, 340),
      };
    });
  } catch {
    return [];
  }
}

export async function executeWebSearch(
  query: string,
  maxResults = 6
): Promise<{ query: string; results: WebSearchResultItem[]; sources: ToolGroundingSource[] }> {
  const cleanQuery = String(query || '').trim().slice(0, 300);
  const limit = Math.max(1, Math.min(10, Number(maxResults) || 6));
  if (!cleanQuery) {
    return { query: '', results: [], sources: [] };
  }

  let results = await searchDuckDuckGoHtml(cleanQuery, limit);
  if (results.length < 2) {
    const lite = await searchDuckDuckGoLite(cleanQuery, limit);
    const seen = new Set(results.map((r) => r.url));
    for (const item of lite) {
      if (!seen.has(item.url) && results.length < limit) {
        seen.add(item.url);
        results.push(item);
      }
    }
  }
  if (results.length < 3) {
    const wiki = await searchWikipediaWeb(cleanQuery, Math.max(3, limit - results.length));
    const seen = new Set(results.map((r) => r.url));
    for (const item of wiki) {
      if (!seen.has(item.url) && results.length < limit) {
        seen.add(item.url);
        results.push(item);
      }
    }
  }

  const sources: ToolGroundingSource[] = results.slice(0, 6).map((r) => ({
    title: r.title,
    uri: r.url,
  }));

  return { query: cleanQuery, results, sources };
}

export async function executeBrowseWebpage(rawUrl: string): Promise<{
  result: WebpageBrowseResult;
  sources: ToolGroundingSource[];
}> {
  const trimmed = String(rawUrl || '').trim();
  const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  const fetched = await safePublicFetch(normalizedUrl, {
    timeoutMs: 9500,
    maxBytes: 1_500_000,
  });

  if (!fetched.ok) {
    return {
      result: {
        url: normalizedUrl,
        title: '',
        description: '',
        content: '',
        images: [],
        links: [],
        error: fetched.error || `Failed to fetch webpage (HTTP ${fetched.status}).`,
      },
      sources: [],
    };
  }

  const ct = fetched.contentType.toLowerCase();
  const bodyText = fetched.buffer.toString('utf8');

  if (!ct.includes('html') && !ct.includes('xml')) {
    return {
      result: {
        url: fetched.finalUrl,
        title: fetched.finalUrl,
        description: '',
        content: bodyText.slice(0, 14000).trim(),
        images: [],
        links: [],
      },
      sources: [{ title: fetched.finalUrl, uri: fetched.finalUrl }],
    };
  }

  const titleMatch = bodyText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripHtmlTags(titleMatch[1]).slice(0, 200) : fetched.finalUrl;

  const descMatch =
    bodyText.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["'][^>]*>/i) ||
    bodyText.match(/<meta[^>]*content=["']([^"']+)["'][^>]*name=["']description["'][^>]*>/i) ||
    bodyText.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["'][^>]*>/i);
  const description = descMatch ? decodeHtmlEntities(descMatch[1]).trim().slice(0, 400) : '';

  // Collect high-value image URLs (og:image first, then content <img> tags)
  const images: Array<{ url: string; alt: string }> = [];
  const seenImg = new Set<string>();
  const addImageCandidate = (srcRaw: string, altRaw: string) => {
    if (!srcRaw || images.length >= 8) return;
    const cleanedSrc = decodeHtmlEntities(srcRaw).trim();
    if (!cleanedSrc || cleanedSrc.startsWith('data:') || cleanedSrc.startsWith('javascript:')) return;
    try {
      const resolved = new URL(cleanedSrc, fetched.finalUrl).toString();
      if (!/^https?:\/\//i.test(resolved)) return;
      const lower = resolved.toLowerCase();
      if (
        lower.endsWith('.svg') ||
        lower.includes('.svg?') ||
        lower.includes('favicon') ||
        lower.includes('sprite') ||
        lower.includes('pixel') ||
        lower.includes('1x1')
      ) {
        return;
      }
      if (seenImg.has(resolved)) return;
      seenImg.add(resolved);
      images.push({
        url: resolved,
        alt: decodeHtmlEntities(altRaw || title).trim().slice(0, 160),
      });
    } catch {
      // ignore invalid URL
    }
  };

  const ogImgMatch =
    bodyText.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["'][^>]*>/i) ||
    bodyText.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:image["'][^>]*>/i);
  if (ogImgMatch?.[1]) {
    addImageCandidate(ogImgMatch[1], title);
  }

  const imgTagRe = /<img\b([^>]+)>/gi;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgTagRe.exec(bodyText)) !== null && images.length < 8) {
    const attrs = imgMatch[1];
    const srcM = attrs.match(/\b(?:src|data-src)=["']([^"']+)["']/i);
    if (!srcM?.[1]) continue;
    const altM = attrs.match(/\balt=["']([^"']*)["']/i);
    addImageCandidate(srcM[1], altM?.[1] || '');
  }

  // Extract top outgoing links
  const links: Array<{ title: string; url: string }> = [];
  const seenLink = new Set<string>();
  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let aMatch: RegExpExecArray | null;
  while ((aMatch = anchorRe.exec(bodyText)) !== null && links.length < 12) {
    const hrefRaw = decodeHtmlEntities(aMatch[1]).trim();
    if (!hrefRaw || hrefRaw.startsWith('#') || hrefRaw.startsWith('javascript:') || hrefRaw.startsWith('mailto:')) {
      continue;
    }
    try {
      const resolved = new URL(hrefRaw, fetched.finalUrl).toString();
      if (!/^https?:\/\//i.test(resolved) || seenLink.has(resolved)) continue;
      const linkText = stripHtmlTags(aMatch[2]);
      if (linkText.length < 3) continue;
      seenLink.add(resolved);
      links.push({ title: linkText.slice(0, 100), url: resolved });
    } catch {
      // ignore invalid link
    }
  }

  // Extract clean readable text
  const stripped = bodyText
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|template|head)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|section|article|main|li|tr|h1|h2|h3|h4|h5|h6|blockquote|pre)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const readable = decodeHtmlEntities(stripped)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .slice(0, 14000);

  return {
    result: {
      url: fetched.finalUrl,
      title,
      description,
      content: readable,
      images,
      links,
    },
    sources: [{ title: title || fetched.finalUrl, uri: fetched.finalUrl }],
  };
}

async function searchDuckDuckGoImages(query: string, count: number): Promise<WebImageResultItem[]> {
  try {
    // Step 1: obtain DuckDuckGo search vqd token
    const tokenRes = await safePublicFetch(`https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`, {
      timeoutMs: 6000,
      maxBytes: 400_000,
    });
    if (!tokenRes.ok) return [];
    const html = tokenRes.buffer.toString('utf8');
    const vqdMatch =
      html.match(/vqd=["']?([0-9a-zA-Z_-]+)["']?/i) ||
      html.match(/vqd%3D([0-9a-zA-Z_-]+)/i);
    const vqd = vqdMatch?.[1];
    if (!vqd) return [];

    // Step 2: query DuckDuckGo image results JSON
    const apiUrl = `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(
      query
    )}&vqd=${encodeURIComponent(vqd)}&f=,,,,,&p=1`;
    const imgRes = await safePublicFetch(apiUrl, {
      timeoutMs: 6500,
      maxBytes: 700_000,
      headers: {
        Referer: 'https://duckduckgo.com/',
        Accept: 'application/json, text/javascript, */*; q=0.01',
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    if (!imgRes.ok) return [];
    const data = JSON.parse(imgRes.buffer.toString('utf8'));
    const rawList = Array.isArray(data?.results) ? data.results : [];
    const out: WebImageResultItem[] = [];
    const seen = new Set<string>();

    for (const item of rawList) {
      if (out.length >= count) break;
      const imageUrl = typeof item?.image === 'string' ? item.image.trim() : '';
      const thumbnailUrl = typeof item?.thumbnail === 'string' ? item.thumbnail.trim() : '';
      const sourceUrl = typeof item?.url === 'string' ? item.url.trim() : '';
      const width = Number(item?.width || 0);
      const height = Number(item?.height || 0);
      if (!/^https?:\/\//i.test(imageUrl) || seen.has(imageUrl)) continue;
      if (imageUrl.toLowerCase().includes('.svg')) continue;
      if ((width > 0 && width < 140) || (height > 0 && height < 140)) continue;
      seen.add(imageUrl);
      out.push({
        title: String(item?.title || query).trim().slice(0, 140),
        imageUrl,
        thumbnailUrl: /^https?:\/\//i.test(thumbnailUrl) ? thumbnailUrl : undefined,
        sourceUrl: /^https?:\/\//i.test(sourceUrl) ? sourceUrl : undefined,
        width: width || undefined,
        height: height || undefined,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function searchWikimediaImages(query: string, count: number): Promise<WebImageResultItem[]> {
  try {
    const out: WebImageResultItem[] = [];
    const seen = new Set<string>();

    // 1) Wikipedia Page Images (highest topical relevance for named entities, places, science, concepts)
    const wpUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrlimit=${encodeURIComponent(
      String(Math.max(4, count + 2))
    )}&gsrsearch=${encodeURIComponent(query)}&prop=pageimages|info&inprop=url&piprop=thumbnail|original&pithumbsize=1024&format=json`;
    const wpRes = await safePublicFetch(wpUrl, {
      timeoutMs: 6000,
      maxBytes: 450_000,
      headers: { Accept: 'application/json' },
    });
    if (wpRes.ok) {
      const wpData = JSON.parse(wpRes.buffer.toString('utf8'));
      const pages = wpData?.query?.pages ? Object.values(wpData.query.pages) : [];
      (pages as any[]).sort((a, b) => (a?.index ?? 99) - (b?.index ?? 99));
      for (const p of pages as any[]) {
        if (out.length >= count) break;
        const thumbSrc = typeof p?.thumbnail?.source === 'string' ? p.thumbnail.source : '';
        const origSrc = typeof p?.original?.source === 'string' ? p.original.source : '';
        // Prefer PNG/JPEG thumbnail (Wikimedia automatically rasterizes SVGs to crisp PNGs at 1024px!)
        const chosen = /^https?:\/\//i.test(thumbSrc)
          ? thumbSrc
          : /^https?:\/\//i.test(origSrc) && !origSrc.toLowerCase().endsWith('.svg')
          ? origSrc
          : '';
        if (!chosen || seen.has(chosen)) continue;
        seen.add(chosen);
        out.push({
          title: String(p?.title || query).trim().slice(0, 140),
          imageUrl: chosen,
          thumbnailUrl: thumbSrc || chosen,
          sourceUrl: typeof p?.fullurl === 'string' ? p.fullurl : undefined,
          width: Number(p?.thumbnail?.width || p?.original?.width || 0) || undefined,
          height: Number(p?.thumbnail?.height || p?.original?.height || 0) || undefined,
        });
      }
    }

    // 2) Wikimedia Commons direct file search (great for diagrams, photos, schematics, objects)
    if (out.length < count) {
      const cmUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=${encodeURIComponent(
        String(Math.max(6, count * 2))
      )}&gsrsearch=${encodeURIComponent(query)}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=1024&format=json`;
      const cmRes = await safePublicFetch(cmUrl, {
        timeoutMs: 6000,
        maxBytes: 450_000,
        headers: { Accept: 'application/json' },
      });
      if (cmRes.ok) {
        const cmData = JSON.parse(cmRes.buffer.toString('utf8'));
        const pages = cmData?.query?.pages ? Object.values(cmData.query.pages) : [];
        (pages as any[]).sort((a, b) => (a?.index ?? 99) - (b?.index ?? 99));
        for (const p of pages as any[]) {
          if (out.length >= count) break;
          const info = Array.isArray(p?.imageinfo) ? p.imageinfo[0] : null;
          if (!info) continue;
          const mime = String(info?.mime || '').toLowerCase();
          if (!mime.startsWith('image/') || mime.includes('tiff') || mime.includes('pdf')) continue;
          const thumbUrl = typeof info?.thumburl === 'string' ? info.thumburl : '';
          const directUrl = typeof info?.url === 'string' ? info.url : '';
          const chosen = /^https?:\/\//i.test(thumbUrl)
            ? thumbUrl
            : !mime.includes('svg') && /^https?:\/\//i.test(directUrl)
            ? directUrl
            : '';
          if (!chosen || seen.has(chosen)) continue;
          seen.add(chosen);
          const cleanTitle = String(p?.title || query)
            .replace(/^File:/i, '')
            .replace(/\.[a-z0-9]+$/i, '')
            .replace(/_/g, ' ')
            .trim();
          out.push({
            title: cleanTitle.slice(0, 140),
            imageUrl: chosen,
            thumbnailUrl: thumbUrl || chosen,
            sourceUrl: typeof info?.descriptionurl === 'string' ? info.descriptionurl : undefined,
            width: Number(info?.thumbwidth || info?.width || 0) || undefined,
            height: Number(info?.thumbheight || info?.height || 0) || undefined,
          });
        }
      }
    }

    return out;
  } catch {
    return [];
  }
}

export async function executeSearchWebImages(
  query: string,
  count = 4
): Promise<{ query: string; images: WebImageResultItem[]; sources: ToolGroundingSource[] }> {
  const cleanQuery = String(query || '').trim().slice(0, 240);
  const limit = Math.max(1, Math.min(6, Number(count) || 4));
  if (!cleanQuery) {
    return { query: '', images: [], sources: [] };
  }

  const [ddgRes, wikiRes] = await Promise.allSettled([
    searchDuckDuckGoImages(cleanQuery, limit),
    searchWikimediaImages(cleanQuery, limit),
  ]);

  const ddgImages = ddgRes.status === 'fulfilled' ? ddgRes.value : [];
  const wikiImages = wikiRes.status === 'fulfilled' ? wikiRes.value : [];

  // Interleave DuckDuckGo (broad modern web) and Wikimedia/Wikipedia (reliable, hotlink-safe)
  const merged: WebImageResultItem[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(ddgImages.length, wikiImages.length);
  for (let i = 0; i < maxLen && merged.length < limit; i++) {
    for (const candidate of [ddgImages[i], wikiImages[i]]) {
      if (!candidate || merged.length >= limit) continue;
      if (seen.has(candidate.imageUrl)) continue;
      seen.add(candidate.imageUrl);
      merged.push(candidate);
    }
  }

  const sources: ToolGroundingSource[] = merged
    .filter((img) => img.sourceUrl)
    .slice(0, 5)
    .map((img) => ({
      title: img.title || 'Web Image Source',
      uri: img.sourceUrl!,
    }));

  return { query: cleanQuery, images: merged, sources };
}

/**
 * Dispatcher invoked by server.ts whenever Gemini requests one of the live web browser tools.
 */
export async function dispatchWebBrowserFunctionCall(
  name: string,
  args: Record<string, any> | undefined
): Promise<{ response: Record<string, any>; sources: ToolGroundingSource[] }> {
  const safeArgs = args && typeof args === 'object' ? args : {};

  if (name === 'web_search') {
    const query = String(safeArgs.query || '').trim();
    const maxResults = Number(safeArgs.maxResults || 6);
    const out = await executeWebSearch(query, maxResults);
    return {
      response: {
        query: out.query,
        resultCount: out.results.length,
        results: out.results,
        note:
          out.results.length > 0
            ? 'You can call browse_webpage on any of these URLs if you need full page details.'
            : 'No direct web results matched that exact phrasing; try a simpler or broader query.',
      },
      sources: out.sources,
    };
  }

  if (name === 'browse_webpage') {
    const url = String(safeArgs.url || '').trim();
    const out = await executeBrowseWebpage(url);
    return {
      response: out.result,
      sources: out.sources,
    };
  }

  if (name === 'search_web_images') {
    const query = String(safeArgs.query || '').trim();
    const count = Number(safeArgs.count || 4);
    const out = await executeSearchWebImages(query, count);
    return {
      response: {
        query: out.query,
        imageCount: out.images.length,
        images: out.images,
        displayInstruction:
          out.images.length > 0
            ? 'Embed the best 1 to 4 returned imageUrl values directly in your Markdown response using ![Short Caption](imageUrl) so the user sees the real images inline.'
            : 'No images matched that exact query; try a simpler descriptive search term or use [[SEND_IMAGE: prompt | 1:1]] if the user wants an illustration.',
      },
      sources: out.sources,
    };
  }

  return {
    response: { error: `Unknown tool: ${name}` },
    sources: [],
  };
}
