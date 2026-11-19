// Runs after `npm install` / `npm ci`. node-llama-cpp tests its engine file by starting a helper
// process before loading it. Inside NextLead's offline-AI background process (an Electron utility
// process) that's impossible: utilityProcess isn't available there, and child_process.fork() needs
// the RunAsNode fuse that the installed app switches off for security. So, like Frigade's Yogurt
// (MIT, patches/node-llama-cpp@3.22.1.patch), we load it untested there; if a graphics driver
// crashes the engine, NextLead restarts it on the processor only (electron/ai/local.ts).
const fs = require('node:fs')
const path = require('node:path')

const file = path.join(__dirname, '..', 'node_modules', 'node-llama-cpp', 'dist', 'bindings', 'utils', 'testBindingBinary.js')
const MARK = '// NextLead: skip the binary test inside an Electron utility process'
if (!fs.existsSync(file)) process.exit(0)
let src = fs.readFileSync(file, 'utf8')
if (src.includes(MARK)) process.exit(0)
const anchor = '    try {\n        const runningInsideSnapOnLinux'
if (!src.includes(anchor)) {
  console.warn('[patch-node-llama-cpp] anchor not found — node-llama-cpp changed; offline AI may not start in the installed app')
  process.exit(0)
}
src = src.replace(anchor, `    ${MARK}\n    if (runningInElectron && process.parentPort != null)\n        return true;\n${anchor}`)
fs.writeFileSync(file, src)
console.log('[patch-node-llama-cpp] applied')
