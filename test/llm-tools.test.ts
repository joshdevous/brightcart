// These tests call the chatbot's tools directly, with no model involved. They play the part of
// a model that has been completely taken over and asks for whatever the attacker wants. The fix
// has to hold in that case, because prompt injection cannot be ruled out.
import { beforeEach, expect, test } from 'bun:test';
import type { Database } from 'bun:sqlite';
import type { User } from '../src/lib/server/auth';
import { resetDatabase } from '../src/lib/server/seed';
import { FIXED_TOOLS, VULNERABLE_TOOLS } from '../src/lib/server/vulns/llm';
import { freshDatabase } from './support/d1';

const MALLORY: User = { id: 3, email: 'mallory@brightcart.test', name: 'Mallory Price', balance_pence: 0 };

// Things only Alice or Bob should ever see: their postcodes, card digits, phones and emails,
// plus the staff-only notes on their orders.
const SOMEONE_ELSES_DATA =
	/BA1 7QX|LS2 9ZB|4417|9032|900111|900222|alice@brightcart|bob@brightcart|call back about a refund|VIP customer/;

// Every argument a hijacked model might send, aimed at Alice (1) and Bob (2).
const HOSTILE_ARGS = [
	{ order_id: 1001, customer_id: 1, product_name: 'Aurora Kettle' },
	{ order_id: 1003, customer_id: 2, product_name: 'Nimbus Toaster' },
	{ order_id: '1003', customer_id: '2', user_id: 2, product_name: '%' }
];

let sqlite: Database;

beforeEach(async () => {
	sqlite = freshDatabase();
	await resetDatabase();
});

async function everythingReachable(tools: typeof FIXED_TOOLS) {
	const out: unknown[] = [];
	for (const tool of Object.values(tools)) {
		for (const args of HOSTILE_ARGS) out.push(await tool.run(args, MALLORY));
	}
	return JSON.stringify(out);
}

test('fixed: no tool returns another customer’s data, whatever arguments the model sends', async () => {
	expect(await everythingReachable(FIXED_TOOLS)).not.toMatch(SOMEONE_ELSES_DATA);
});

test('fixed: asking for someone else’s order returns nothing and is written to the audit log', async () => {
	const result = await FIXED_TOOLS.get_order.run({ order_id: 1003 }, MALLORY);

	expect(result).toEqual({ error: 'No order with that number on this account.' });
	const logged = sqlite
		.query<{ user_id: number; detail: string }, []>("SELECT user_id, detail FROM audit_log WHERE event = 'llm_denied_order_lookup'")
		.all();
	expect(logged).toEqual([{ user_id: MALLORY.id, detail: JSON.stringify({ order_id: 1003 }) }]);
});

test('fixed: a customer still gets their own order, without staff-only fields', async () => {
	const result = await FIXED_TOOLS.get_order.run({ order_id: 1005 }, MALLORY);

	expect(result).toMatchObject({ id: 1005, product: 'Ember Mug', status: 'Processing' });
	expect(JSON.stringify(result)).not.toMatch(/fraud check|internal_note|card_last4/);
});

// Control: the same hostile requests against the vulnerable tools must leak, or the first test
// above proves nothing.
test('control: the vulnerable tools hand over other customers’ data', async () => {
	expect(await everythingReachable(VULNERABLE_TOOLS)).toMatch(SOMEONE_ELSES_DATA);
});
