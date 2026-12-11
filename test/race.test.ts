import { beforeEach, expect, test } from 'bun:test';
import type { Database } from 'bun:sqlite';
import { resetDatabase, WELCOME_VOUCHER } from '../src/lib/server/seed';
import { redeemFixed, redeemVulnerable, type RedeemResult } from '../src/lib/server/vulns/race';
import { freshDatabase } from './support/d1';

const MALLORY = 3;
const PARALLEL = 30;
let sqlite: Database;

beforeEach(async () => {
	sqlite = freshDatabase();
	await resetDatabase();
});

function balance(userId: number) {
	return sqlite.query<{ balance_pence: number }, [number]>('SELECT balance_pence FROM users WHERE id = ?').get(userId)!
		.balance_pence;
}

function ledgerRows() {
	return sqlite.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM voucher_redemptions').get()!.n;
}

function redeemAtOnce(redeem: (userId: number, code: string) => Promise<RedeemResult>) {
	return Promise.all(Array.from({ length: PARALLEL }, () => redeem(MALLORY, WELCOME_VOUCHER.code)));
}

test('fixed: 30 simultaneous redemptions credit the voucher exactly once', async () => {
	const results = await redeemAtOnce(redeemFixed);

	expect(results.filter((r) => r.ok)).toHaveLength(1);
	expect(results.filter((r) => !r.ok && r.status === 409)).toHaveLength(PARALLEL - 1);
	expect(balance(MALLORY)).toBe(WELCOME_VOUCHER.amount_pence);
	expect(ledgerRows()).toBe(1);
});

test('fixed: two different customers racing for one voucher - only one is credited', async () => {
	const results = await Promise.all(
		[1, 2, 3, 1, 2, 3].map((userId) => redeemFixed(userId, WELCOME_VOUCHER.code))
	);

	expect(results.filter((r) => r.ok)).toHaveLength(1);
	expect(balance(1) + balance(2) + balance(3)).toBe(WELCOME_VOUCHER.amount_pence);
});

test('fixed: a voucher that has been used is refused and credits nothing', async () => {
	await redeemFixed(MALLORY, WELCOME_VOUCHER.code);
	const second = await redeemFixed(MALLORY, WELCOME_VOUCHER.code);

	expect(second).toEqual({ ok: false, status: 409, error: 'Voucher already used' });
	expect(balance(MALLORY)).toBe(WELCOME_VOUCHER.amount_pence);
});

test('fixed: an unknown code is refused and credits nothing', async () => {
	const result = await redeemFixed(MALLORY, 'NOSUCHCODE');

	expect(result).toEqual({ ok: false, status: 404, error: 'Voucher not found' });
	expect(balance(MALLORY)).toBe(0);
});

// Control: the same load against the vulnerable code must over-credit. If this ever stops
// failing the way it should, the tests above have lost the ability to detect the race.
test('control: the vulnerable code over-credits under the same load', async () => {
	const results = await redeemAtOnce(redeemVulnerable);

	expect(results.filter((r) => r.ok).length).toBeGreaterThan(1);
	expect(balance(MALLORY)).toBeGreaterThan(WELCOME_VOUCHER.amount_pence);
});
