/**
 * electron-builder afterPack: everything that changes the packaged app before it is signed
 * (afterSign is build/notarize.cjs).
 */

const path = require('path')
const flipAppFuses = require('./fuses.cjs').default
const { makeSpawnHelperExecutable } = require('../scripts/spawn-helper.cjs')

exports.default = async function afterPack(context) {
  if (context.electronPlatformName === 'darwin') {
    const resources = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents/Resources')
    makeSpawnHelperExecutable(path.join(resources, 'app.asar.unpacked/node_modules/node-pty'))
  }
  await flipAppFuses(context)
}
