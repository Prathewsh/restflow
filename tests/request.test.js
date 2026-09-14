import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeUrl, prepareRequest, sendRequest } from '../src/lib/request.js';

test('normalizes pasted URLs and rejects unsupported addresses', () => {
	assert.equal(normalizeUrl(' example.com/a?q=x '), 'https://example.com/a?q=x');
	assert.equal(normalizeUrl('localhost:3000/test'), 'http://localhost:3000/test');
	assert.equal(normalizeUrl('//example.com'), 'https://example.com/');
	for (const url of ['', 'ftp://example.com', 'https://', 'https://user:pass@example.com'])
		assert.throws(() => normalizeUrl(url));
});

test('prepares multipart, JSON and bodyless requests', () => {
	const form = prepareRequest(
		{ method: 'POST', bodyType: 'form', headers: { 'content-type': 'application/json' } },
		[{ key: 'a', value: 'b' }]
	);
	assert.equal(form.headers.has('content-type'), false);
	assert.equal(form.body.get('a'), 'b');
	assert.equal(prepareRequest({ method: 'GET', body: 'x' }).body, undefined);
	assert.equal(prepareRequest({ method: 'HEAD', body: 'x' }).body, undefined);
	assert.equal(
		prepareRequest({ method: 'POST', body: '{"a":1}' }).headers.get('content-type'),
		'application/json'
	);
	assert.equal(
		prepareRequest({
			method: 'POST',
			body: '{}',
			headers: { 'Content-Type': 'text/plain' }
		}).headers.get('content-type'),
		'text/plain'
	);
});

test('preserves JSON primitives, text and HTTP error responses', async () => {
	for (const body of ['false', '0', 'null', '{"ok":true}', 'hello']) {
		const result = await sendRequest(
			'https://example.com',
			{},
			async () => new Response(body, { status: 400 })
		);
		assert.equal(result.status, 400);
		assert.deepEqual(result.body, body === 'hello' ? body : JSON.parse(body));
	}
});

test('explains network errors and stops requests that time out', async () => {
	await assert.rejects(
		sendRequest('https://example.com', {}, async () => {
			throw new TypeError('Failed to fetch');
		}),
		/CORS/
	);
	await assert.rejects(
		sendRequest(
			'https://example.com',
			{},
			(_, { signal }) =>
				new Promise((resolve, reject) =>
					signal.addEventListener('abort', () => reject(new Error('aborted')))
				),
			5
		),
		/timed out/
	);
});
