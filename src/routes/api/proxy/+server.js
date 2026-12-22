import { env } from '$env/dynamic/private';
import { proxy } from '$lib/server/proxy.js';

export function POST({ request }) {
	return proxy(request, env);
}
