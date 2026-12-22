import { localRequest } from './local-request.js';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		{
			name: 'restflow-local',
			apply: 'serve',
			configureServer(server) {
				server.middlewares.use(localRequest);
			}
		},
		tailwindcss(),
		sveltekit()
	]
});
