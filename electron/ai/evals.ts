// `npm run eval`: runs tests/agent-evals.json against the AI model chosen in Settings and prints a
// score (which tools the agent chose vs the expected ones). Nothing is changed: plans are never approved.
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { agentReply, defaultModel, type AgentModel } from './agent'
import { log } from '../logger'

export async function runAgentEvals(file = path.join(app.getAppPath(), 'tests', 'agent-evals.json')): Promise<string> {
  const cases = JSON.parse(fs.readFileSync(file, 'utf8')) as { say: string; expect: string[] }[]
  let pass = 0
  const lines: string[] = []
  for (const c of cases) {
    const used: string[] = []
    const model: AgentModel = async (prompt) => {
      const step = await defaultModel(prompt)
      used.push(step.tool)
      return step
    }
    try {
      await agentReply([], c.say, {}, model)
    } catch (err) {
      used.push(`error: ${(err as Error).message}`)
    }
    const ok = c.expect.some((t) => used.includes(t))
    if (ok) pass++
    lines.push(`${ok ? 'PASS' : 'FAIL'}  ${c.say}  →  ${used.join(', ') || '(nothing)'}  (expected one of: ${c.expect.join(', ')})`)
  }
  const report = `Agent eval: ${pass} / ${cases.length} (${Math.round((pass / cases.length) * 100)}%)\n${lines.join('\n')}`
  fs.writeFileSync(path.join(app.getPath('userData'), 'agent-eval.txt'), report)
  log.info(report.split('\n')[0])
  return report
}
