// electron-builder hook: harden the packaged app with Electron fuses (idea from Frigade's
// Yogurt). Fuses are switches baked into the app's executable:
//  - RunAsNode off: the app can't be misused as a plain Node.js program.
//  - NODE_OPTIONS and --inspect off: nobody can inject code or attach a debugger.
//  - Cookies encrypted on disk (website and Instagram sessions).
//  - Only load the app's code from its own app.asar archive.
const path = require('node:path')
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses')

exports.default = async function afterPack(context) {
  const { electronPlatformName, appOutDir, packager } = context
  const product = packager.appInfo.productFilename
  const target =
    electronPlatformName === 'darwin'
      ? path.join(appOutDir, `${product}.app`)
      : electronPlatformName === 'win32'
        ? path.join(appOutDir, `${product}.exe`)
        : path.join(appOutDir, packager.executableName)
  await flipFuses(target, {
    version: FuseVersion.V1,
    // macOS: the ad-hoc signature is redone by electron-builder after this hook.
    resetAdHocDarwinSignature: electronPlatformName === 'darwin',
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true
  })
  console.log(`  • Electron fuses set on ${path.basename(target)}`)
}
