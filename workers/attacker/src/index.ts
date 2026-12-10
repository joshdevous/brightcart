// brightcart-attacker: stands in for a server the attacker controls. Not part of Brightcart.
//   GET /x.png?d=...   logs the request and returns a 1x1 image (the exfiltration sink)
//   GET /r?to=URL      redirects to URL (used to slip past the naive SSRF deny-list)
//   GET /              live log of everything received
//   GET /log.json      the same log as JSON, for the exploit runners
//   POST /clear        empties the log

interface Env {
	DB: D1Database;
}

const PIXEL = Uint8Array.from(
	atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'),
	(c) => c.charCodeAt(0)
);

let ready = false;

async function ensureTable(db: D1Database) {
	if (ready) return;
	await db
		.prepare(
			'CREATE TABLE IF NOT EXISTS hits (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, path TEXT, query TEXT, ua TEXT, referer TEXT)'
		)
		.run();
	ready = true;
}

const escape = (s: unknown) =>
	String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		await ensureTable(env.DB);
		const url = new URL(request.url);

		if (url.pathname === '/r') {
			return new Response(null, { status: 302, headers: { location: url.searchParams.get('to') ?? '/' } });
		}

		if (url.pathname === '/clear' && request.method === 'POST') {
			await env.DB.prepare('DELETE FROM hits').run();
			return new Response('cleared');
		}

		const { results } = await env.DB.prepare('SELECT * FROM hits ORDER BY id DESC LIMIT 100').all<{
			at: number;
			path: string;
			query: string;
			ua: string;
			referer: string;
		}>();

		if (url.pathname === '/log.json') {
			return Response.json(results, { headers: { 'access-control-allow-origin': '*' } });
		}

		if (url.pathname === '/') {
			const rows = results
				.map(
					(h) =>
						`<tr><td>${new Date(h.at).toISOString().slice(11, 19)}</td><td>${escape(h.path)}</td><td><code>${escape(decodeURIComponent(h.query))}</code></td><td>${escape(h.referer)}</td></tr>`
				)
				.join('');
			return new Response(
				`<!doctype html><meta http-equiv="refresh" content="2"><title>attacker log</title>
				<style>body{font:14px ui-monospace,monospace;background:#111;color:#e5e5e5;margin:2rem}td,th{padding:.3rem .6rem;border-bottom:1px solid #333;text-align:left;vertical-align:top}code{color:#f87171;white-space:pre-wrap;word-break:break-all}</style>
				<h1>attacker.example – received requests</h1><table><tr><th>time</th><th>path</th><th>data</th><th>referer</th></tr>${rows || '<tr><td colspan=4>nothing yet</td></tr>'}</table>`,
				{ headers: { 'content-type': 'text/html; charset=utf-8' } }
			);
		}

		// Anything else is a capture: record it and answer with a transparent pixel.
		await env.DB.prepare('INSERT INTO hits (at, path, query, ua, referer) VALUES (?, ?, ?, ?, ?)')
			.bind(Date.now(), url.pathname, url.search.slice(1), request.headers.get('user-agent'), request.headers.get('referer'))
			.run();
		return new Response(PIXEL, { headers: { 'content-type': 'image/gif', 'cache-control': 'no-store' } });
	}
} satisfies ExportedHandler<Env>;
