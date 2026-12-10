<script lang="ts">
	import { goto } from '$app/navigation';

	let email = $state('');
	let password = $state('');
	let error = $state('');
	let busy = $state(false);

	const accounts = [
		['alice@brightcart.test', 'alice-demo', 'Customer (the victim)'],
		['bob@brightcart.test', 'bob-demo', 'Customer'],
		['mallory@brightcart.test', 'mallory-demo', 'Customer (the attacker)']
	];

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		const res = await fetch('/api/login', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ email, password })
		});
		busy = false;
		if (res.ok) await goto('/', { invalidateAll: true });
		else error = ((await res.json()) as { error: string }).error;
	}
</script>

<div class="mx-auto max-w-sm pt-10">
	<p class="mb-6 text-3xl font-black tracking-tight">bright<span class="rounded bg-sun px-1">cart</span></p>
	<form class="card space-y-4" onsubmit={submit}>
		<div>
			<label class="label" for="email">Email</label>
			<input id="email" class="input" type="email" autocomplete="username" bind:value={email} required />
		</div>
		<div>
			<label class="label" for="password">Password</label>
			<input id="password" class="input" type="password" autocomplete="current-password" bind:value={password} required />
		</div>
		{#if error}<p class="text-sm text-vuln">{error}</p>{/if}
		<button class="btn w-full" disabled={busy}>Sign in</button>
	</form>

	<div class="mt-6 text-sm">
		<p class="label">Demo accounts</p>
		<ul class="space-y-1">
			{#each accounts as [e, p, role]}
				<li>
					<button
						type="button"
						class="text-left hover:underline"
						onclick={() => ((email = e), (password = p))}
					>
						<span class="font-mono">{e}</span> <span class="text-steel">– {role}</span>
					</button>
				</li>
			{/each}
		</ul>
	</div>
</div>
