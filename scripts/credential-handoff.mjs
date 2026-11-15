import { unlink } from 'node:fs/promises'

export async function verifyAndRemoveHandoff(file, verify) {
  await verify()
  await unlink(file)
}
