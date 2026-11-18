// Combine up to 9 post thumbnails into one 3×3 grid JPEG (900×900), so the AI can judge
// a profile's posters in a single, small request. Drawn on a canvas in a hidden window —
// no extra image libraries needed.

import fs from 'node:fs'
import { BrowserWindow } from 'electron'
import { log } from '../logger'

export async function composeGrid(files: string[], outFile: string): Promise<boolean> {
  const sources = files
    .slice(0, 9)
    .map((f) => {
      try {
        return `data:image/jpeg;base64,${fs.readFileSync(f).toString('base64')}`
      } catch {
        return null
      }
    })
    .filter((x): x is string => !!x)
  if (!sources.length) return false
  const win = new BrowserWindow({ show: false, width: 300, height: 300, webPreferences: { sandbox: true, contextIsolation: true, javascript: true } })
  try {
    await win.loadURL('about:blank')
    const dataUrl: string = await win.webContents.executeJavaScript(
      `(async () => {
        const srcs = ${JSON.stringify(sources)};
        const tile = 300, c = document.createElement('canvas');
        c.width = tile * 3; c.height = tile * 3;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
        await Promise.all(srcs.map((src, i) => new Promise((done) => {
          const img = new Image();
          img.onload = () => {
            // Cover-crop each thumbnail into its square.
            const s = Math.min(img.width, img.height);
            ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, (i % 3) * tile + 2, Math.floor(i / 3) * tile + 2, tile - 4, tile - 4);
            done();
          };
          img.onerror = () => done();
          img.src = src;
        })));
        return c.toDataURL('image/jpeg', 0.82);
      })()`,
      true
    )
    fs.writeFileSync(outFile, Buffer.from(dataUrl.split(',')[1], 'base64'))
    return true
  } catch (err) {
    log.warn('Could not build the Instagram grid image', err)
    return false
  } finally {
    win.destroy()
  }
}
