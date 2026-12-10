import { json } from '@sveltejs/kit';
import { audit, getMode } from '#lib/server/lab.js';
import { PreviewError, previewFixed, previewNaive, previewVulnerable } from '#lib/server/vulns/ssrf.js';
import type { RequestHandler } from './$types';

const IMPLEMENTATIONS = { vulnerable: previewVulnerable, naive: previewNaive, fixed: previewFixed };

export const POST: RequestHandler = async ({ request, locals }) => {
	const { url } = (await request.json()) as { url?: string };
	if (typeof url !== 'string' || !url.trim()) return json({ error: 'Paste a link' }, { status: 400 });

	const mode = await getMode('ssrf');
	try {
		const preview = await IMPLEMENTATIONS[mode](url.trim());
		await audit(locals.user!.id, 'link_preview', { mode, url, final_url: preview.final_url });
		return json(preview);
	} catch (e) {
		await audit(locals.user!.id, 'link_preview_rejected', { mode, url, reason: String(e) });
		const message = e instanceof PreviewError ? e.message : 'Could not fetch that link';
		return json({ error: message }, { status: 400 });
	}
};
