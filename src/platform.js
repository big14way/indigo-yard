// The game's link to the page it is hosted on (OpenGame). Everything here is
// optional: away from that page the calls do nothing and the game plays the same.

import { og } from '@opengamehq/sdk'

let linked = false
const can = (what) => linked && Array.isArray(og.capabilities) && og.capabilities.includes(what)

export async function start({ onPause, onMute }) {
  try {
    await og.init()
    linked = true
    og.onPause(onPause)
    og.audio.onHostMute(onMute)
    og.ready()
  } catch {
    linked = false
  }
}

// Post the player's takings to the "earned" board.
export async function postEarned(naira) {
  if (!can('leaderboards') || naira <= 0) return
  try {
    await og.leaderboard('earned').submit(naira)
  } catch {}
}

// The best takings, with the player's own place. Null when there is no board to read.
export async function takings() {
  if (!can('leaderboards')) return null
  try {
    const board = og.leaderboard('earned')
    const [top, mine] = await Promise.all([board.top({ limit: 8 }), board.me()])
    if (!top.ok) return null
    const myRank = mine.ok ? mine.value?.rank : undefined
    return top.value.entries.map((e) => ({ rank: e.rank, name: e.name ?? 'Guest', score: e.score, mine: e.rank === myRank }))
  } catch {
    return null
  }
}

// Mark an achievement as earned on the page. True once the page has it.
export async function unlock(id) {
  if (!linked) return false
  try {
    return !!(await og.achievements.unlock(id)).ok
  } catch {
    return false
  }
}
