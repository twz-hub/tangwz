import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, rename, rmdir, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const privateManifestPath = 'output/build/manifest.json'

export async function checkPublicBuildFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name)
    if (entry.name === '.vite' || /\.map$|^stats\.html$/i.test(entry.name)) {
      throw new Error(`Private build metadata must not be published: ${file}`)
    }
    if (entry.isDirectory()) await checkPublicBuildFiles(file)
    else if (/\.(?:js|css)$/i.test(entry.name)) {
      assert.ok(!/sourceMappingURL\s*=/.test(await readFile(file, 'utf8')), `Source map reference must not be published: ${file}`)
    }
  }
}

export async function privatizeBuildManifest(directory = 'site-dist', destination = privateManifestPath) {
  const metadata = join(directory, '.vite')
  const outside = relative(resolve(directory), resolve(destination))
  assert.ok(outside === '..' || outside.startsWith(`..${sep}`) || isAbsolute(outside), 'Build manifest destination must be outside the public directory')
  assert.deepEqual(await readdir(metadata), ['manifest.json'], 'Unexpected Vite metadata in the public build')
  const manifest = JSON.parse(await readFile(join(metadata, 'manifest.json'), 'utf8'))
  assert.ok(manifest['index.html']?.isEntry, 'Build manifest has no HTML entry')
  const routesPath = join(directory, '_routes.json')
  const routes = JSON.parse(await readFile(routesPath, 'utf8'))
  const assets = [...new Set(Object.values(manifest).flatMap(item => [item.file, ...(item.css ?? []), ...(item.assets ?? [])])
    .filter(file => file.startsWith('assets/')).map(file => `/${file}`))].sort()
  // Known files bypass Functions; unknown asset paths still reach the metadata guard.
  routes.exclude = routes.exclude.flatMap(rule => rule === '/assets/*' ? assets : [rule])
  assert.ok(routes.include.length + routes.exclude.length <= 100, 'Pages route limit exceeded by explicit asset exclusions')
  await writeFile(routesPath, JSON.stringify(routes, null, 2) + '\n')
  await mkdir(dirname(destination), { recursive: true })
  // Keep the dependency graph for release checks without publishing source paths.
  await rename(join(metadata, 'manifest.json'), destination)
  await rmdir(metadata)
  await checkPublicBuildFiles(directory)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await privatizeBuildManifest()
  console.log(`Private build manifest saved to ${privateManifestPath}`)
}
