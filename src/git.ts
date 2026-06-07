import os from 'os';
import path from 'path';
import fs from 'fs/promises';
import simpleGit from 'simple-git';
import { v4 as uuidv4 } from 'uuid';

export async function cloneRepo(url: string, ref?: string) {
  const tmpRoot = path.join(os.tmpdir(), 'smart-code-reviewer');
  await fs.mkdir(tmpRoot, { recursive: true });
  const dest = path.join(tmpRoot, uuidv4());
  const git = simpleGit();
  await git.clone(url, dest, ['--depth', '1']);
  if (ref) {
    const repo = simpleGit(dest);
    try {
      await repo.checkout(ref);
    } catch (e) {
      // ignore checkout errors for shallow clones
    }
  }
  return dest;
}

export async function cleanupRepo(dir: string) {
  try {
    await fs.rm(dir, { recursive: true, force: true });
  } catch (e) {
    // ignore
  }
}
