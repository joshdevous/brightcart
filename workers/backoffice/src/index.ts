// brightcart-backoffice: the "internal network" service.
// It has no public route (workers_dev false, no routes), so the internet cannot reach it. The
// storefront reaches it through a service binding as http://backoffice.internal. It does no
// authentication of its own because "only our own servers can reach it" - the implicit-trust
// assumption that SSRF breaks.

interface Env {
	DB: D1Database;
}

const json = (data: unknown) =>
	new Response(JSON.stringify(data, null, 2), { headers: { 'content-type': 'application/json' } });

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);

		// Legitimate internal use: the storefront asks for stock levels.
		if (url.pathname === '/stock') {
			const id = Number(url.searchParams.get('product'));
			return json({ product: id, in_stock: (id * 37) % 50 + 3 });
		}

		if (url.pathname === '/admin/config') {
			return json({
				service: 'brightcart-backoffice',
				environment: 'production',
				payment_provider_key: 'bc_live_DEMO_ONLY_7f3a9c2e51d84b06',
				refund_approval_override: 'REFUND-OVERRIDE-2291',
				smtp_password: 'DEMO-ONLY-smtp-Kettle!2026',
				note: 'Internal only. Not reachable from the internet.'
			});
		}

		if (url.pathname === '/admin/customers') {
			const { results } = await env.DB.prepare(
				'SELECT id, name, email, phone, address, balance_pence FROM users ORDER BY id'
			).all();
			return json({ exported_at: new Date().toISOString(), customers: results });
		}

		return json({ service: 'brightcart-backoffice', routes: ['/stock', '/admin/config', '/admin/customers'] });
	}
} satisfies ExportedHandler<Env>;
