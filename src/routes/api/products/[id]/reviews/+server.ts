import { env } from 'cloudflare:workers';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, params, locals }) => {
	const { rating, body } = (await request.json()) as { rating?: number; body?: string };
	const stars = Number(rating);
	if (!Number.isInteger(stars) || stars < 1 || stars > 5) return json({ error: 'Rating must be 1-5' }, { status: 400 });
	if (typeof body !== 'string' || !body.trim() || body.length > 2000) {
		return json({ error: 'Review must be 1-2000 characters' }, { status: 400 });
	}
	await env.DB.prepare('INSERT INTO reviews (product_id, user_id, rating, body, created_at) VALUES (?, ?, ?, ?, ?)')
		.bind(Number(params.id), locals.user!.id, stars, body.trim(), Date.now())
		.run();
	return json({ ok: true }, { status: 201 });
};
