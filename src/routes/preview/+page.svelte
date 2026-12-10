<script lang="ts">
	type Preview = {
		final_url: string;
		status: number;
		content_type: string;
		title: string | null;
		description: string | null;
		image: string | null;
		snippet: string | null;
	};

	let url = $state('');
	let preview = $state<Preview | null>(null);
	let error = $state('');
	let busy = $state(false);

	async function fetchPreview(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		preview = null;
		const res = await fetch('/api/preview', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ url })
		});
		const body = (await res.json()) as Preview & { error: string };
		if (res.ok) preview = body;
		else error = body.error;
		busy = false;
	}
</script>

<h1 class="text-2xl font-bold">Suggest a product</h1>
<p class="mt-1 text-sm text-steel">Seen something we should stock? Paste a link and we'll take a look.</p>

<form class="card mt-6 flex flex-col gap-3 sm:flex-row" onsubmit={fetchPreview}>
	<input class="input font-mono" type="text" bind:value={url} placeholder="https://www.example.com/product" required />
	<button class="btn shrink-0" disabled={busy}>{busy ? 'Fetching…' : 'Preview link'}</button>
</form>

{#if error}<p class="mt-4 text-sm text-vuln">{error}</p>{/if}

{#if preview}
	<article class="card mt-4 space-y-2">
		<p class="font-mono text-xs break-all text-steel">{preview.final_url} · {preview.status} · {preview.content_type}</p>
		{#if preview.title}<h2 class="text-lg font-bold">{preview.title}</h2>{/if}
		{#if preview.description}<p class="text-sm">{preview.description}</p>{/if}
		{#if preview.snippet}
			<pre class="max-h-80 overflow-auto rounded-lg bg-paper p-3 font-mono text-xs whitespace-pre-wrap">{preview.snippet}</pre>
		{/if}
	</article>
{/if}
