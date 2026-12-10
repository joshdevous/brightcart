import { json } from '@sveltejs/kit';
import { login } from '#lib/server/auth.js';
import type { RequestHandler } from './$types';

// JSON sign-in, used by the login page and by the exploit scripts.
export const POST: RequestHandler = async ({ request, cookies, url }) => {
	const { email, password } = (await request.json()) as { email?: string; password?: string };
	const ok =
		typeof email === 'string' &&
		typeof password === 'string' &&
		(await login(email, password, cookies, url.protocol === 'https:'));
	return ok ? json({ ok: true }) : json({ error: 'Wrong email or password' }, { status: 401 });
};
