import { json } from '@sveltejs/kit';
import { getModes, MODES, setMode, VULNS, type Mode, type Vuln } from '#lib/server/lab.js';
import { resetDatabase, resetReviews, resetVoucher } from '#lib/server/seed.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => json(await getModes());

export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json()) as { vuln?: Vuln; mode?: Mode; action?: string };
	if (body.action === 'reset') {
		await resetDatabase();
		return json({ ok: true, note: 'All data reset; everyone is signed out.' });
	}
	if (body.action === 'reset-voucher') {
		await resetVoucher();
		return json({ ok: true });
	}
	if (body.action === 'reset-reviews') {
		await resetReviews();
		return json({ ok: true });
	}
	if (!VULNS.includes(body.vuln!) || !MODES.includes(body.mode!)) {
		return json({ error: 'Unknown vulnerability or mode' }, { status: 400 });
	}
	await setMode(body.vuln!, body.mode!);
	return json(await getModes());
};
