// Keep the computer awake only while NextLead is working (R6.3): a search or background tasks.
// Released as soon as the work is done. Setting: Settings → Reminders & startup.
import { powerSaveBlocker } from 'electron'
import { getSettings } from '../settings'
import { log } from '../logger'

const holders = new Set<string>()
let blockerId: number | null = null

function update(): void {
  const want = holders.size > 0 && getSettings().desktop.keepAwake !== false
  try {
    if (want && blockerId == null) {
      blockerId = powerSaveBlocker.start('prevent-app-suspension')
      log.info(`Keeping the computer awake while working (${[...holders].join(', ')})`)
    } else if (!want && blockerId != null) {
      if (powerSaveBlocker.isStarted(blockerId)) powerSaveBlocker.stop(blockerId)
      blockerId = null
      log.info('Work done: the computer may sleep again')
    }
  } catch (err) {
    log.warn('Keep-awake failed', err)
  }
}

export function holdAwake(reason: string): void {
  holders.add(reason)
  update()
}
export function releaseAwake(reason: string): void {
  holders.delete(reason)
  update()
}
export const isKeepingAwake = () => blockerId != null
