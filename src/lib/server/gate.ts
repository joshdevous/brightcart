// A single shared password in front of the whole site, so the deliberately vulnerable app is not
// open to the internet but a lecturer can still review it. Set SITE_PASSWORD as a secret; when it
// is unset (local dev) the gate is off.
import { env } from 'cloudflare:workers';
import type { Cookies } from '@sveltejs/kit';

export const GATE_COOKIE = 'dt6010_gate';

// A secret, so it is not in wrangler.jsonc and the generated Env type does not know about it.
function sitePassword(): string {
	return 'SITE_PASSWORD' in env && typeof env.SITE_PASSWORD === 'string' ? env.SITE_PASSWORD : '';
}

async function token(password: string) {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`dt6010-gate:${password}`));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sameString(a: string, b: string) {
	let diff = a.length ^ b.length;
	for (let i = 0; i < Math.min(a.length, b.length); i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

export async function gatePassed(cookies: Cookies): Promise<boolean> {
	const password = sitePassword();
	if (!password) return true;
	const value = cookies.get(GATE_COOKIE);
	return !!value && sameString(value, await token(password));
}

export async function openGate(attempt: string, cookies: Cookies, secure: boolean): Promise<boolean> {
	const password = sitePassword();
	if (!password || !sameString(attempt, password)) return false;
	cookies.set(GATE_COOKIE, await token(password), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: 60 * 60 * 24 * 30
	});
	return true;
}
