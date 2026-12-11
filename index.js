import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { setTimeout } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

export const name = 'dsh-netease-lyrics'
export const inject = ['webServer', 'connection']

const route = '/dsh-netease-lyrics/api/playback'
const bundleId = 'com.netease.163music'
const retryDelay = 15_000
const origin = 'https://music.163.com'
const artworkTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const exec = promisify(execFile)
const mediaControl = ['/opt/homebrew/bin/media-control', '/usr/local/bin/media-control'].find(existsSync) ?? 'media-control'
const heartScript = fileURLToPath(new URL('./heart.js', import.meta.url))
const mediaCommands = new Map([
  ['previous', ['PreviousTrack', 'previous-track']],
  ['play', ['Play', 'play']],
  ['pause', ['Pause', 'pause']],
  ['next', ['NextTrack', 'next-track']],
])
const heartActions = new Map([['like', 'liked'], ['unlike', 'unliked']])

export function parseLyrics(lrc) {
  if (typeof lrc !== 'string') return []
  const offset = Number(lrc.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] ?? 0)
  const lines = new Map()
  const stamp = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g
  for (const row of lrc.split(/\r?\n/)) {
    const lyric = row.replace(stamp, '').trim()
    if (!lyric || /^(?:作词|作曲|编曲|制作人?|混音|母带|监制|出品|原唱|OP|SP|Lyricist|Composer)\s*[:：]/i.test(lyric)) continue
    for (const match of row.matchAll(stamp)) {
      const [, minutes, seconds, fraction = ''] = match
      const at = Math.max(0, Number(minutes) * 60_000 + Number(seconds) * 1000 + Number(fraction.padEnd(3, '0')) + offset)
      lines.set(at, lyric)
    }
  }
  return [...lines].sort(([a], [b]) => a - b)
}

function normalize(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '')
}

export function matchSong(songs, track) {
  const artists = track.artist.split(/\s*[/／,，、&＆]\s*/).map(normalize).filter(Boolean)
  const title = normalize(track.title)
  const album = normalize(track.album)
  const candidates = songs.flatMap(song => {
    if (normalize(song.name) !== title || !Number.isSafeInteger(song.id) || song.id <= 0) return []
    const names = (song.artists ?? []).map(artist => normalize(artist.name))
    if (!artists.length || !artists.every(artist => names.includes(artist))) return []
    const difference = track.duration > 0 ? Math.abs(song.duration / 1000 - track.duration) : 0
    if (!Number.isFinite(difference) || difference > 4) return []
    return [{ song, albumMatch: album !== '' && album === normalize(song.album?.name), difference }]
  }).sort((a, b) => Number(b.albumMatch) - Number(a.albumMatch) || a.difference - b.difference)

  const [first, second] = candidates
  if (second && first.albumMatch === second.albumMatch && Math.abs(first.difference - second.difference) < 0.5) return null
  return first?.song.id ?? null
}

async function request(path, params, signal) {
  const url = new URL(path, origin)
  url.search = new URLSearchParams(params)
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  })
  if (!response.ok) throw new Error('NetEase Music request failed')
  const body = await response.json()
  if (body.code !== 200) throw new Error('NetEase Music response failed')
  return body
}

async function findSongId(track, signal) {
  const results = await request('/api/search/get/web', {
    s: [track.title, track.artist].join(' '), type: '1', limit: '15',
  }, signal)
  return matchSong(results.result?.songs ?? [], track)
}

async function loadLyrics(id, signal) {
  const body = await request('/api/song/lyric', { id, lv: '1' }, signal)
  return parseLyrics(body.lrc?.lyric)
}

function playback(payload) {
  if (payload?.bundleIdentifier !== bundleId || !payload.title) return null
  const timestamp = Number(payload.timestampEpochMicros) / 1000
  const sampledAt = Number.isFinite(timestamp) ? timestamp : Date.now()
  const elapsed = Number(payload.elapsedTimeMicros) / 1000
  const duration = Number(payload.durationMicros) / 1000000
  return {
    itemId: payload.contentItemIdentifier ?? null,
    commands: (payload.supportedCommands ?? []).filter(command => command.enabled).map(command => command.name),
    title: payload.title,
    artist: payload.artist ?? '',
    album: payload.album ?? '',
    duration: Number.isFinite(duration) ? duration : 0,
    position: Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0,
    sampledAt,
    rate: payload.playing ? Number(payload.playbackRate) || 1 : 0,
  }
}

async function readHeart(signal, desired) {
  const args = ['-l', 'JavaScript', heartScript]
  if (desired) args.push(desired)
  const { stdout } = await exec('/usr/bin/osascript', args, { timeout: 1800, signal })
  return stdout.trim()
}

function send(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

export function apply(ctx) {
  const controller = new AbortController()
  let stream
  let track = null
  let retryAt = 0
  let songCache = null
  let heart = null
  let commanding = false
  let artwork = null

  function ensureStream() {
    if (process.platform !== 'darwin' || stream || Date.now() < retryAt) return
    const child = spawn(mediaControl, ['stream', '--no-diff', '--no-artwork', '--micros', '--allow-missing-title'], { stdio: ['ignore', 'pipe', 'ignore'] })
    const events = createInterface({ input: child.stdout })
    stream = child
    events.on('line', line => {
      try {
        const event = JSON.parse(line)
        if (event.type === 'data') track = playback(event.payload)
      } catch {
        // A malformed event can be skipped while retaining the last valid position.
      }
    })
    child.on('error', () => {})
    child.once('close', () => {
      events.close()
      stream = null
      track = null
      retryAt = Date.now() + retryDelay
    })
  }

  function songFor(track) {
    const key = JSON.stringify([track.title, track.artist, track.album, track.duration])
    const previous = songCache?.key === key ? songCache : null
    if (previous && Date.now() < previous.retryAt) return previous

    const entry = { key, songId: previous?.songId ?? null, lines: [], retryAt: Infinity }
    songCache = entry
    async function update() {
      entry.songId ??= await findSongId(track, controller.signal)
      if (entry.songId !== null) entry.lines = await loadLyrics(entry.songId, controller.signal)
      if (!entry.lines.length) entry.retryAt = Date.now() + 5 * 60_000
    }
    update().catch(() => {
      entry.retryAt = Date.now() + retryDelay
    })
    return entry
  }

  async function coverFor(itemId) {
    if (!itemId || track?.itemId !== itemId) return null
    if (artwork?.itemId !== itemId) {
      const image = exec(mediaControl, ['get', '--micros'], {
        timeout: 2000, maxBuffer: 2 * 1024 * 1024, signal: controller.signal,
      }).then(({ stdout }) => {
        const payload = JSON.parse(stdout)
        if (playback(payload)?.itemId !== itemId || !artworkTypes.has(payload.artworkMimeType)) return null
        const data = payload.artworkData
        return typeof data === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(data)
          ? `data:${payload.artworkMimeType};base64,${data}`
          : null
      }).catch(() => null)
      artwork = { itemId, image }
    }
    const image = await artwork.image
    return track?.itemId === itemId ? image : null
  }

  function heartFor(current) {
    if (!current?.itemId) return 'unavailable'
    if (heart?.itemId !== current.itemId) heart = { itemId: current.itemId, state: 'checking', nextRead: 0 }
    const entry = heart
    if (!commanding && Date.now() >= entry.nextRead) {
      entry.nextRead = Infinity
      readHeart(controller.signal).then(state => {
        entry.state = state
      }).catch(() => {
        entry.state = 'unavailable'
      }).finally(() => {
        entry.nextRead = Date.now() + 5000
      })
    }
    return entry.state
  }

  async function perform(req, res) {
    const { searchParams } = new URL(req.url, 'http://localhost')
    const action = searchParams.get('action')
    const itemId = searchParams.get('item')
    const command = mediaCommands.get(action)
    const desired = heartActions.get(action)
    if (!command && !desired) return send(res, 400, { error: 'invalid-action' })
    if (commanding) return send(res, 409, { error: 'busy' })
    if (!itemId || track?.itemId !== itemId) return send(res, 409, { error: 'track-changed' })

    commanding = true
    try {
      const { stdout } = await exec(mediaControl, ['get', '--no-artwork', '--micros'], { timeout: 2000, signal: controller.signal })
      const current = playback(JSON.parse(stdout))
      if (current?.itemId !== itemId) return send(res, 409, { error: 'track-changed' })
      if (command) {
        const [capability, argument] = command
        if (!current.commands.includes(capability)) return send(res, 409, { error: 'unsupported-command' })
        await exec(mediaControl, [argument], { timeout: 2000, signal: controller.signal })
        return send(res, 200, { ok: true })
      }

      let state = await readHeart(controller.signal, desired)
      if (state === 'pending') {
        for (const delay of [150, 300, 500]) {
          await setTimeout(delay, undefined, { signal: controller.signal })
          state = await readHeart(controller.signal)
          if (state === desired || track?.itemId !== itemId) break
        }
      }
      if (track?.itemId !== itemId) return send(res, 409, { error: 'track-changed' })
      heart = { itemId, state, nextRead: Date.now() + 5000 }
      if (state === desired) return send(res, 200, { ok: true, heart: state })
      return send(res, 409, { error: state === 'permission-required' ? state : 'heart-unconfirmed' })
    } catch {
      if (!res.destroyed) return send(res, 503, { error: 'command-failed' })
    } finally {
      commanding = false
    }
  }

  ctx.effect(() => () => {
    controller.abort()
    stream?.kill()
  }, 'netease lyrics: close playback listener')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: route,
    async handler(req, res) {
      if (ctx.connection.admit(req).peer?.principal.kind !== 'owner' || req.headers['x-dsh-netease-lyrics'] !== '1') {
        return send(res, 403, { error: 'forbidden' })
      }
      if (req.method === 'POST') return perform(req, res)
      if (req.method !== 'GET') {
        res.setHeader('allow', 'GET, POST')
        return send(res, 405, { error: 'method-not-allowed' })
      }
      ensureStream()
      const cover = new URL(req.url ?? route, 'http://localhost').searchParams.get('cover')
      if (cover !== null) {
        const image = await coverFor(cover)
        if (!res.destroyed) return send(res, 200, { image })
        return
      }
      const song = track ? songFor(track) : null
      const songUrl = song?.songId == null ? null : `${origin}/song?id=${song.songId}`
      send(res, 200, { track, lines: song?.lines ?? [], songUrl, heart: heartFor(track) })
    },
  }), 'netease lyrics: playback route')
}
