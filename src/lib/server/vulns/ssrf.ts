// VULNERABILITY 2 - Server-side request forgery in the link preview (CWE-918).
// OWASP Top 10:2025 A01 Broken Access Control (SSRF was folded into A01 in the 2025 list).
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

export class PreviewError extends Error {}

// ---------------------------------------------------------------------------------------------
// VULNERABLE: the user's URL goes straight into the app's own fetch helper, which can reach the
// internal network. The user borrows the server's network position: http://backoffice.internal/
// admin/config is unreachable from the internet but one paste away through this feature.
// ---------------------------------------------------------------------------------------------
export async function previewVulnerable(input: string): Promise<Preview> {
	const res = await serverFetch(input);
	return buildPreview(input, res, true);
}

// ---------------------------------------------------------------------------------------------
// NAIVE FIX: a deny-list on the URL the user typed. Two ways round it:
//  1. "http://backoffice.internal./admin/config" - the trailing dot defeats endsWith(), and the
//     resolver (like real DNS) treats the two names as the same host.
//  2. An external URL that redirects to the internal one. The check only ever saw the first URL;
//     serverFetch follows the redirect after validation has finished.
// ---------------------------------------------------------------------------------------------
export async function previewNaive(input: string): Promise<Preview> {
	const url = parseUrl(input);
	if (!['http:', 'https:'].includes(url.protocol)) throw new PreviewError('Only web links can be previewed');
	if (url.hostname.endsWith('.internal') || url.hostname === 'localhost') {
		throw new PreviewError('That address is not allowed');
	}
	const res = await serverFetch(input);
	return buildPreview(input, res, true);
}

// ---------------------------------------------------------------------------------------------
// FIXED: a separate, deliberately weak fetcher for untrusted URLs.
//  - It never touches serverFetch, so the internal resolver is not reachable from user input at
//    all (least privilege: the capability is removed, not filtered).
//  - Allow-list, not deny-list: https only, default port, a public-looking DNS name.
//  - Redirects are followed by hand and every hop is validated again.
//  - Timeout, size cap and HTML-only rendering, so even a successful fetch shows only a title
//    and description, never a raw body.
// ---------------------------------------------------------------------------------------------
const MAX_HOPS = 3;
const MAX_BYTES = 256 * 1024;

function assertSafePublicUrl(url: URL) {
	if (url.protocol !== 'https:') throw new PreviewError('Only https links can be previewed');
	if (url.port !== '') throw new PreviewError('Custom ports are not allowed');
	if (url.username || url.password) throw new PreviewError('Credentials in links are not allowed');
	const host = url.hostname.replace(/\.$/, '');
	if (host.startsWith('[') || /^\d+(\.\d+){3}$/.test(host)) throw new PreviewError('IP addresses are not allowed');
	if (!host.includes('.') || /\.(internal|local|localhost|lan|home|corp)$/.test(host)) {
		throw new PreviewError('That address is not allowed');
	}
}

export async function previewFixed(input: string): Promise<Preview> {
	let url = parseUrl(input);
	for (let hop = 0; ; hop++) {
		assertSafePublicUrl(url);
		const res = await fetch(url.toString(), {
			redirect: 'manual',
			signal: AbortSignal.timeout(5000),
			headers: { accept: 'text/html' }
		});
		const location = res.headers.get('location');
		if (res.status >= 300 && res.status < 400 && location) {
			if (hop >= MAX_HOPS) throw new PreviewError('Too many redirects');
			url = new URL(location, url);
			continue;
		}
		if (!(res.headers.get('content-type') ?? '').includes('text/html')) {
			throw new PreviewError('Only web pages can be previewed');
		}
		return buildPreview(input, res, false, url.toString());
	}
}

// ---------------------------------------------------------------------------------------------

function parseUrl(input: string): URL {
	try {
		return new URL(input);
	} catch {
		throw new PreviewError('That is not a valid URL');
	}
}

async function readCapped(res: Response): Promise<string> {
	const reader = res.body?.getReader();
	if (!reader) return '';
	const chunks: Uint8Array[] = [];
	let total = 0;
	while (total < MAX_BYTES) {
		const { done, value } = await reader.read();
		if (done) break;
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
	const re = new RegExp(
		`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']`,
		'i'
	);
	return html.match(re)?.[1] ?? null;
}

async function buildPreview(
	input: string,
	res: Response,
	includeRawSnippet: boolean,
	finalUrl = res.url || input
): Promise<Preview> {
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
		// The vulnerable versions echo whatever came back, which turns a blind SSRF into a full read.
		snippet: includeRawSnippet || isHtml ? text.replace(/\s+/g, ' ').trim().slice(0, 600) : null
	};
}
