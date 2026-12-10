<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let note = $state('');

	const vulns = [
		{ key: 'race', title: 'Race condition', where: 'Vouchers', file: 'src/lib/server/vulns/race.ts' },
		{ key: 'ssrf', title: 'Server-side request forgery', where: 'Suggest a product', file: 'src/lib/server/vulns/ssrf.ts' },
		{ key: 'llm', title: 'Chatbot trusted with authorisation', where: 'Support chat', file: 'src/lib/server/vulns/llm.ts' }
	] as const;
	const modes = ['vulnerable', 'naive', 'fixed'] as const;
	const tone = { vulnerable: 'bg-vuln', naive: 'bg-naive', fixed: 'bg-fixed' } as const;

	async function post(body: object) {
		const res = await fetch('/api/lab', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
		note = res.ok ? (((await res.json()) as { note?: string }).note ?? '') : 'Failed';
		await invalidateAll();
	}
</script>

<h1 class="text-2xl font-bold">Lab settings</h1>
<p class="mt-1 text-sm text-steel">Switch each vulnerability between its three implementations. Takes effect on the next request.</p>

<div class="mt-6 space-y-3">
	{#each vulns as v}
		<div class="card flex flex-wrap items-center justify-between gap-3">
			<div>
				<p class="font-semibold">{v.title}</p>
				<p class="font-mono text-xs text-steel">{v.where} · {v.file}</p>
			</div>
			<div class="flex overflow-hidden rounded-lg border border-line text-sm" role="radiogroup" aria-label={v.title}>
				{#each modes as m}
					{@const active = data.modes![v.key] === m}
					<button
						role="radio"
						aria-checked={active}
						class="px-3 py-1.5 {active ? `${tone[m]} font-semibold text-white` : 'bg-white text-steel hover:text-ink'}"
						onclick={() => post({ vuln: v.key, mode: m })}>{m}</button
					>
				{/each}
			</div>
		</div>
	{/each}
</div>

<div class="mt-6 flex flex-wrap gap-3">
	<button class="btn" onclick={() => post({ action: 'reset-voucher' })}>Reset voucher and balances</button>
	<button class="btn bg-vuln" onclick={() => confirm('Reset all data? Everyone is signed out.') && post({ action: 'reset' })}>
		Reset all demo data
	</button>
</div>
{#if note}<p class="mt-2 text-sm text-steel">{note}</p>{/if}

<h2 class="mt-10 mb-3 text-lg font-bold">Audit log</h2>
<div class="card overflow-x-auto p-0">
	<table class="w-full font-mono text-xs">
		<tbody>
			{#each data.auditLog as a}
				<tr class="border-b border-line align-top last:border-0">
					<td class="px-3 py-1.5 whitespace-nowrap text-steel">{new Date(a.at).toLocaleTimeString()}</td>
					<td class="px-3 py-1.5 whitespace-nowrap">{a.name ?? '-'}</td>
					<td class="px-3 py-1.5 whitespace-nowrap {a.event.includes('denied') || a.event.includes('blocked') || a.event.includes('rejected') ? 'text-vuln' : ''}">{a.event}</td>
					<td class="px-3 py-1.5 break-all">{a.detail}</td>
				</tr>
			{:else}
				<tr><td class="px-3 py-4 text-steel">Nothing logged yet.</td></tr>
			{/each}
		</tbody>
	</table>
</div>
