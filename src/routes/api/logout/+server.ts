import { logout } from '#lib/server/auth.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ cookies }) => {
	await logout(cookies);
	return new Response(null, { status: 303, headers: { location: '/login' } });
};
