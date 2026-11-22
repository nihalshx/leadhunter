// Signs electron/scrapers/selectors.json with the private Ed25519 key, so installed apps accept it.
//   Key from the SELECTORS_SIGNING_KEY environment variable (GitHub secret) or secrets/selectors-signing-key.pem.
//   node scripts/sign-selectors.cjs [outDir]   → outDir/selectors.json + outDir/selectors.json.sig
// Before publishing a fix: edit selectors.json and raise its "version" by 1.
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..')
const keyPem = process.env.SELECTORS_SIGNING_KEY || (fs.existsSync(path.join(root, 'secrets/selectors-signing-key.pem')) && fs.readFileSync(path.join(root, 'secrets/selectors-signing-key.pem'), 'utf8'))
if (!keyPem) {
  console.error('No signing key: set SELECTORS_SIGNING_KEY or put it in secrets/selectors-signing-key.pem')
  process.exit(1)
}
/** Pasting into GitHub can change line breaks/spaces: rebuild a clean PEM from whatever was pasted
 * (the whole file, the file squashed onto one line, Windows line endings, or just the middle line). */
function cleanPem(raw) {
  const body = String(raw)
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '')
    .replace(/[^A-Za-z0-9+/=]/g, '')
  if (!body) return raw
  return `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`
}
let privateKey
try {
  privateKey = crypto.createPrivateKey(cleanPem(keyPem))
} catch {
  console.error('The signing key could not be read. Paste the whole selectors-signing-key.pem file (all 3 lines) into the SELECTORS_SIGNING_KEY secret again.')
  process.exit(1)
}
const outDir = path.resolve(process.argv[2] || path.join(root, 'release'))
const text = fs.readFileSync(path.join(root, 'electron/scrapers/selectors.json'), 'utf8')
const pack = JSON.parse(text)
if (typeof pack.version !== 'number') throw new Error('selectors.json needs a numeric "version"')
const sig = crypto.sign(null, Buffer.from(text, 'utf8'), privateKey).toString('base64')
// Check it against the public key built into the app before publishing.
const pub = fs.readFileSync(path.join(root, 'electron/scrapers/remoteSelectors.ts'), 'utf8').match(/-----BEGIN PUBLIC KEY-----[\s\S]+?-----END PUBLIC KEY-----/)[0]
if (!crypto.verify(null, Buffer.from(text, 'utf8'), crypto.createPublicKey(pub), Buffer.from(sig, 'base64'))) {
  console.error('This key does not match the public key built into the app. Not signing.')
  process.exit(1)
}
fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(path.join(outDir, 'selectors.json'), text)
fs.writeFileSync(path.join(outDir, 'selectors.json.sig'), sig + '\n')
console.log(`Signed selectors v${pack.version} → ${outDir}`)
