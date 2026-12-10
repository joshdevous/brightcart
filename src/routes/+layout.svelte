<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	const nav = [
		['/', 'My account'],
		['/products/1', 'Shop'],
		['/vouchers', 'Vouchers'],
		['/preview', 'Suggest a product'],
		['/support', 'Support chat']
	];
	const labels = { race: 'Race condition', ssrf: 'SSRF', llm: 'Chatbot' } as const;
	const tone = { vulnerable: 'bg-vuln', naive: 'bg-naive', fixed: 'bg-fixed' } as const;
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>Brightcart</title>
</svelte:head>

{#if data.user}
	<a
		href="/lab"
		class="flex flex-wrap items-center gap-x-4 gap-y-1 bg-ink px-4 py-1.5 font-mono text-xs text-white/80 hover:text-white"
		aria-label="Lab settings"
	>
		<span class="font-semibold text-sun">DT6010 LAB</span>
		{#each Object.entries(labels) as [key, label]}
			{@const mode = data.modes![key as keyof typeof labels]}
			<span class="flex items-center gap-1.5">
				<span class="size-2 rounded-full {tone[mode]}"></span>{label}: {mode}
			</span>
		{/each}
	</a>
	<header class="border-b border-line bg-white">
		<div class="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
			<a href="/" class="text-lg font-black tracking-tight"
				>bright<span class="rounded bg-sun px-1">cart</span></a
			>
			<nav class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
				{#each nav as [href, label]}
					<a
						{href}
						class="text-steel hover:text-ink"
						class:!text-ink={page.url.pathname === href}
						class:font-semibold={page.url.pathname === href}>{label}</a
					>
				{/each}
			</nav>
			<form method="POST" action="/api/logout" class="ml-auto flex items-center gap-3 text-sm">
				<span class="text-steel">{data.user.name}</span>
				<button class="text-steel underline hover:text-ink">Sign out</button>
			</form>
		</div>
	</header>
{/if}

<main class="mx-auto max-w-5xl px-4 py-8">
	{@render children()}
</main>
