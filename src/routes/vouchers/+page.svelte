<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { pounds } from '#lib/format.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let code = $state('');
	let message = $state<{ ok: boolean; text: string } | null>(null);
	let busy = $state(false);

	async function redeem(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		const res = await fetch('/api/vouchers/redeem', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ code })
		});
		const body = (await res.json()) as { credited_pence: number; error: string };
		message = res.ok
			? { ok: true, text: `${pounds(body.credited_pence)} added to your store credit.` }
			: { ok: false, text: body.error };
		busy = false;
		await invalidateAll();
	}
</script>

<h1 class="text-2xl font-bold">Vouchers</h1>
<p class="mt-1 text-sm text-steel">Each voucher can be used once.</p>

<div class="mt-6 grid gap-4 sm:grid-cols-2">
	<form class="card space-y-3" onsubmit={redeem}>
		<label class="label" for="code">Voucher code</label>
		<input id="code" class="input font-mono uppercase" bind:value={code} placeholder="WELCOME10" required />
		<button class="btn" disabled={busy}>Redeem voucher</button>
		{#if message}
			<p class="text-sm {message.ok ? 'text-fixed' : 'text-vuln'}">{message.text}</p>
		{/if}
	</form>
	<div class="card">
		<p class="label">Store credit</p>
		<p class="text-4xl font-black tabular-nums">{pounds(data.user!.balance_pence)}</p>
		<p class="mt-2 text-sm text-steel">New customers get £10 with code <span class="font-mono">WELCOME10</span>.</p>
	</div>
</div>
