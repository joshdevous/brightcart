// Login and sessions. Not one of the three lab vulnerabilities: this part is meant to be
// done properly, so the three deliberate flaws stand out on their own.
import { env } from 'cloudflare:workers';
import type { Cookies } from '@sveltejs/kit';

const ITERATIONS = 100_000;
const SESSION_COOKIE = 'bc_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;

export type User = {
	id: number;
	email: string;
	name: string;
	balance_pence: number;
};

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer | Uint8Array): string {
	return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
	return new Uint8Array(hex.match(/../g)!.map((h) => parseInt(h, 16)));
}

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
	const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
		'deriveBits'
	]);
	return crypto.subtle.deriveBits(
		{ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS },
		key,
		256
	);
}

export async function hashPassword(password: string): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	return `pbkdf2$${ITERATIONS}$${toHex(salt)}$${toHex(await pbkdf2(password, salt))}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const [, , saltHex, hashHex] = stored.split('$');
	const actual = new Uint8Array(await pbkdf2(password, fromHex(saltHex)));
	const expected = fromHex(hashHex);
	// Constant-time comparison.
	let diff = actual.length ^ expected.length;
	for (let i = 0; i < expected.length; i++) diff |= actual[i] ^ expected[i];
	return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
	return toHex(await crypto.subtle.digest('SHA-256', enc.encode(value)));
}

export async function login(email: string, password: string, cookies: Cookies, secure: boolean) {
	const row = await env.DB.prepare('SELECT id, password_hash FROM users WHERE email = ?')
		.bind(email.trim().toLowerCase())
		.first<{ id: number; password_hash: string }>();
	if (!row || !(await verifyPassword(password, row.password_hash))) return false;

	const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
	const expires = Date.now() + SESSION_TTL_MS;
	await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
		.bind(await sha256Hex(token), row.id, expires)
		.run();
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		expires: new Date(expires)
	});
	return true;
}

export async function logout(cookies: Cookies) {
	const token = cookies.get(SESSION_COOKIE);
	if (token) {
		await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
			.bind(await sha256Hex(token))
			.run();
	}
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

export async function userFromCookies(cookies: Cookies): Promise<User | null> {
	const token = cookies.get(SESSION_COOKIE);
	if (!token) return null;
	return env.DB.prepare(
		`SELECT u.id, u.email, u.name, u.balance_pence
		 FROM sessions s JOIN users u ON u.id = s.user_id
		 WHERE s.token_hash = ? AND s.expires_at > ?`
	)
		.bind(await sha256Hex(token), Date.now())
		.first<User>();
}
