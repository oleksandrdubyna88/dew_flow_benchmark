// The sha256 of a file that may not be there: a missing or unreadable file is a `fail` naming the path and the error, never a throw (a pinned price file or policy that was moved away is a refusal with nothing changed).
// Read in 1 MiB chunks: a pinned binary (the agy CLI is 350 MB) is never held whole in memory.
import { createHash } from 'node:crypto';
import { closeSync, openSync, readSync } from 'node:fs';
import { fail, ok } from '../../minigit-bench/lib/result.mjs';

const CHUNK = 1024 * 1024;

function digestOfFd(fd) {
  const hash = createHash('sha256');
  const buf = Buffer.allocUnsafe(CHUNK);
  for (let n = readSync(fd, buf, 0, CHUNK, null); n > 0; n = readSync(fd, buf, 0, CHUNK, null)) hash.update(buf.subarray(0, n));
  return hash.digest('hex');
}

/** -> `ok(hex)` | `fail('<file> cannot be read (<error>)')`. */
export function sha256OfFile(file) {
  let fd;
  try {
    fd = openSync(file, 'r');
    return ok(digestOfFd(fd));
  } catch (e) {
    return fail(`${file} cannot be read (${e.message})`);
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
