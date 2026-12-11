import { json } from '@sveltejs/kit';
import { getMode } from '#lib/server/lab.js';
import { redeemFixed, redeemNaive, redeemVulnerable } from '#lib/server/vulns/race.js';
import type { RequestHandler } from './$types';

const IMPLEMENTATIONS = { vulnerable: redeemVulnerable, naive: redeemNaive, fixed: redeemFixed };

// Lab instrumentation: a random id per running copy (isolate) of the Worker, sent back in a
// header. It lets the race runner show how many separate copies served one burst of requests,
// which is what decides whether an in-memory lock can work. Set on first use because Workers
// do not allow random values at module load.
let isolateId = '';

export const POST: RequestHandler = async ({ request, locals }) => {
	isolateId ||= crypto.randomUUID().slice(0, 8);
	const headers = { 'x-isolate': isolateId };
	const { code } = (await request.json()) as { code?: string };
	if (typeof code !== 'string' || !code.trim()) return json({ error: 'Enter a voucher code' }, { status: 400, headers });

	const result = await IMPLEMENTATIONS[await getMode('race')](locals.user!.id, code.trim().toUpperCase());
	return result.ok ? json(result, { headers }) : json({ error: result.error }, { status: result.status, headers });
};
