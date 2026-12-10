import { getModes } from '#lib/server/lab.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => ({
	user: locals.user,
	modes: locals.user ? await getModes() : null
});
