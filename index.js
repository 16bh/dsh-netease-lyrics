import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'

export const name = 'dsh-netease-lyrics'
export const inject = ['webServer', 'connection']

const route = '/dsh-netease-lyrics/api/playback'
const bundleId = 'com.netease.163music'
const retryDelay = 15_000
const origin = 'https://music.163.com'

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
    if (normalize(song.name) !== title || !Number.isSafeInteger(song.id)) return []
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

async function loadLyrics(track, signal) {
  const results = await request('/api/search/get/web', {
    s: [track.title, track.artist].join(' '), type: '1', limit: '15',
  }, signal)
  const id = matchSong(results.result?.songs ?? [], track)
  if (id === null) return []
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
    title: payload.title,
    artist: payload.artist ?? '',
    album: payload.album ?? '',
    duration: Number.isFinite(duration) ? duration : 0,
    position: Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0,
    sampledAt,
    rate: payload.playing ? Number(payload.playbackRate) || 1 : 0,
  }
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
  let lyrics = null

  function ensureStream() {
    if (process.platform !== 'darwin' || stream || Date.now() < retryAt) return
    const binary = ['/opt/homebrew/bin/media-control', '/usr/local/bin/media-control'].find(existsSync) ?? 'media-control'
    const child = spawn(binary, ['stream', '--no-diff', '--no-artwork', '--micros', '--allow-missing-title'], { stdio: ['ignore', 'pipe', 'ignore'] })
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

  function lyricsFor(track) {
    const key = JSON.stringify([track.title, track.artist, track.album, track.duration])
    if (lyrics?.key === key && Date.now() < lyrics.retryAt) return lyrics.lines

    const entry = { key, lines: [], retryAt: Infinity }
    lyrics = entry
    loadLyrics(track, controller.signal).then(lines => {
      entry.lines = lines
      if (!lines.length) entry.retryAt = Date.now() + 5 * 60_000
    }).catch(() => {
      entry.retryAt = Date.now() + retryDelay
    })
    return entry.lines
  }

  ctx.effect(() => () => {
    controller.abort()
    stream?.kill()
  }, 'netease lyrics: close playback listener')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: route,
    handler(req, res) {
      if (ctx.connection.admit(req).peer?.principal.kind !== 'owner' || req.headers['x-dsh-netease-lyrics'] !== '1') {
        return send(res, 403, { error: 'forbidden' })
      }
      if (req.method !== 'GET') {
        res.setHeader('allow', 'GET')
        return send(res, 405, { error: 'method-not-allowed' })
      }
      ensureStream()
      send(res, 200, { track, lines: track ? lyricsFor(track) : [] })
    },
  }), 'netease lyrics: playback route')
}
