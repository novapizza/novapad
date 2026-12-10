const yaml = require('js-yaml')
const fs = require('fs')
const path = require('path')

const base = yaml.load(fs.readFileSync(path.join(__dirname, 'electron-builder.yml'), 'utf8'))

const {
  AZURE_TRUSTED_SIGNING_ENDPOINT,
  AZURE_CODE_SIGNING_ACCOUNT_NAME,
  AZURE_CERT_PROFILE_NAME,
  AZURE_PUBLISHER_NAME,
  R2_RELEASES_ACCOUNT_ID,
  R2_RELEASES_BUCKET,
  GH_TOKEN,
} = process.env

const allAzureVarsSet = [
  AZURE_TRUSTED_SIGNING_ENDPOINT,
  AZURE_CODE_SIGNING_ACCOUNT_NAME,
  AZURE_CERT_PROFILE_NAME,
  AZURE_PUBLISHER_NAME,
].every(Boolean)

// node-pty (the terminal's PTY backend, main process) is a native module, so
// npmRebuild runs @electron/rebuild to build it against Electron's headers for
// each target platform/arch. @electron/rebuild compiles every installed native
// prod dep, so magika's unused optional @tensorflow/tfjs-node is kept out of the
// install via package.json `pnpm.ignoredOptionalDependencies` (pnpm ignores the
// .npmrc `omit=optional`). nodeGypRebuild stays off: the app itself has no
// binding.gyp.
const nativeRebuild = {
  nodeGypRebuild: false,
  npmRebuild: true,
}

// Build publish targets only when env vars are present — avoids URL parse errors
// when running locally without R2/GH credentials.
const publish = []
if (R2_RELEASES_ACCOUNT_ID && R2_RELEASES_BUCKET) {
  publish.push({
    provider: 's3',
    bucket: R2_RELEASES_BUCKET,
    region: 'auto',
    endpoint: `https://${R2_RELEASES_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    acl: null,
  })
}
if (GH_TOKEN) {
  publish.push({ provider: 'github' })
}

const config = {
  ...base,
  ...nativeRebuild,
  ...(publish.length ? { publish } : {}),
}

module.exports = allAzureVarsSet
  ? {
      ...config,
      win: {
        ...base.win,
        azureSignOptions: {
          publisherName: AZURE_PUBLISHER_NAME,
          endpoint: AZURE_TRUSTED_SIGNING_ENDPOINT,
          codeSigningAccountName: AZURE_CODE_SIGNING_ACCOUNT_NAME,
          certificateProfileName: AZURE_CERT_PROFILE_NAME,
        },
      },
    }
  : config
