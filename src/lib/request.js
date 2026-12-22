export function normalizeUrl(value) {
	let input = value.trim();
	if (!input) throw new Error('Enter a URL to send a request.');
	if (input.startsWith('//')) input = `https:${input}`;
	if (!/^https?:\/\//i.test(input)) {
		if (/^[a-z][a-z\d+.-]*:/i.test(input) && !/^[^/:]+:\d+(?:[/?#]|$)/.test(input)) {
			throw new Error('Use an HTTP or HTTPS URL.');
		}
		const local = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(?=[:/?#]|$)/i.test(input);
		input = `${local ? 'http' : 'https'}://${input}`;
	}
	let url;
	try {
		url = new URL(input);
	} catch {
		throw new Error('Enter a valid HTTP or HTTPS URL.');
	}
	if (url.username || url.password) {
		throw new Error(
			'URLs with embedded credentials are not supported. Use an Authorization header.'
		);
	}
	return url.href;
}

export function prepareRequest(request, fields = []) {
	const headers = new Headers(request.headers || {});
	const method = request.method.toUpperCase();
	let body;
	if (!['GET', 'HEAD'].includes(method)) {
		if (request.bodyType === 'form') {
			body = new FormData();
			for (const field of fields) {
				if (field.key) body.append(field.key, field.value);
			}
			headers.delete('content-type');
		} else {
			body = request.body;
			if (body && !headers.has('content-type')) {
				try {
					JSON.parse(body);
					headers.set('content-type', 'application/json');
				} catch {
					// Let fetch choose the default content type for plain text.
				}
			}
		}
	}
	return { method, headers, body };
}

export async function sendRequest(url, options, fetcher = fetch, timeout = 30000) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeout);
	const start = Date.now();
	try {
		const response = await fetcher(url, { ...options, signal: controller.signal });
		const text = await response.text();
		let body = text;
		try {
			body = JSON.parse(text);
		} catch {
			// Preserve non-JSON responses as text.
		}
		return {
			status: response.status,
			statusText: response.statusText,
			time: Date.now() - start,
			headers: Object.fromEntries(response.headers.entries()),
			body
		};
	} catch (error) {
		if (controller.signal.aborted)
			throw new Error('Request timed out. Check the URL or try again.');
		if (error instanceof TypeError) {
			throw new Error(
				'Could not reach this URL. Check the address and connection. The API may block browser requests (CORS), have a certificate problem, or use HTTP while RestFlow uses HTTPS. For CORS errors, use Cloud mode for configured hosts or Local mode with npm run dev. Check before resending writes.'
			);
		}
		throw error;
	} finally {
		clearTimeout(timer);
	}
}
