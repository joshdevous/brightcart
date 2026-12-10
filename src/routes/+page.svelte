<script lang="ts">
	import { pounds } from '#lib/format.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<h1 class="text-2xl font-bold">Hello, {data.user!.name.split(' ')[0]}</h1>

<div class="mt-6 grid gap-4 sm:grid-cols-3">
	<div class="card">
		<p class="label">Store credit</p>
		<p class="text-3xl font-black tabular-nums">{pounds(data.user!.balance_pence)}</p>
		<a href="/vouchers" class="mt-2 inline-block text-sm underline">Redeem a voucher</a>
	</div>
	<div class="card sm:col-span-2">
		<p class="label">Need help?</p>
		<p class="text-sm">Ask our support assistant about an order, a refund or a product.</p>
		<a href="/support" class="btn mt-3">Open support chat</a>
	</div>
</div>

<h2 class="mt-10 mb-3 text-lg font-bold">Your orders</h2>
<div class="card overflow-x-auto p-0">
	<table class="w-full text-sm">
		<thead class="text-left text-steel">
			<tr class="border-b border-line">
				<th class="px-4 py-2">Order</th><th class="px-4 py-2">Item</th><th class="px-4 py-2">Total</th><th class="px-4 py-2">Status</th>
			</tr>
		</thead>
		<tbody>
			{#each data.orders as o}
				<tr class="border-b border-line last:border-0">
					<td class="px-4 py-2 font-mono">#{o.id}</td>
					<td class="px-4 py-2">{o.quantity} × {o.product}</td>
					<td class="px-4 py-2 tabular-nums">{pounds(o.total_pence)}</td>
					<td class="px-4 py-2">{o.status}</td>
				</tr>
			{:else}
				<tr><td class="px-4 py-6 text-steel" colspan="4">No orders yet.</td></tr>
			{/each}
		</tbody>
	</table>
</div>
