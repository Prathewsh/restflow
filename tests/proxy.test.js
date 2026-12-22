import test from 'node:test';
import assert from 'node:assert/strict';
import { proxy } from '../src/lib/server/proxy.js';

const env = { RESTFLOW_PROXY_KEY: 'x'.repeat(32), RESTFLOW_PROXY_HOSTS: 'api.example.org' };
function input(url = 'https://api.example.org/items', key = env.RESTFLOW_PROXY_KEY) {
	return new Request('https://restflow.example/api/proxy', {
		method: 'POST',
		headers: { Authorization: 'Bearer ' + key },
		body: JSON.stringify({
			request: {
				method: 'POST',
				url,
				headers: { Authorization: 'Bearer target', Host: 'invalid' },
				body: '{}'
			}
		})
	});
}
test('Cloud requires authorization and exact HTTPS hosts', async () => {
	assert.equal((await proxy(input(), {})).status, 503);
	assert.equal((await proxy(input(undefined, 'wrong'), env)).status, 401);
	for (const url of [
		'https://api.example.org.other.test',
		'http://api.example.org',
		'https://api.example.org:8080',
		'https://127.0.0.1'
	]) {
		assert.equal((await proxy(input(url), env)).status, 403);
	}
});
test('Cloud blocks private DNS answers at connection time', async () => {
	let called = false;
	const result = await proxy(input(), env, async () => {
		called = true;
		return [{ address: '127.0.0.1' }];
	});
	assert.equal(called, true);
	assert.equal(result.status, 502);
});
test('Cloud separates credentials and retains upstream errors', async () => {
	const result = await proxy(input(), env, undefined, async (url, init) => {
		assert.equal(init.headers.get('Authorization'), 'Bearer target');
		assert.equal(init.headers.has('Host'), false);
		assert.equal(init.redirect, 'manual');
		return Response.json({ message: 'invalid' }, { status: 422 });
	});
	const data = await result.json();
	assert.equal(data.status, 422);
	assert.deepEqual(data.body, { message: 'invalid' });
});
