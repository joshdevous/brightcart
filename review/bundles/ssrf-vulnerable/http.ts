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
