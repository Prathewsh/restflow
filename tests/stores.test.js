import test from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'svelte/store';
import { activeRequestId, runRequest, responseStore } from '../src/lib/stores.js';

test('late results cannot overwrite another request', async () => {
	let finish;
	const first = runRequest(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			})
	);
	activeRequestId.set('req-2');
	assert.equal(get(responseStore), null);
	await runRequest(() => ({ body: 'second' }));
	finish({ body: 'first' });
	await first;
	assert.equal(get(responseStore).body, 'second');
	activeRequestId.set('req-1');
	assert.equal(get(responseStore), null);
});

test('failed requests allow retry', async () => {
	await runRequest(() => {
		throw new Error('invalid URL');
	});
	assert.equal(get(responseStore).error, 'invalid URL');
	await runRequest(() => ({ status: 200 }));
	assert.equal(get(responseStore).status, 200);
});
