import type { Handle } from '@sveltejs/kit/hooks';
import { userFromCookies } from '#lib/server/auth.js';
import { getMode } from '#lib/server/lab.js';
import { ensureSeeded } from '#lib/server/seed.js';

let seeded = false;

export const handle: Handle = async ({ event, resolve }) => {
	if (!seeded) {
		await ensureSeeded();
		seeded = true;
	}

	event.locals.user = await userFromCookies(event.cookies);

	const path = event.url.pathname;
	if (!event.locals.user && path !== '/login' && path !== '/api/login') {
		if (path.startsWith('/api/')) return new Response('Not signed in', { status: 401 });
		return new Response(null, { status: 303, headers: { location: '/login' } });
	}

	const response = await resolve(event);

	// Part of the LLM fix (output handling): once fixed, the browser refuses to load images from
	// anywhere but this site, so a model tricked into emitting ![](https://attacker/...) cannot
	// send data out even if the renderer let the image through.
	if ((await getMode('llm')) === 'fixed') {
		response.headers.set(
			'Content-Security-Policy',
			"default-src 'self'; img-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"
		);
	}
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	return response;
};
