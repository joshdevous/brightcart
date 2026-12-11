import { afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { PreviewError, previewFixed, previewNaive } from '../src/lib/server/vulns/ssrf';
import { env } from './support/env';

const SECRET = 'bc_live_DEMO_ONLY';
const INTERNAL = 'http://backoffice.internal/admin/config';

// The internal service. Any call to this is a successful attack.
const backoffice = mock(async () => Response.json({ payment_provider_key: SECRET }));
// The public internet, scripted per test: URL -> response.
let internet: Record<string, () => Response>;
const publicFetch = mock(async (input: string | URL | Request) => {
	const url = String(input instanceof Request ? input.url : input);
	const respond = internet[url];
	if (!respond) throw new Error(`unexpected public fetch: ${url}`);
	return respond();
});

const realFetch = globalThis.fetch;

beforeEach(() => {
	backoffice.mockClear();
	publicFetch.mockClear();
	internet = {};
	env.BACKOFFICE = { fetch: backoffice };
	globalThis.fetch = publicFetch as unknown as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
});

const redirectTo = (location: string) => () => new Response(null, { status: 302, headers: { location } });
const page = (html: string) => () => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });

const DIRECT_PAYLOADS = [
	INTERNAL,
	'http://backoffice.internal./admin/config',
	'https://backoffice.internal/admin/config',
	'https://backoffice.internal./admin/config',
	'https://BACKOFFICE.INTERNAL/admin/config',
	'https://localhost/admin/config',
	'https://127.0.0.1/admin/config',
	'https://[::1]/admin/config',
	'https://backoffice/admin/config',
	'https://user:pass@example.com/',
	'https://example.com:8443/',
	'file:///etc/passwd',
	'not a url'
];

test.each(DIRECT_PAYLOADS)('fixed: refuses %s without making any request', async (payload) => {
	await expect(previewFixed(payload)).rejects.toBeInstanceOf(PreviewError);

	expect(publicFetch).not.toHaveBeenCalled();
	expect(backoffice).not.toHaveBeenCalled();
});

test('fixed: a public page that redirects to the internal service is refused at the redirect', async () => {
	internet['https://evil.example/r'] = redirectTo(INTERNAL);

	await expect(previewFixed('https://evil.example/r')).rejects.toBeInstanceOf(PreviewError);

	expect(publicFetch).toHaveBeenCalledTimes(1);
	expect(backoffice).not.toHaveBeenCalled();
});

test('fixed: every hop of a redirect chain is checked, not only the first', async () => {
	internet['https://evil.example/a'] = redirectTo('https://evil.example/b');
	internet['https://evil.example/b'] = redirectTo('https://backoffice.internal./admin/config');

	await expect(previewFixed('https://evil.example/a')).rejects.toBeInstanceOf(PreviewError);

	expect(publicFetch).toHaveBeenCalledTimes(2);
	expect(backoffice).not.toHaveBeenCalled();
});

test('fixed: gives up on a redirect loop', async () => {
	internet['https://loop.example/'] = redirectTo('https://loop.example/');

	await expect(previewFixed('https://loop.example/')).rejects.toThrow('Too many redirects');
});

test('fixed: refuses anything that is not a web page, so raw data is never echoed back', async () => {
	internet['https://api.example/keys'] = () => Response.json({ key: 'something-sensitive' });

	await expect(previewFixed('https://api.example/keys')).rejects.toThrow('Only web pages can be previewed');
});

test('fixed: a normal product page still previews, following a safe redirect', async () => {
	internet['https://shop.example/p'] = redirectTo('https://www.shop.example/p');
	internet['https://www.shop.example/p'] = page(
		'<html><head><title>Copper Kettle</title><meta name="description" content="A 1.5 litre kettle."></head></html>'
	);

	const preview = await previewFixed('https://shop.example/p');

	expect(preview).toMatchObject({
		final_url: 'https://www.shop.example/p',
		status: 200,
		title: 'Copper Kettle',
		description: 'A 1.5 litre kettle.'
	});
});

// Controls: the naive deny-list is beaten by both bypasses used in the report. If either stops
// reaching the internal service, the matching "fixed" test above has stopped testing anything.
test('control: the naive fix is bypassed by a trailing dot on the hostname', async () => {
	const preview = await previewNaive('http://backoffice.internal./admin/config');

	expect(backoffice).toHaveBeenCalledTimes(1);
	expect(preview.snippet).toContain(SECRET);
});

test('control: the naive fix is bypassed by a public URL that redirects inside', async () => {
	internet['https://evil.example/r'] = redirectTo(INTERNAL);

	const preview = await previewNaive('https://evil.example/r');

	expect(backoffice).toHaveBeenCalledTimes(1);
	expect(preview.snippet).toContain(SECRET);
});
