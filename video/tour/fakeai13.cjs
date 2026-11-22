// Stand-in AI for the 1.3 tour (OpenAI-style). Answers like a real model would for the demo commands only.
const http = require('http')
const agent = (p) => {
  const msg = (p.split("Owner's new message:")[1] || '').split('\n')[0]
  const planned = (p.split('Proposed for approval so far:')[1] || '').split('\n')[0]
  const results = p.split('Results so far:')[1] || ''
  if (/follow-up for Pearl/i.test(msg)) {
    if (!/follow-up/i.test(planned)) return { tool: 'set_follow_up', args: { leads: 'Pearl Dental Care', when: 'tomorrow', time: '16:00' } }
    if (!/note/i.test(planned)) return { tool: 'add_lead_note', args: { lead: 'Pearl Dental Care', text: 'Send price list' } }
    return { tool: 'answer', args: {}, answer: 'Done planning: follow-up for Pearl Dental Care tomorrow at 4 pm, and a note “Send price list”. Approve to apply.' }
  }
  if (/interested/i.test(msg)) {
    if (!results.includes('find_leads')) return { tool: 'find_leads', args: { status: 'Interested' } }
    const ids = [...results.matchAll(/#(\d+) /g)].map((m) => Number(m[1])).slice(0, 5)
    return { tool: 'answer', args: { leadIds: ids }, answer: 'Here are your Interested leads you have not called this week.' }
  }
  return { tool: 'answer', args: {}, answer: 'Sure — what would you like me to do?' }
}
http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    const body = b ? JSON.parse(b) : {}
    if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'demo' }] }))
    const user = (body.messages || []).find((m) => m.role === 'user')
    const text = !user ? '' : typeof user.content === 'string' ? user.content : user.content.map((c) => c.text || '').join(' ')
    const out = /Owner's new message/.test(text) ? agent(text) : { ok: true }
    setTimeout(() => res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }], usage: { prompt_tokens: 900, completion_tokens: 60 } })), 700)
  })
}).listen(47211, '127.0.0.1', () => console.log('fake ai 1.3 up'))
