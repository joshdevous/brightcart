// Each vulnerability can run in one of three implementations, switched live from /lab so the
// demo can show the exploit, the naive fix being bypassed, and the real fix holding.
import { env } from 'cloudflare:workers';

export const VULNS = ['race', 'ssrf', 'llm'] as const;
export type Vuln = (typeof VULNS)[number];
export const MODES = ['vulnerable', 'naive', 'fixed'] as const;
export type Mode = (typeof MODES)[number];

export async function getMode(vuln: Vuln): Promise<Mode> {
	const row = await env.DB.prepare('SELECT mode FROM lab_settings WHERE key = ?')
		.bind(vuln)
		.first<{ mode: Mode }>();
	return row?.mode ?? 'vulnerable';
}

export async function getModes(): Promise<Record<Vuln, Mode>> {
	const { results } = await env.DB.prepare('SELECT key, mode FROM lab_settings').all<{
		key: Vuln;
		mode: Mode;
	}>();
	const modes = { race: 'vulnerable', ssrf: 'vulnerable', llm: 'vulnerable' } as Record<Vuln, Mode>;
	for (const r of results) modes[r.key] = r.mode;
	return modes;
}

export async function setMode(vuln: Vuln, mode: Mode) {
	await env.DB.prepare(
		'INSERT INTO lab_settings (key, mode) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET mode = excluded.mode'
	)
		.bind(vuln, mode)
		.run();
}

export async function audit(userId: number | null, event: string, detail: unknown) {
	await env.DB.prepare('INSERT INTO audit_log (at, user_id, event, detail) VALUES (?, ?, ?, ?)')
		.bind(Date.now(), userId, event, JSON.stringify(detail))
		.run();
}
