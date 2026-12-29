import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

/** Saves a file under a random name, so names from users never become paths on the server. */
export async function saveFile(contents, extension) {
  const storedName = `${randomUUID()}${extension}`;
  await mkdir(config.uploadDir, { recursive: true });
  await writeFile(path.join(config.uploadDir, storedName), contents);
  return storedName;
}

/** Deletes a file. A file that is already gone is not an error. */
export async function deleteFile(storedName) {
  await rm(path.join(config.uploadDir, storedName), { force: true });
}
