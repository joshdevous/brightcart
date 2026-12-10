import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter()
		})
	],
	// Pre-bundling @sveltejs/kit for the workerd dev runner creates a second copy of its Redirect
	// and HttpError classes, so `redirect()` / `error()` surface as 500s under `vite dev` only.
	ssr: { optimizeDeps: { exclude: ['@sveltejs/kit'] } }
});
