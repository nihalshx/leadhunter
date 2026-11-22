// A tiny stand-in for Electron in tests. Only what the code under test touches.
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nextlead-test-'))
export const app = {
  getPath: (name: string) => {
    const p = path.join(base, name)
    fs.mkdirSync(p, { recursive: true })
    return p
  },
  getVersion: () => '0.0.0-test',
  isPackaged: false,
  on: () => undefined
}
export const safeStorage = {
  isEncryptionAvailable: () => false,
  encryptString: (s: string) => Buffer.from(s),
  decryptString: (b: Buffer) => b.toString()
}
export class BrowserWindow {
  static getAllWindows() {
    return []
  }
  static getFocusedWindow() {
    return null
  }
}
export const session = { fromPartition: () => ({}) }
export const shell = { openPath: async () => '', showItemInFolder: () => undefined, openExternal: async () => undefined }
export const dialog = {}
export const net = {}
export const protocol = {}
export const nativeImage = {}
export class Notification {}
let blockId = 0
const started = new Set<number>()
export const powerSaveBlocker = {
  start: () => (started.add(++blockId), blockId),
  stop: (id: number) => void started.delete(id),
  isStarted: (id: number) => started.has(id)
}
export default { app, safeStorage, BrowserWindow, session, shell, dialog, net, protocol, nativeImage, Notification, powerSaveBlocker }
