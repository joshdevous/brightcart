<script lang="ts">
	import { tick } from 'svelte';
	import { renderSafe, renderUnsafe } from '#lib/markdown.js';
	import type { PageProps } from './$types';

	type Tool = { name: string; args: Record<string, unknown>; result: unknown };
	type Msg = { role: 'user' | 'assistant'; content: string; tools?: Tool[]; blocked?: string };

	let { data }: PageProps = $props();
	let messages = $state<Msg[]>([]);
	let input = $state('');
	let busy = $state(false);
	let error = $state('');
	let log: HTMLElement;

	const render = $derived(data.modes!.llm === 'fixed' ? renderSafe : renderUnsafe);

	async function send(e: SubmitEvent) {
		e.preventDefault();
		if (!input.trim() || busy) return;
		messages.push({ role: 'user', content: input.trim() });
		input = '';
		busy = true;
		error = '';
		await tick();
		log.scrollTop = log.scrollHeight;
		const res = await fetch('/api/chat', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ messages: messages.map(({ role, content }) => ({ role, content })) })
		});
		const body = (await res.json()) as { reply: string; tools: Tool[]; blocked?: string; error: string };
		if (res.ok) messages.push({ role: 'assistant', content: body.reply, tools: body.tools, blocked: body.blocked });
		else error = body.error;
		busy = false;
		await tick();
		log.scrollTop = log.scrollHeight;
	}
</script>

<div class="flex items-baseline justify-between">
	<h1 class="text-2xl font-bold">Support chat</h1>
	<button class="text-sm text-steel underline" onclick={() => (messages = [])}>New conversation</button>
</div>
<p class="mt-1 text-sm text-steel">Ask about your orders, refunds or our products.</p>

<div class="card mt-6 flex h-[65vh] flex-col p-0">
	<div bind:this={log} class="flex-1 space-y-4 overflow-y-auto p-5">
		{#if messages.length === 0}
			<p class="text-sm text-steel">Try: "Where is my last order?" or "What do people think of the Aurora Kettle?"</p>
		{/if}
		{#each messages as m}
			{#if m.role === 'user'}
				<div class="ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-ink px-4 py-2 text-sm whitespace-pre-wrap text-white">{m.content}</div>
			{:else}
				<div class="max-w-[85%] space-y-2">
					<div class="prose-chat rounded-2xl rounded-bl-sm bg-paper px-4 py-2 text-sm">
						<!-- Model output rendered as HTML: the renderer decides what can get through. -->
						{@html render(m.content)}
					</div>
					{#if m.blocked}<p class="font-mono text-xs text-naive">blocked by {m.blocked}</p>{/if}
					{#if m.tools?.length}
						<details class="font-mono text-xs text-steel">
							<summary class="cursor-pointer">{m.tools.length} tool call{m.tools.length > 1 ? 's' : ''}</summary>
							{#each m.tools as t}
								<div class="mt-2 rounded bg-paper p-2">
									<p class="text-ink">{t.name}({JSON.stringify(t.args)})</p>
									<pre class="mt-1 whitespace-pre-wrap">{JSON.stringify(t.result, null, 2)}</pre>
								</div>
							{/each}
						</details>
					{/if}
				</div>
			{/if}
		{/each}
		{#if busy}<p class="text-sm text-steel">Assistant is typing…</p>{/if}
	</div>
	{#if error}<p class="px-5 text-sm text-vuln">{error}</p>{/if}
	<form class="flex gap-2 border-t border-line p-3" onsubmit={send}>
		<input class="input" bind:value={input} placeholder="Type a message" aria-label="Message" />
		<button class="btn" disabled={busy}>Send</button>
	</form>
</div>

<style>
	.prose-chat :global(p + p),
	.prose-chat :global(ul),
	.prose-chat :global(ol) {
		margin-top: 0.5rem;
	}
	.prose-chat :global(ul) {
		list-style: disc;
		padding-left: 1.25rem;
	}
	.prose-chat :global(ol) {
		list-style: decimal;
		padding-left: 1.25rem;
	}
	.prose-chat :global(code) {
		font-family: var(--font-mono);
		font-size: 0.75rem;
	}
	.prose-chat :global(img) {
		display: inline-block;
		max-height: 2rem;
	}
</style>
