// A user-defined ACP agent: node custom-acp-agent-stub.cjs <state folder>
const fs = require('node:fs')
const path = require('node:path')
const readline = require('node:readline')

const [stateDir, ...restArgs] = process.argv.slice(2)
const log = (event, details = {}) =>
  fs.appendFileSync(
    path.join(stateDir, 'agent.jsonl'),
    `${JSON.stringify({ pid: process.pid, event, ...details })}\n`
  )
const transcript = (sessionId) => path.join(stateDir, `${path.basename(sessionId)}.json`)
const send = (frame) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...frame })}\n`)
const update = (sessionId, body) =>
  send({ method: 'session/update', params: { sessionId, update: body } })
const text = (sessionId, value, sessionUpdate = 'agent_message_chunk') =>
  update(sessionId, { sessionUpdate, content: { type: 'text', text: value } })

const answers = new Map()
const cancels = new Map()
let requests = 0

function ask(method, params) {
  const id = `agent-${++requests}`
  send({ id, method, params })
  return new Promise((resolve) => answers.set(id, resolve))
}

async function writeWithPermission(sessionId) {
  const toolCall = {
    toolCallId: `write-${++requests}`,
    title: 'Write approved.txt',
    kind: 'edit',
    status: 'pending'
  }
  update(sessionId, { sessionUpdate: 'tool_call', ...toolCall })
  const { result } = await ask('session/request_permission', {
    sessionId,
    toolCall,
    options: [
      { optionId: 'yes', name: 'Allow', kind: 'allow_once' },
      { optionId: 'no', name: 'Reject', kind: 'reject_once' }
    ]
  })
  const allowed = result?.outcome?.optionId === 'yes'
  log('permission', { allowed })
  update(sessionId, {
    sessionUpdate: 'tool_call_update',
    toolCallId: toolCall.toolCallId,
    status: allowed ? 'completed' : 'failed'
  })
  return allowed ? 'File written.' : 'File not written.'
}

async function reply(sessionId, prompt) {
  if (prompt.includes('wait')) {
    text(sessionId, 'Waiting to be stopped.')
    await new Promise((resolve) => cancels.set(sessionId, resolve))
    return null
  }
  if (prompt.includes('write')) {
    return writeWithPermission(sessionId)
  }
  text(sessionId, 'You said: ')
  return prompt
}

const methods = {
  initialize: () => ({
    protocolVersion: 1,
    agentCapabilities: { loadSession: true },
    agentInfo: { name: 'custom-acp-agent-stub', version: '1.0.0' },
    authMethods: []
  }),
  'session/new': () => {
    const sessionId = `stub-${process.pid}-${Date.now()}`
    fs.writeFileSync(transcript(sessionId), '[]')
    return { sessionId }
  },
  'session/load': ({ sessionId }) => {
    log('load', { sessionId })
    for (const [sessionUpdate, value] of JSON.parse(fs.readFileSync(transcript(sessionId)))) {
      text(sessionId, value, sessionUpdate)
    }
    return {}
  },
  'session/prompt': async ({ sessionId, prompt }) => {
    const said = prompt.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n')
    log('prompt', { said })
    const answer = await reply(sessionId, said)
    if (answer === null) {
      return { stopReason: 'cancelled' }
    }
    text(sessionId, answer)
    const saved = JSON.parse(fs.readFileSync(transcript(sessionId)))
    saved.push(['user_message_chunk', said], ['agent_message_chunk', answer])
    fs.writeFileSync(transcript(sessionId), JSON.stringify(saved))
    return { stopReason: 'end_turn' }
  }
}

log('start', {
  args: restArgs,
  cwd: process.cwd(),
  secret: process.env.STUB_SECRET,
  pinned: 'ORCA_CUSTOM_ACP_AGENT' in process.env
})
readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  const { id, method, params, ...answer } = JSON.parse(line)
  if (method === undefined) {
    answers.get(id)?.(answer)
    answers.delete(id)
  } else if (method === 'session/cancel') {
    log('cancel')
    cancels.get(params.sessionId)?.()
  } else if (id !== undefined) {
    const run = methods[method]
    send(
      run
        ? { id, result: await run(params) }
        : { id, error: { code: -32601, message: `Method not found: ${method}` } }
    )
  }
})
