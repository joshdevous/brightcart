<script lang="ts">
	let password = $state('');
	let error = $state('');

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		const res = await fetch('/api/gate', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ password })
		});
		if (res.ok) location.href = '/login';
		else error = ((await res.json()) as { error: string }).error;
	}
</script>

<div class="mx-auto max-w-sm pt-16">
	<p class="font-mono text-xs font-semibold tracking-wide text-steel uppercase">DT6010 Secure Coding</p>
	<h1 class="mt-1 text-2xl font-bold">This lab is password protected</h1>
	<p class="mt-2 text-sm text-steel">
		It contains deliberately vulnerable code, so it is not open to the public.
	</p>
	<form class="card mt-6 space-y-3" onsubmit={submit}>
		<label class="label" for="pw">Lab password</label>
		<input id="pw" class="input" type="password" bind:value={password} required />
		{#if error}<p class="text-sm text-vuln">{error}</p>{/if}
		<button class="btn w-full">Enter</button>
	</form>
</div>
