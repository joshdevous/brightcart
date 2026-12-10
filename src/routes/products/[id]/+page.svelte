<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { pounds } from '#lib/format.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let rating = $state(5);
	let body = $state('');
	let error = $state('');

	async function post(e: SubmitEvent) {
		e.preventDefault();
		const res = await fetch(`/api/products/${data.product.id}/reviews`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ rating, body })
		});
		if (res.ok) {
			body = '';
			error = '';
			await invalidateAll();
		} else error = ((await res.json()) as { error: string }).error;
	}
</script>

<nav class="mb-6 flex flex-wrap gap-2 text-sm">
	{#each data.products as p}
		<a
			href="/products/{p.id}"
			class="rounded-full border border-line px-3 py-1 {p.id === data.product.id ? 'bg-ink text-white' : 'bg-white'}"
			>{p.name}</a
		>
	{/each}
</nav>

<div class="card">
	<p class="label">Product #{data.product.id}</p>
	<h1 class="text-2xl font-bold">{data.product.name}</h1>
	<p class="mt-2">{data.product.description}</p>
	<p class="mt-4 text-2xl font-black tabular-nums">{pounds(data.product.price_pence)}</p>
	<p class="text-sm text-steel">{data.inStock} in stock</p>
</div>

<h2 class="mt-8 mb-3 text-lg font-bold">Reviews</h2>
<div class="space-y-3">
	{#each data.reviews as r}
		<div class="card">
			<p class="text-sm"><span class="text-sun">{'★'.repeat(r.rating)}</span><span class="text-line">{'★'.repeat(5 - r.rating)}</span> · {r.reviewer}</p>
			<p class="mt-1 text-sm whitespace-pre-wrap">{r.body}</p>
		</div>
	{/each}
</div>

<form class="card mt-4 space-y-3" onsubmit={post}>
	<p class="font-semibold">Write a review</p>
	<label class="label" for="rating">Rating</label>
	<select id="rating" class="input w-auto" bind:value={rating}>
		{#each [5, 4, 3, 2, 1] as n}<option value={n}>{n} stars</option>{/each}
	</select>
	<label class="label" for="body">Your review</label>
	<textarea id="body" class="input min-h-24" bind:value={body} required></textarea>
	{#if error}<p class="text-sm text-vuln">{error}</p>{/if}
	<button class="btn">Post review</button>
</form>
