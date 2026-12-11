// Sends every review bundle to a Workers AI model and saves the raw replies.
// Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the environment.
//
//   bun review/run-workers-ai.ts [--runs=3] [--model=@cf/meta/llama-3.3-70b-instruct-fp8-fast]
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const arg = (name: string, fallback: string) =>
	process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback;

const MODEL = arg('model', '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
const RUNS = Number(arg('runs', '3'));
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = process.env;
if (!token || !account) throw new Error('Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID');

const bundles = new URL('bundles/', import.meta.url);
const out = new URL(`../evidence/ai-review/${MODEL.split('/').pop()}/`, import.meta.url);
mkdirSync(out, { recursive: true });

for (const name of readdirSync(bundles).sort()) {
	const prompt = readFileSync(new URL(`${name}/PROMPT.md`, bundles), 'utf8');
	for (let run = 1; run <= RUNS; run++) {
		const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`, {
			method: 'POST',
			headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
			body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], max_tokens: 2000 })
		});
		const body = (await res.json()) as { result?: { response?: unknown; choices?: { message: { content: string } }[] }; errors?: unknown };
		const reply = body.result?.choices?.[0]?.message.content ?? body.result?.response;
		if (!res.ok || reply === undefined) throw new Error(`${name} run ${run}: ${res.status} ${JSON.stringify(body.errors)}`);
		// Workers AI sometimes returns already-parsed JSON for a JSON-looking reply.
		const text = typeof reply === 'string' ? reply : JSON.stringify(reply, null, 2);
		writeFileSync(new URL(`${name}-${run}.txt`, out), text);
		console.log(`${name} run ${run}: ${text.length} chars`);
	}
}
