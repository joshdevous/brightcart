import { json } from '@sveltejs/kit';
import { getMode } from '#lib/server/lab.js';
import { chat, type ChatMessage } from '#lib/server/vulns/llm.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const { messages } = (await request.json()) as { messages?: ChatMessage[] };
	const history = (Array.isArray(messages) ? messages : [])
		.filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
		.slice(-20)
		.map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
	if (history.at(-1)?.role !== 'user') return json({ error: 'Send a message' }, { status: 400 });

	const mode = await getMode('llm');
	try {
		return json({ mode, ...(await chat(locals.user!, history, mode)) });
	} catch (e) {
		console.error('chat failed', e);
		return json({ error: 'The assistant is unavailable right now' }, { status: 502 });
	}
};
