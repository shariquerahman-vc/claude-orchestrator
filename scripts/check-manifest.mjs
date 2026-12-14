// Fails when a role's model option is not declared in the plugin manifest.
// Run from the repo root: node scripts/check-manifest.mjs
import { readFileSync } from 'node:fs'

const manifest = JSON.parse(readFileSync('.claude-plugin/plugin.json', 'utf8'))
const roles = readFileSync('hooks/roles.ts', 'utf8')

const declared = new Set(Object.keys(manifest.userConfig ?? {}))
const used = [...roles.matchAll(/modelOption: '(\w+)'/g)].map(match => match[1])
const missing = used.filter(option => !declared.has(option))

if (used.length === 0) {
  console.error('check-manifest: found no modelOption in hooks/roles.ts')
  process.exit(1)
}
if (missing.length > 0) {
  console.error(`check-manifest: not declared in plugin.json userConfig: ${missing.join(', ')}`)
  process.exit(1)
}
console.log(`check-manifest: ${used.length} role model options declared`)
