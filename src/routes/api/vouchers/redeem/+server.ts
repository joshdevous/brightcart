import { json } from '@sveltejs/kit';
import { getMode } from '#lib/server/lab.js';
import { redeemFixed, redeemNaive, redeemVulnerable } from '#lib/server/vulns/race.js';
import type { RequestHandler } from './$types';

const IMPLEMENTATIONS = { vulnerable: redeemVulnerable, naive: redeemNaive, fixed: redeemFixed };

export const POST: RequestHandler = async ({ request, locals }) => {
	const { code } = (await request.json()) as { code?: string };
	if (typeof code !== 'string' || !code.trim()) return json({ error: 'Enter a voucher code' }, { status: 400 });

	const result = await IMPLEMENTATIONS[await getMode('race')](locals.user!.id, code.trim().toUpperCase());
	return result.ok ? json(result) : json({ error: result.error }, { status: result.status });
};
