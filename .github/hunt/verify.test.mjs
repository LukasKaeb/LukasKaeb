import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { addSolver, judge, proofFor } from './verify.mjs'

const phrase = 'not the real phrase'
const body = (proof, team = 'Human and agent, together') => `### Case proof\n\n${proof}\n\n### Who solved it?\n\n${team}`
const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8')

test('accepts the right proof, whatever the case of the login', () => {
  assert.deepEqual(judge(body(proofFor(phrase, 'octocat')), 'OctoCat', phrase), { solved: true, team: 'human + agent' })
  assert.equal(judge(body(proofFor(phrase, 'octocat')).replace(/\n/g, '\r\n'), 'octocat', phrase).solved, true)
})
test("rejects someone else's proof, the bare phrase and an empty body", () => {
  assert.equal(judge(body(proofFor(phrase, 'octocat')), 'copycat', phrase).solved, false)
  assert.equal(judge(body(phrase), 'octocat', phrase).solved, false)
  assert.equal(judge('', 'octocat', phrase).solved, false)
})
test('never passes free text through as the team', () => {
  assert.equal(judge(body('x', '<img src=x> | [spam](http://x)'), 'a', phrase).team, 'unknown species')
})
test('adds solvers to the real README once each and changes nothing else', () => {
  const one = addSolver(readme, 'octocat', 'human + agent', '2026-12-22')
  const two = addSolver(one, 'octo', 'agent, unsupervised', '2026-12-23')
  assert.match(two, /\| \[octocat\].*\n\| \[octo\]/)
  assert.equal(addSolver(two, 'OctoCat', 'human + agent', '2026-12-24'), two)
  assert.equal(two.split('<!-- hunt:end -->')[1], readme.split('<!-- hunt:end -->')[1])
  assert.equal(two.split('<!-- hunt:start -->')[0], readme.split('<!-- hunt:start -->')[0])
})
test('fails loudly when the markers are gone', () => {
  assert.throws(() => addSolver('no markers', 'a', 'b', 'c'))
})
