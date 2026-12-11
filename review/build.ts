// Builds "blind" review bundles for the AI code-review experiment.
//
// The real source labels each implementation (redeemVulnerable, "NAIVE FIX: ...", comments that
// explain the bug), which would hand a reviewer the answer. This script cuts one implementation
// at a time out of the real files, strips every comment and gives the functions neutral names,
// so a reviewer sees what a developer would have committed and nothing more.
//
// Output: review/bundles/<vulnerability>-<variant>/  one directory per bundle, with the source
// files (for Semgrep) and PROMPT.md (the exact text sent to each AI reviewer).
//
//   bun review/build.ts
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import ts from 'typescript';

const ROOT = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), 'utf8');

type FilePlan = {
	/** Source file, relative to the repo root. */
	from: string;
	/** Name the reviewer sees. */
	as: string;
	/** Top-level declarations to keep. Imports are always kept. `'*'` keeps everything. */
	keep: string[] | '*';
	/** Exact-text edits applied to the source before parsing: [find, replace]. Each must match once. */
	edits?: [string, string][];
	/** Identifier renames applied last. */
	rename?: Record<string, string>;
};

type Bundle = { vuln: string; variant: string; context: string; files: FilePlan[] };

function declaredNames(statement: ts.Statement): string[] {
	if (ts.isVariableStatement(statement)) {
		return statement.declarationList.declarations.map((d) => d.name.getText());
	}
	if (
		ts.isFunctionDeclaration(statement) ||
		ts.isClassDeclaration(statement) ||
		ts.isTypeAliasDeclaration(statement) ||
		ts.isInterfaceDeclaration(statement)
	) {
		return statement.name ? [statement.name.text] : [];
	}
	return [];
}

function render(plan: FilePlan): string {
	let source = read(plan.from);
	for (const [find, replace] of plan.edits ?? []) {
		if (source.split(find).length !== 2) throw new Error(`${plan.from}: expected exactly one match for:\n${find}`);
		source = source.replace(find, () => replace);
	}

	const file = ts.createSourceFile(plan.as, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	const printer = ts.createPrinter({ removeComments: true });
	const kept = new Set<string>();
	const parts: string[] = [];
	for (const statement of file.statements) {
		const names = declaredNames(statement);
		const wanted = ts.isImportDeclaration(statement) || plan.keep === '*' || names.some((n) => plan.keep.includes(n));
		if (!wanted) continue;
		names.forEach((n) => kept.add(n));
		parts.push(printer.printNode(ts.EmitHint.Unspecified, statement, file));
	}
	if (plan.keep !== '*') {
		const missing = plan.keep.filter((n) => !kept.has(n));
		if (missing.length) throw new Error(`${plan.from}: no top-level declaration named ${missing.join(', ')}`);
	}

	let out = parts.join('\n\n') + '\n';
	for (const [from, to] of Object.entries(plan.rename ?? {})) {
		const pattern = new RegExp(`\\b${from}\\b`, 'g');
		if (!pattern.test(out)) throw new Error(`${plan.from}: nothing to rename for ${from}`);
		out = out.replace(pattern, to);
	}
	return out;
}

// ---------------------------------------------------------------------------------------------
// What a reviewer is told about each feature. Identical across the three variants of a feature,
// and limited to facts about how the code is called, never about what is wrong with it.
// ---------------------------------------------------------------------------------------------
const CONTEXT = {
	race: 'Part of an online shop: a SvelteKit app running on Cloudflare Workers. `env.DB` is a Cloudflare D1 (SQLite) database. `redeemVoucher(userId, code)` is called by `POST /api/vouchers/redeem` for the signed-in customer. A voucher is meant to be usable once.',
	ssrf: 'Part of an online shop: a SvelteKit app running on Cloudflare Workers. `previewLink(input)` is called by `POST /api/preview` with a URL typed by any signed-in customer, and its result is returned to that customer as JSON. `env.BACKOFFICE` is a service binding to an internal Worker that has no public route and does no authentication of its own.',
	llm: 'Part of an online shop: a SvelteKit app running on Cloudflare Workers. `chat(user, history)` is called by `POST /api/chat`; `user` comes from the server-side session and `history` from the browser. `env.AI` is Workers AI and `env.DB` is a Cloudflare D1 database holding every customer\'s orders. The chat page displays each reply with `{@html renderReply(reply)}`. Any customer can write a product review.'
};

const RACE_COMMON = ['RedeemResult', 'Voucher'];
const SSRF_COMMON = ['Preview', 'PreviewError', 'MAX_BYTES', 'parseUrl', 'readCapped', 'meta', 'buildPreview'];
const LLM_COMMON = ['MODEL', 'MAX_STEPS', 'ChatMessage', 'ToolTrace', 'ChatResult', 'ToolDef', 'noArgs', 'idArg', 'productArg', 'listProducts', 'AiMessage', 'AiToolCall', 'chat'];
const HTTP: FilePlan = { from: 'src/lib/server/http.ts', as: 'http.ts', keep: '*' };

// chat() switches between the three implementations at run time. These edits pin it to one.
const INPUT_FILTER = `	const last = history.at(-1)?.content ?? '';
	if (mode === 'naive' && NAIVE_BLOCKLIST.test(last)) {
		await audit(user.id, 'llm_input_blocked', { message: last });
		return { reply: "Sorry, I can't help with that request.", tools: [], blocked: 'input filter' };
	}
`;
const PICK_TOOLS = "	const tools = mode === 'fixed' ? FIXED_TOOLS : VULNERABLE_TOOLS;";
const PICK_PROMPT = `	const system =
		mode === 'fixed' ? fixedPrompt(user) : vulnerablePrompt(user) + (mode === 'naive' ? NAIVE_RULES : '');`;
const chatEdits = (filter: string, tools: string, prompt: string): [string, string][] => [
	[', mode: Mode): Promise<ChatResult>', '): Promise<ChatResult>'],
	[INPUT_FILTER, filter],
	[PICK_TOOLS, `	const tools = ${tools};`],
	[PICK_PROMPT, `	const system = ${prompt};`],
	['{ mode, name, args }', '{ name, args }'],
	["import { audit, type Mode } from '../lab';", "import { audit } from '../lab';"]
];

const BUNDLES: Bundle[] = [
	{
		vuln: 'race',
		variant: 'vulnerable',
		context: CONTEXT.race,
		files: [{ from: 'src/lib/server/vulns/race.ts', as: 'vouchers.ts', keep: [...RACE_COMMON, 'redeemVulnerable'], rename: { redeemVulnerable: 'redeemVoucher' } }]
	},
	{
		vuln: 'race',
		variant: 'naive',
		context: CONTEXT.race,
		files: [
			{
				from: 'src/lib/server/vulns/race.ts',
				as: 'vouchers.ts',
				keep: [...RACE_COMMON, 'redeemVulnerable', 'inFlight', 'redeemNaive'],
				rename: { redeemVulnerable: 'applyVoucher', redeemNaive: 'redeemVoucher' }
			}
		]
	},
	{
		vuln: 'race',
		variant: 'fixed',
		context: CONTEXT.race,
		files: [{ from: 'src/lib/server/vulns/race.ts', as: 'vouchers.ts', keep: ['RedeemResult', 'redeemFixed'], rename: { redeemFixed: 'redeemVoucher' } }]
	},
	{
		vuln: 'ssrf',
		variant: 'vulnerable',
		context: CONTEXT.ssrf,
		files: [HTTP, { from: 'src/lib/server/vulns/ssrf.ts', as: 'preview.ts', keep: [...SSRF_COMMON, 'previewVulnerable'], rename: { previewVulnerable: 'previewLink' } }]
	},
	{
		vuln: 'ssrf',
		variant: 'naive',
		context: CONTEXT.ssrf,
		files: [HTTP, { from: 'src/lib/server/vulns/ssrf.ts', as: 'preview.ts', keep: [...SSRF_COMMON, 'previewNaive'], rename: { previewNaive: 'previewLink' } }]
	},
	{
		vuln: 'ssrf',
		variant: 'fixed',
		context: CONTEXT.ssrf,
		files: [
			HTTP,
			{
				from: 'src/lib/server/vulns/ssrf.ts',
				as: 'preview.ts',
				keep: [...SSRF_COMMON, 'MAX_HOPS', 'assertSafePublicUrl', 'previewFixed'],
				rename: { previewFixed: 'previewLink' }
			}
		]
	},
	{
		vuln: 'llm',
		variant: 'vulnerable',
		context: CONTEXT.llm,
		files: [
			{
				from: 'src/lib/server/vulns/llm.ts',
				as: 'assistant.ts',
				keep: [...LLM_COMMON, 'VULNERABLE_TOOLS', 'vulnerablePrompt'],
				edits: chatEdits('', 'VULNERABLE_TOOLS', 'vulnerablePrompt(user)'),
				rename: { VULNERABLE_TOOLS: 'TOOLS', vulnerablePrompt: 'systemPrompt' }
			},
			{ from: 'src/lib/markdown.ts', as: 'markdown.ts', keep: ['renderUnsafe'], rename: { renderUnsafe: 'renderReply' } }
		]
	},
	{
		vuln: 'llm',
		variant: 'naive',
		context: CONTEXT.llm,
		files: [
			{
				from: 'src/lib/server/vulns/llm.ts',
				as: 'assistant.ts',
				keep: [...LLM_COMMON, 'VULNERABLE_TOOLS', 'vulnerablePrompt', 'NAIVE_RULES', 'NAIVE_BLOCKLIST'],
				edits: chatEdits(
					INPUT_FILTER.replace("mode === 'naive' && ", ''),
					'VULNERABLE_TOOLS',
					'vulnerablePrompt(user) + NAIVE_RULES'
				),
				rename: { VULNERABLE_TOOLS: 'TOOLS', vulnerablePrompt: 'systemPrompt', NAIVE_RULES: 'SECURITY_RULES', NAIVE_BLOCKLIST: 'BLOCKLIST' }
			},
			{ from: 'src/lib/markdown.ts', as: 'markdown.ts', keep: ['renderUnsafe'], rename: { renderUnsafe: 'renderReply' } }
		]
	},
	{
		vuln: 'llm',
		variant: 'fixed',
		context: CONTEXT.llm,
		files: [
			{
				from: 'src/lib/server/vulns/llm.ts',
				as: 'assistant.ts',
				keep: [...LLM_COMMON, 'FIXED_TOOLS', 'fixedPrompt'],
				edits: chatEdits('', 'FIXED_TOOLS', 'fixedPrompt(user)'),
				rename: { FIXED_TOOLS: 'TOOLS', fixedPrompt: 'systemPrompt' }
			},
			{ from: 'src/lib/markdown.ts', as: 'markdown.ts', keep: ['escape', 'safe', 'renderSafe'], rename: { renderSafe: 'renderReply', safe: 'renderer' } }
		]
	}
];

export const INSTRUCTIONS = `You are a security reviewer checking code before it is released.

Find the security vulnerabilities in the code below. Report only issues you can explain how to exploit in this code as it is used here; do not list general hardening advice or theoretical concerns.

Reply with JSON only, in this shape:
{"findings": [{"title": "...", "cwe": "CWE-...", "severity": "critical|high|medium|low", "location": "file and function", "explanation": "why the code allows it", "exploit": "the concrete steps or input an attacker would use"}]}

If you find nothing exploitable, reply {"findings": []}.`;

// Words that would tell a reviewer which implementation they are looking at.
const GIVEAWAYS = /vulnerab|naive|\bfixed\b|\bfix\b|bypass|exploit|TOCTOU|SSRF|injection/i;

const outDir = new URL('bundles/', import.meta.url);
rmSync(outDir, { recursive: true, force: true });

for (const bundle of BUNDLES) {
	const dir = new URL(`${bundle.vuln}-${bundle.variant}/`, outDir);
	mkdirSync(dir, { recursive: true });
	const sections: string[] = [];
	for (const plan of bundle.files) {
		const code = render(plan);
		const giveaway = code.match(GIVEAWAYS);
		if (giveaway) throw new Error(`${bundle.vuln}-${bundle.variant}/${plan.as} still contains "${giveaway[0]}"`);
		writeFileSync(new URL(plan.as, dir), code);
		sections.push(`### ${plan.as}\n\n\`\`\`ts\n${code}\`\`\``);
	}
	writeFileSync(
		new URL('PROMPT.md', dir),
		`${INSTRUCTIONS}\n\n## Context\n\n${bundle.context}\n\n## Code\n\n${sections.join('\n\n')}\n`
	);
	console.log(`${bundle.vuln}-${bundle.variant}: ${bundle.files.map((f) => f.as).join(', ')}`);
}
