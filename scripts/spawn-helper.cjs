/**
 * macOS: node-pty starts every shell through its spawn-helper, which its npm package ships without
 * the executable bit. Run by `postinstall` for `pnpm dev`, and by build/after-pack.cjs for the
 * packaged app.
 */

const fs = require('fs')
const path = require('path')

function makeSpawnHelperExecutable(nodePtyDir, fsApi = fs) {
  const prebuilds = path.join(nodePtyDir, 'prebuilds')
  for (const target of fsApi.readdirSync(prebuilds)) {
    if (target.startsWith('darwin-')) fsApi.chmodSync(path.join(prebuilds, target, 'spawn-helper'), 0o755)
  }
}

module.exports = { makeSpawnHelperExecutable }

if (require.main === module && process.platform === 'darwin') {
  makeSpawnHelperExecutable(path.join(__dirname, '../node_modules/node-pty'))
}
