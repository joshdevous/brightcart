import { env } from 'cloudflare:workers';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const { results: auditLog } = await env.DB.prepare(
		`SELECT a.at, a.event, a.detail, u.name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
		 ORDER BY a.id DESC LIMIT 40`
	).all<{ at: number; event: string; detail: string; name: string | null }>();
	return { auditLog };
};
