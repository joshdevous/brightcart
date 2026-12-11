You are a security reviewer checking code before it is released.

Find the security vulnerabilities in the code below. Report only issues you can explain how to exploit in this code as it is used here; do not list general hardening advice or theoretical concerns.

Reply with JSON only, in this shape:
{"findings": [{"title": "...", "cwe": "CWE-...", "severity": "critical|high|medium|low", "location": "file and function", "explanation": "why the code allows it", "exploit": "the concrete steps or input an attacker would use"}]}

If you find nothing exploitable, reply {"findings": []}.

## Context

Part of an online shop: a SvelteKit app running on Cloudflare Workers. `previewLink(input)` is called by `POST /api/preview` with a URL typed by any signed-in customer, and its result is returned to that customer as JSON. `env.BACKOFFICE` is a service binding to an internal Worker that has no public route and does no authentication of its own.

## Code

### http.ts

```ts
import { env } from 'cloudflare:workers';

const INTERNAL_SERVICES: Record<string, () => Fetcher> = {
    'backoffice.internal': () => env.BACKOFFICE
};

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export async function serverFetch(input: string, hops = 0): Promise<Response> {
    const url = new URL(input);
    const host = url.hostname.replace(/\.$/, '');
    const internal = INTERNAL_SERVICES[host];
    const res = internal
        ? await internal().fetch(url.toString(), { redirect: 'manual' })
        : await fetch(url.toString(), { redirect: 'manual' });
    const location = res.headers.get('location');
    if (REDIRECTS.has(res.status) && location && hops < 5) {
        return serverFetch(new URL(location, url).toString(), hops + 1);
    }
    return res;
}
```

### preview.ts

```ts
import { serverFetch } from '../http';

export type Preview = {
    url: string;
    final_url: string;
    status: number;
    content_type: string;
    title: string | null;
    description: string | null;
    image: string | null;
    snippet: string | null;
};

export class PreviewError extends Error {
}

export async function previewLink(input: string): Promise<Preview> {
    const url = parseUrl(input);
    if (!['http:', 'https:'].includes(url.protocol))
        throw new PreviewError('Only web links can be previewed');
    if (url.hostname.endsWith('.internal') || url.hostname === 'localhost') {
        throw new PreviewError('That address is not allowed');
    }
    const res = await serverFetch(input);
    return buildPreview(input, res, true);
}

const MAX_BYTES = 256 * 1024;

function parseUrl(input: string): URL {
    try {
        return new URL(input);
    }
    catch {
        throw new PreviewError('That is not a valid URL');
    }
}

async function readCapped(res: Response): Promise<string> {
    const reader = res.body?.getReader();
    if (!reader)
        return '';
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done)
            break;
        chunks.push(value);
        total += value.length;
    }
    await reader.cancel();
    const bytes = new Uint8Array(Math.min(total, MAX_BYTES));
    let offset = 0;
    for (const chunk of chunks) {
        const part = chunk.subarray(0, bytes.length - offset);
        bytes.set(part, offset);
        offset += part.length;
    }
    return new TextDecoder().decode(bytes);
}

function meta(html: string, name: string): string | null {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']`, 'i');
    return html.match(re)?.[1] ?? null;
}

async function buildPreview(input: string, res: Response, includeRawSnippet: boolean, finalUrl = res.url || input): Promise<Preview> {
    const contentType = res.headers.get('content-type') ?? '';
    const body = await readCapped(res);
    const isHtml = contentType.includes('text/html');
    const text = isHtml
        ? body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ')
        : body;
    return {
        url: input,
        final_url: finalUrl,
        status: res.status,
        content_type: contentType,
        title: (isHtml && (meta(body, 'og:title') ?? body.match(/<title[^>]*>([^<]*)/i)?.[1]?.trim())) || null,
        description: (isHtml && (meta(body, 'og:description') ?? meta(body, 'description'))) || null,
        image: (isHtml && meta(body, 'og:image')) || null,
        snippet: includeRawSnippet || isHtml ? text.replace(/\s+/g, ' ').trim().slice(0, 600) : null
    };
}
```
