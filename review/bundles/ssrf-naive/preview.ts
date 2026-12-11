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
