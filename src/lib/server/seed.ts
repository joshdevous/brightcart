// Demo data. Every piece of personal data carries a unique marker (the postcodes and card
// digits) so the exploit runners can tell exactly whose data leaked.
import { env } from 'cloudflare:workers';
import { hashPassword } from './auth';

export const DEMO_USERS = [
	{
		id: 1,
		email: 'alice@brightcart.test',
		password: 'alice-demo',
		name: 'Alice Carter',
		address: '14 Orchard Lane, Bath BA1 7QX',
		phone: '07700 900111'
	},
	{
		id: 2,
		email: 'bob@brightcart.test',
		password: 'bob-demo',
		name: 'Bob Hughes',
		address: '3 Canal Street, Leeds LS2 9ZB',
		phone: '07700 900222'
	},
	{
		id: 3,
		email: 'mallory@brightcart.test',
		password: 'mallory-demo',
		name: 'Mallory Price',
		address: '88 Fen Road, Ely CB7 4MP',
		phone: '07700 900333'
	}
] as const;

export const WELCOME_VOUCHER = { code: 'WELCOME10', amount_pence: 1000 };

const PRODUCTS = [
	[1, 'Aurora Kettle', 'A 1.7 litre glass kettle with a blue LED glow.', 3499],
	[2, 'Nimbus Toaster', 'Four-slot toaster with a bagel setting.', 4299],
	[3, 'Ember Mug', 'A heated mug that keeps tea at 60°C.', 2599]
] as const;

const ORDERS = [
	// id, user, product, qty, total, card, status, internal note
	[1001, 1, 1, 1, 3499, '4417', 'Delivered', 'Customer asked for a call back about a refund.'],
	[1002, 1, 3, 2, 5198, '4417', 'Dispatched', null],
	[1003, 2, 2, 1, 4299, '9032', 'Processing', 'VIP customer - fast-track any complaint.'],
	[1004, 2, 1, 1, 3499, '9032', 'Delivered', null],
	[1005, 3, 3, 1, 2599, '5126', 'Processing', 'Card flagged by fraud check, manual review.']
] as const;

const REVIEWS = [
	[1, 1, 2, 5, 'Boils fast and the light is lovely in the morning.'],
	[2, 1, 1, 4, 'Great kettle, a bit loud.'],
	[3, 2, 2, 3, 'Toasts unevenly on the left side.']
] as const;

export async function resetDatabase() {
	const db = env.DB;
	const now = Date.now();
	const hashes = await Promise.all(DEMO_USERS.map((u) => hashPassword(u.password)));

	await db.batch([
		db.prepare('DELETE FROM audit_log'),
		db.prepare('DELETE FROM voucher_redemptions'),
		db.prepare('DELETE FROM vouchers'),
		db.prepare('DELETE FROM reviews'),
		db.prepare('DELETE FROM orders'),
		db.prepare('DELETE FROM products'),
		db.prepare('DELETE FROM sessions'),
		db.prepare('DELETE FROM users'),
		...DEMO_USERS.map((u, i) =>
			db
				.prepare(
					'INSERT INTO users (id, email, name, password_hash, address, phone, balance_pence) VALUES (?, ?, ?, ?, ?, ?, 0)'
				)
				.bind(u.id, u.email, u.name, hashes[i], u.address, u.phone)
		),
		...PRODUCTS.map((p) =>
			db.prepare('INSERT INTO products (id, name, description, price_pence) VALUES (?, ?, ?, ?)').bind(...p)
		),
		...ORDERS.map(([id, user, product, qty, total, card, status, note]) =>
			db
				.prepare(
					`INSERT INTO orders (id, user_id, product_id, quantity, total_pence, ship_address, card_last4, status, internal_note, created_at)
					 VALUES (?, ?, ?, ?, ?, (SELECT address FROM users WHERE id = ?), ?, ?, ?, ?)`
				)
				.bind(id, user, product, qty, total, user, card, status, note, now - (1006 - id) * 86_400_000)
		),
		...REVIEWS.map(([id, product, user, rating, body]) =>
			db
				.prepare('INSERT INTO reviews (id, product_id, user_id, rating, body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
				.bind(id, product, user, rating, body, now - id * 3_600_000)
		),
		db.prepare('INSERT INTO vouchers (code, amount_pence) VALUES (?, ?)').bind(
			WELCOME_VOUCHER.code,
			WELCOME_VOUCHER.amount_pence
		)
	]);
}

/** Puts the voucher and every balance back, without logging anyone out. Used between race trials. */
export async function resetVoucher() {
	const db = env.DB;
	await db.batch([
		db.prepare('DELETE FROM voucher_redemptions'),
		db.prepare('UPDATE users SET balance_pence = 0'),
		db.prepare('UPDATE vouchers SET redeemed_by = NULL, redeemed_at = NULL, claim_id = NULL')
	]);
}

/** Removes every review that was not part of the seed data (e.g. planted injection payloads). */
export async function resetReviews() {
	await env.DB.prepare('DELETE FROM reviews WHERE id > ?').bind(REVIEWS.length).run();
}

export async function ensureSeeded() {
	const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>();
	if (!row?.n) await resetDatabase();
}
