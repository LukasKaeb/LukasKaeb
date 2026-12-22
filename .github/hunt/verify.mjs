// Checks a "Close the case" issue and adds the solver to the README.
// The issue body is untrusted: only a hex hash and one of three fixed team names are ever used from it.
import { createHash, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const START = '<!-- hunt:start -->'
const END = '<!-- hunt:end -->'
const TEAMS = {
  'Human and agent, together': 'human + agent',
  'Human only, no AI': 'human (allegedly)',
  'Agent, unsupervised': 'agent, unsupervised',
}

export const proofFor = (phrase, login) =>
  createHash('sha256').update(`${phrase}:${login.toLowerCase()}`).digest('hex')

const field = (body, label) =>
  body.replace(/\r/g, '').split(`### ${label}\n`)[1]?.split('\n### ')[0].trim() ?? ''

export function judge(body, login, phrase) {
  const given = field(body, 'Case proof').toLowerCase().match(/\b[0-9a-f]{64}\b/)?.[0]
  const solved = !!given && timingSafeEqual(Buffer.from(given), Buffer.from(proofFor(phrase, login)))
  return { solved, team: TEAMS[field(body, 'Who solved it?')] ?? 'unknown species' }
}

export function addSolver(readme, login, team, date) {
  const from = readme.indexOf(START)
  const to = readme.indexOf(END)
  if (from < 0 || to < from) throw new Error('hunt markers are missing from README.md')
  const rows = readme.slice(from + START.length, to).split('\n').filter((l) => l.startsWith('| ['))
  if (rows.some((r) => r.toLowerCase().startsWith(`| [${login.toLowerCase()}]`))) return readme
  rows.push(`| [${login}](https://github.com/${login}) | ${team} | ${date} |`)
  const table = ['| Detective | Species | Case closed |', '| --- | --- | --- |', ...rows].join('\n')
  return `${readme.slice(0, from + START.length)}\n\n${table}\n\n${readme.slice(to)}`
}

async function main() {
  const phrase = process.env.HUNT_PHRASE
  if (!phrase) throw new Error('the HUNT_PHRASE secret is not set')
  const { issue } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const repo = `/repos/${process.env.GITHUB_REPOSITORY}`
  const api = async (method, path, data) => {
    const res = await fetch(`https://api.github.com${path}`, {
      method,
      headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json' },
      body: data && JSON.stringify(data),
    })
    if (!res.ok) throw Object.assign(new Error(`${method} ${path}: ${res.status} ${await res.text()}`), { status: res.status })
    return res.json()
  }

  const login = issue.user.login
  const { solved, team } = judge(issue.body ?? '', login, phrase)
  if (solved) {
    // Two solvers at once: the second write gets a 409, so read again and retry.
    for (let attempt = 1; ; attempt++) {
      const file = await api('GET', `${repo}/contents/README.md`)
      const before = Buffer.from(file.content, 'base64').toString('utf8')
      const after = addSolver(before, login, team, issue.created_at.slice(0, 10))
      if (after === before) break
      try {
        await api('PUT', `${repo}/contents/README.md`, {
          message: `case 3101: closed by ${login}`, sha: file.sha, content: Buffer.from(after).toString('base64'),
        })
        break
      } catch (e) {
        if (e.status !== 409 || attempt === 5) throw e
      }
    }
  }
  await api('POST', `${repo}/issues/${issue.number}/comments`, {
    body: solved
      ? `Case closed. You are on [the wall](https://github.com/${process.env.GITHUB_REPOSITORY_OWNER}), filed under **${team}**.\n\nAgent 3101 has been returned to its worktree. It has already asked for production access.`
      : 'The gate says no. Agent 3101 sends its regards.\n\nCheck the order of the words, use lowercase and single spaces, and hash with **your own** username. Then open a new issue to try again.',
  })
  await api('PATCH', `${repo}/issues/${issue.number}`, { state: 'closed', state_reason: solved ? 'completed' : 'not_planned' })
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
