import assert from 'node:assert/strict';
import { once } from 'node:events';
import net from 'node:net';
import { after, test } from 'node:test';

// A mail server that misbehaves in the way each test asks for.
let misbehave;
const connections = new Set();
const brokenMailServer = net.createServer((socket) => {
  connections.add(socket);
  socket.on('error', () => {});
  misbehave(socket);
});
brokenMailServer.listen(0, '127.0.0.1');
await once(brokenMailServer, 'listening');
process.env.TEST_SMTP_PORT = brokenMailServer.address().port;

const { as, changeStatus, createUser, requestAppointment } = await import('./helpers.js');

after(() => {
  for (const socket of connections) socket.destroy();
  brokenMailServer.close();
});

for (const [name, behaviour] of [
  ['drops the connection', (socket) => socket.destroy()],
  ['refuses the message', (socket) => socket.end('554 No service here\r\n')],
  ['never answers', () => {}],
]) {
  test(`appointments still work when the mail server ${name}`, async () => {
    misbehave = behaviour;
    const [patient, doctor] = [await createUser('PATIENT'), await createUser('DOCTOR')];

    const started = Date.now();
    const appointment = await requestAppointment(patient, doctor);
    await changeStatus(doctor, appointment, 'ACCEPTED').expect(200);
    // A silent mail server is given up on after 10 seconds, so a wait here would be obvious.
    assert.ok(Date.now() - started < 3000, 'the response waited for the email');

    const { body } = await as(patient).get('/api/appointments').expect(200);
    assert.equal(body.data[0].status, 'ACCEPTED');
  });
}
