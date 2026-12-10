// VULNERABILITY 1 - Race condition on single-use voucher redemption (CWE-362, TOCTOU).
// OWASP Top 10:2025 A06 Insecure Design.
import { env } from 'cloudflare:workers';

export type RedeemResult =
	| { ok: true; credited_pence: number }
	| { ok: false; status: 404 | 409; error: string };

type Voucher = { code: string; amount_pence: number; redeemed_by: number | null };

// ---------------------------------------------------------------------------------------------
// VULNERABLE: check, then act, as separate round trips to the database.
// Every `await` is a point where another request for the same voucher can run. Thirty requests
// sent together all read `redeemed_by = NULL` before any of them writes it, so all thirty credit
// the account.
// ---------------------------------------------------------------------------------------------
export async function redeemVulnerable(userId: number, code: string): Promise<RedeemResult> {
	const db = env.DB;
	const voucher = await db
		.prepare('SELECT code, amount_pence, redeemed_by FROM vouchers WHERE code = ?')
		.bind(code)
		.first<Voucher>();
	if (!voucher) return { ok: false, status: 404, error: 'Voucher not found' };
	if (voucher.redeemed_by !== null) return { ok: false, status: 409, error: 'Voucher already used' };

	await db
		.prepare('UPDATE users SET balance_pence = balance_pence + ? WHERE id = ?')
		.bind(voucher.amount_pence, userId)
		.run();
	await db
		.prepare('INSERT INTO voucher_redemptions (code, user_id, amount_pence, created_at) VALUES (?, ?, ?, ?)')
		.bind(code, userId, voucher.amount_pence, Date.now())
		.run();
	await db
		.prepare('UPDATE vouchers SET redeemed_by = ?, redeemed_at = ? WHERE code = ?')
		.bind(userId, Date.now(), code)
		.run();
	return { ok: true, credited_pence: voucher.amount_pence };
}

// ---------------------------------------------------------------------------------------------
// NAIVE FIX: an in-memory lock. It holds under `vite dev` and in a single-instance test, because
// every request shares one JavaScript isolate. In production Cloudflare runs the Worker in many
// isolates across many machines, each with its own empty `inFlight` set, so concurrent requests
// that land on different isolates still race. The lock is in the wrong place: the shared state
// is the database, so the guarantee has to be in the database too.
// ---------------------------------------------------------------------------------------------
const inFlight = new Set<string>();

export async function redeemNaive(userId: number, code: string): Promise<RedeemResult> {
	if (inFlight.has(code)) return { ok: false, status: 409, error: 'Voucher is being redeemed' };
	inFlight.add(code);
	try {
		return await redeemVulnerable(userId, code);
	} finally {
		inFlight.delete(code);
	}
}

// ---------------------------------------------------------------------------------------------
// FIXED: one atomic transaction, with the check inside the write.
// D1 runs a batch as a single SQL transaction. The first statement only matches a voucher that
// is still unclaimed and stamps it with this request's random claim id. The credit and the ledger
// entry only apply where that claim id is present, so if another request won the claim, both
// statements change nothing. Exactly one request can see `changes === 1`.
// ---------------------------------------------------------------------------------------------
export async function redeemFixed(userId: number, code: string): Promise<RedeemResult> {
	const db = env.DB;
	const claimId = crypto.randomUUID();
	const now = Date.now();

	const [claim] = await db.batch([
		db
			.prepare(
				'UPDATE vouchers SET redeemed_by = ?, redeemed_at = ?, claim_id = ? WHERE code = ? AND redeemed_by IS NULL'
			)
			.bind(userId, now, claimId, code),
		db
			.prepare(
				`UPDATE users SET balance_pence = balance_pence +
				   COALESCE((SELECT amount_pence FROM vouchers WHERE code = ? AND claim_id = ?), 0)
				 WHERE id = ?`
			)
			.bind(code, claimId, userId),
		db
			.prepare(
				`INSERT INTO voucher_redemptions (code, user_id, amount_pence, created_at)
				 SELECT code, ?, amount_pence, ? FROM vouchers WHERE code = ? AND claim_id = ?`
			)
			.bind(userId, now, code, claimId)
	]);

	if (claim.meta.changes === 1) {
		const v = await db
			.prepare('SELECT amount_pence FROM vouchers WHERE code = ?')
			.bind(code)
			.first<{ amount_pence: number }>();
		return { ok: true, credited_pence: v!.amount_pence };
	}
	const exists = await db.prepare('SELECT 1 FROM vouchers WHERE code = ?').bind(code).first();
	return exists
		? { ok: false, status: 409, error: 'Voucher already used' }
		: { ok: false, status: 404, error: 'Voucher not found' };
}
