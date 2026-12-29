import assert from 'node:assert/strict';
import { mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { api, as, createAppointment, createUser, pool, uploadDir } from './helpers.js';

const FIVE_MB = 5 * 1024 * 1024;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);

const upload = (user, contents, filename, { title = 'Blood test', contentType } = {}) => {
  const request = as(user).post('/api/reports');
  if (title !== null) request.field('title', title);
  return request.attach('file', contents, { filename, contentType });
};

const savedFiles = () => readdir(uploadDir);

test('a patient can upload a PDF, JPG, JPEG or PNG', async () => {
  const patient = await createUser('PATIENT');
  for (const [contents, fileName, mimeType] of [
    [PDF, 'blood.pdf', 'application/pdf'],
    [JPG, 'xray.jpg', 'image/jpeg'],
    [JPG, 'scan.JPEG', 'image/jpeg'],
    [PNG, 'chart.png', 'image/png'],
  ]) {
    const { body } = await upload(patient, contents, fileName).expect(201);
    assert.deepEqual(body.data, {
      id: body.data.id,
      title: 'Blood test',
      fileName,
      mimeType,
      sizeBytes: contents.length,
      uploadedAt: body.data.uploadedAt,
    });
  }
});

test('a downloaded report has the same contents and name', async () => {
  const patient = await createUser('PATIENT');
  const { body } = await upload(patient, PNG, 'रक्त जाँच.png').expect(201);
  const response = await as(patient)
    .get(`/api/reports/${body.data.id}/download`)
    .responseType('blob')
    .expect(200);

  assert.deepEqual(response.body, PNG);
  assert.equal(response.headers['content-type'], 'image/png');
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.match(response.headers['content-disposition'], /^attachment/);
  assert.ok(response.headers['content-disposition'].includes(encodeURIComponent('रक्त जाँच.png')));
});

test('files of the wrong type are refused and never saved', async () => {
  const patient = await createUser('PATIENT');
  const before = await savedFiles();
  const program = Buffer.from('MZ this is a Windows program');

  for (const [reason, contents, filename, contentType] of [
    ['another type', program, 'setup.exe', 'application/x-msdownload'],
    ['no extension', PDF, 'report', 'application/pdf'],
    ['a program renamed to .pdf', program, 'report.pdf', 'application/pdf'],
    ['a PNG renamed to .pdf', PNG, 'report.pdf', 'application/pdf'],
    ['a type that does not match the name', PDF, 'report.pdf', 'text/html'],
    ['an empty file', Buffer.alloc(0), 'report.pdf', 'application/pdf'],
  ]) {
    const response = await upload(patient, contents, filename, { contentType });
    assert.equal(response.status, 415, reason);
  }
  assert.deepEqual(await savedFiles(), before);
  assert.deepEqual((await as(patient).get('/api/reports')).body.data, []);
});

test('a file can be exactly 5 MB but not one byte more', async () => {
  const patient = await createUser('PATIENT');
  const pdfOf = (size) => Buffer.concat([PDF, Buffer.alloc(size - PDF.length)]);

  const { body } = await upload(patient, pdfOf(FIVE_MB), 'big.pdf').expect(201);
  assert.equal(body.data.sizeBytes, FIVE_MB);
  const response = await upload(patient, pdfOf(FIVE_MB + 1), 'too-big.pdf').expect(413);
  assert.equal(response.body.error.message, 'The file is larger than 5 MB');
});

test('an upload needs a title and exactly one file', async () => {
  const patient = await createUser('PATIENT');
  const before = await savedFiles();

  await upload(patient, PDF, 'report.pdf', { title: null }).expect(400);
  await upload(patient, PDF, 'report.pdf', { title: '   ' }).expect(400);
  await upload(patient, PDF, 'report.pdf').attach('file', PDF, 'second.pdf').expect(400);
  await as(patient).post('/api/reports').field('title', 'No file').expect(400);
  await as(patient).post('/api/reports').field('title', 'Wrong field').attach('scan', PDF, 'a.pdf').expect(400);
  await as(patient).post('/api/reports').send({ title: 'JSON, not a form' }).expect(400);
  await as(patient)
    .post('/api/reports')
    .set('Content-Type', 'multipart/form-data; boundary=x')
    .send('--x\r\nContent-Disposition: form-data; name="file"; filename="cut-off.pdf"\r\n')
    .expect(400);

  assert.deepEqual(await savedFiles(), before);
});

test('only patients can upload', async () => {
  await upload(await createUser('DOCTOR'), PDF, 'report.pdf').expect(403);
  await api.post('/api/reports').expect(401);
});

test('patients see only their own reports', async () => {
  const [patient, other] = [await createUser('PATIENT'), await createUser('PATIENT')];
  const { body } = await upload(patient, PDF, 'mine.pdf').expect(201);

  const own = await as(patient).get('/api/reports').expect(200);
  assert.deepEqual(own.body.data, [body.data]);
  assert.deepEqual((await as(other).get('/api/reports').expect(200)).body.data, []);
  await as(other).get(`/api/reports/${body.data.id}/download`).expect(403);
  await as(other).delete(`/api/reports/${body.data.id}`).expect(403);
});

test('a doctor needs an accepted or completed appointment to see reports', async () => {
  const patient = await createUser('PATIENT');
  const { body } = await upload(patient, PDF, 'report.pdf').expect(201);

  for (const [status, expected] of [
    ['REQUESTED', 403],
    ['REJECTED', 403],
    ['ACCEPTED', 200],
    ['COMPLETED', 200],
  ]) {
    const doctor = await createUser('DOCTOR');
    await createAppointment(patient, doctor, status);
    const list = await as(doctor).get(`/api/patients/${patient.id}/reports`);
    const download = await as(doctor).get(`/api/reports/${body.data.id}/download`);
    assert.deepEqual([list.status, download.status], [expected, expected], status);
    if (expected === 200) assert.deepEqual(list.body.data, [body.data]);
    await as(doctor).delete(`/api/reports/${body.data.id}`).expect(403);
  }
});

test('deleting a report removes the record and the file', async () => {
  const patient = await createUser('PATIENT');
  const before = await savedFiles();
  const { body } = await upload(patient, PDF, 'report.pdf').expect(201);
  assert.equal((await savedFiles()).length, before.length + 1);

  await as(patient).delete(`/api/reports/${body.data.id}`).expect(204);
  assert.deepEqual(await savedFiles(), before);
  assert.deepEqual((await as(patient).get('/api/reports')).body.data, []);
  await as(patient).get(`/api/reports/${body.data.id}/download`).expect(404);
  await as(patient).delete(`/api/reports/${body.data.id}`).expect(404);
});

test('if the file cannot be deleted, the record is kept', async () => {
  const patient = await createUser('PATIENT');
  const { body } = await upload(patient, PDF, 'report.pdf').expect(201);
  const [[row]] = await pool.execute('SELECT stored_name FROM medical_reports WHERE id = ?', [body.data.id]);
  const file = path.join(uploadDir, row.stored_name);
  // Deleting a folder this way fails, which stands in for a disk error.
  await rm(file);
  await mkdir(file);

  await as(patient).delete(`/api/reports/${body.data.id}`).expect(500);
  assert.equal((await as(patient).get('/api/reports')).body.data.length, 1);
});

test('a missing file gives a 404 that does not reveal server paths', async () => {
  const patient = await createUser('PATIENT');
  const { body } = await upload(patient, PDF, 'report.pdf').expect(201);
  const [[row]] = await pool.execute('SELECT stored_name FROM medical_reports WHERE id = ?', [body.data.id]);
  await rm(path.join(uploadDir, row.stored_name));

  const response = await as(patient).get(`/api/reports/${body.data.id}/download`).expect(404);
  assert.deepEqual(response.body, { error: { message: 'The file for this report is missing' } });
});

test('a very long file name is shortened but keeps its extension', async () => {
  const patient = await createUser('PATIENT');
  const { body } = await upload(patient, PDF, `${'a'.repeat(400)}.pdf`).expect(201);
  assert.equal(body.data.fileName.length, 255);
  assert.ok(body.data.fileName.endsWith('.pdf'));
});
