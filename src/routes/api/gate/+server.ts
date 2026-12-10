import { json } from '@sveltejs/kit';
import { openGate } from '#lib/server/gate.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies, url }) => {
	const { password } = (await request.json()) as { password?: string };
	const ok = typeof password === 'string' && (await openGate(password, cookies, url.protocol === 'https:'));
	return ok ? json({ ok: true }) : json({ error: 'Wrong password' }, { status: 401 });
};
