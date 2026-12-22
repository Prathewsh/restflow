import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import { localRequest } from '../local-request.js';

test('local mode rejects foreign origins and reads an API without CORS', async (t) => {
	const server = createServer((req, res) =>
		localRequest(req, res, () => {
			res.writeHead(422);
			res.end(
				JSON.stringify({
					method: req.method,
					cookie: req.headers.cookie,
					token: req.headers.authorization
				})
			);
		})
	);
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	t.after(() => server.close());
	const base = 'http://127.0.0.1:' + server.address().port;
	const send = (origin) =>
		fetch(base + '/__restflow/send', {
			method: 'POST',
			headers: { origin, 'Content-Type': 'application/json', cookie: 'private=value' },
			body: JSON.stringify({
				request: {
					method: 'POST',
					url: base + '/api',
					headers: { Authorization: 'Bearer test' },
					body: '{}'
				}
			})
		});
	assert.equal((await send('https://example.org')).status, 403);
	const result = await (await send(base)).json();
	assert.equal(result.status, 422);
	assert.deepEqual(result.body, { method: 'POST', token: 'Bearer test' });
});
