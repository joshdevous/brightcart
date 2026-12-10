import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { serverFetch } from '#lib/server/http.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const id = Number(params.id);
	const [product, reviews, products] = await Promise.all([
		env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(id).first<{
			id: number;
			name: string;
			description: string;
			price_pence: number;
		}>(),
		env.DB.prepare(
			'SELECT r.id, r.rating, r.body, u.name AS reviewer FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.product_id = ? ORDER BY r.id DESC'
		)
			.bind(id)
			.all<{ id: number; rating: number; body: string; reviewer: string }>(),
		env.DB.prepare('SELECT id, name FROM products').all<{ id: number; name: string }>()
	]);
	if (!product) error(404, 'No such product');

	// The legitimate reason serverFetch can reach the internal network: stock levels live in the
	// back office.
	const stock = (await (await serverFetch(`http://backoffice.internal/stock?product=${id}`)).json()) as {
		in_stock: number;
	};

	return { product, reviews: reviews.results, products: products.results, inStock: stock.in_stock };
};
