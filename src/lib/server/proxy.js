import { Agent } from 'undici';
import ipaddr from 'ipaddr.js';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { timingSafeEqual } from 'node:crypto';
import { prepareRequest, sendRequest } from '../request.js';

let reset = 0,
	count = 0;
const reply = (data, status = 200) =>
	Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const fail = (status, error) => reply({ error }, status);

async function limited(stream) {
	let size = 0;
	const chunks = [];
	if (stream)
		for await (const chunk of stream) {
			size += chunk.length;
			if (size > 1048576) throw new RangeError();
			chunks.push(chunk);
		}
	return Buffer.concat(chunks).toString();
}

export async function proxy(input, env, resolve = lookup, transport = fetch) {
	const key = env.RESTFLOW_PROXY_KEY;
	if (!key || key.length < 32 || !env.RESTFLOW_PROXY_HOSTS)
		return fail(503, 'Configure RESTFLOW_PROXY_KEY and RESTFLOW_PROXY_HOSTS on the server.');
	const auth = Buffer.from(input.headers.get('authorization') || '');
	const expected = Buffer.from('Bearer ' + key);
	if (auth.length !== expected.length || !timingSafeEqual(auth, expected))
		return fail(401, 'Check your Cloud access key.');
	if (Date.now() >= reset) {
		reset = Date.now() + 60000;
		count = 0;
	}
	if (++count > 60) return fail(429, 'Cloud limit reached. Retry in one minute.');
	let target, options;
	try {
		const { request, fields } = JSON.parse(await limited(input.body));
		target = new URL(request.url);
		const hosts = env.RESTFLOW_PROXY_HOSTS.split(',').map((h) => h.trim().toLowerCase());
		if (
			target.protocol !== 'https:' ||
			target.port ||
			target.username ||
			target.password ||
			isIP(target.hostname) ||
			target.hostname.includes(':') ||
			!hosts.includes(target.hostname)
		)
			return fail(403, 'Cloud requires an allowed HTTPS hostname on port 443.');
		options = prepareRequest(request, fields);
		if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(options.method))
			return fail(400, 'Unsupported method.');
		for (const name of [...options.headers.keys()]) {
			if (
				/^(host|connection|upgrade|transfer-encoding|content-length|te|trailer|expect|forwarded|via|keep-alive|accept-encoding)$|^(proxy-|x-forwarded-|x-vercel-)/i.test(
					name
				)
			)
				options.headers.delete(name);
		}
	} catch (e) {
		return e instanceof RangeError
			? fail(413, 'Cloud request exceeds 1 MiB.')
			: fail(400, 'Invalid Cloud request.');
	}

	// Validate inside the socket lookup so the connection uses exactly the checked address.
	const dispatcher = new Agent({
		connect: {
			family: 4,
			lookup(host, opts, done) {
				resolve(host, { family: 4, all: true })
					.then((records) => {
						if (
							!records.length ||
							records.some(
								({ address }) =>
									!ipaddr.IPv4.isValid(address) ||
									ipaddr.parse(address).range() !== 'unicast' ||
									address === '168.63.129.16'
							)
						)
							throw new Error('Blocked address');
						return records[0].address;
					})
					.then((address) => done(null, address, 4), done);
			}
		}
	});
	try {
		const result = await sendRequest(
			target.href,
			options,
			async (url, init) => {
				const response = await transport(url, { ...init, dispatcher, redirect: 'manual' });
				return {
					status: response.status,
					statusText: response.statusText,
					headers: response.headers,
					text: () => limited(response.body)
				};
			},
			15000
		);
		return reply(result);
	} catch (e) {
		if (e instanceof RangeError) return fail(413, 'Cloud response exceeds 1 MiB.');
		if (e.message.startsWith('Request timed out')) return fail(504, e.message);
		return fail(502, 'Cloud could not connect. Check public IPv4 DNS and TLS.');
	} finally {
		await dispatcher.destroy();
	}
}
