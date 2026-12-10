// The app's general-purpose outbound HTTP helper. It knows about the "internal network": any
// host ending in .internal is routed to a private Worker through a service binding instead of
// the public internet. That Worker has no public route at all, so this helper is the only door
// to it. This mirrors a VPC or Kubernetes cluster, where http://backoffice.internal resolves
// only from inside.
import { env } from 'cloudflare:workers';

const INTERNAL_SERVICES: Record<string, () => Fetcher> = {
	'backoffice.internal': () => env.BACKOFFICE
};

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

/** Fetch a URL, resolving internal hostnames and following up to 5 redirects. */
export async function serverFetch(input: string, hops = 0): Promise<Response> {
	const url = new URL(input);
	// Like DNS, treat "backoffice.internal." (trailing dot, fully qualified) as the same host.
	const host = url.hostname.replace(/\.$/, '');
	const internal = INTERNAL_SERVICES[host];
	const res = internal
		? await internal().fetch(url.toString(), { redirect: 'manual' })
		: await fetch(url.toString(), { redirect: 'manual' });

	const location = res.headers.get('location');
	if (REDIRECTS.has(res.status) && location && hops < 5) {
		return serverFetch(new URL(location, url).toString(), hops + 1);
	}
	return res;
}
