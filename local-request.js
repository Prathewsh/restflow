import { normalizeUrl, prepareRequest, sendRequest } from './src/lib/request.js';

const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export async function localRequest(req, res, next) {
	if (req.url !== '/__restflow/send') return next();
	const host = req.headers.host;
	if (
		req.method !== 'POST' ||
		!loopback.has(req.socket.remoteAddress) ||
		!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
		req.headers.origin !== (req.socket.encrypted ? 'https://' : 'http://') + host ||
		req.headers['content-type'] !== 'application/json'
	) {
		res.writeHead(403).end();
		return;
	}
	res.setHeader('Content-Type', 'application/json');
	res.setHeader('Cache-Control', 'no-store');
	try {
		let raw = '';
		req.setEncoding('utf8');
		for await (const part of req) {
			raw += part;
			if (raw.length > 8 * 1024 * 1024) throw new Error('Local request exceeds 8 MiB.');
		}
		const { request, fields } = JSON.parse(raw);
		const url = normalizeUrl(request.url);
		const options = prepareRequest(request, fields);
		for (const name of ['host', 'connection', 'transfer-encoding', 'content-length', 'upgrade'])
			options.headers.delete(name);
		const result = await sendRequest(url, options, async (target, init) => {
			try {
				return await fetch(target, init);
			} catch (error) {
				throw new Error('Local request failed. ' + (error.cause?.code || error.message));
			}
		});
		res.end(JSON.stringify(result));
	} catch (error) {
		res.statusCode = 400;
		res.end(JSON.stringify({ error: error.message }));
	}
}
