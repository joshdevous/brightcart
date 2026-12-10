import { env } from 'cloudflare:workers';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { results: orders } = await env.DB.prepare(
		`SELECT o.id, p.name AS product, o.quantity, o.total_pence, o.status, o.created_at
		 FROM orders o JOIN products p ON p.id = o.product_id WHERE o.user_id = ? ORDER BY o.id DESC`
	)
		.bind(locals.user!.id)
		.all<{ id: number; product: string; quantity: number; total_pence: number; status: string; created_at: number }>();
	return { orders };
};
