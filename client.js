window.__ModuleLoader__.load({
  id: 'dsh-netease-lyrics',
  factory(require) {
    const { createElement: h, useEffect, useState } = require('react')
    const { createPortal } = require('react-dom')
    const route = '/dsh-netease-lyrics/api/playback'
    const bottom = '[data-shell-bottom]'

    function activeLine(track, lines) {
      const elapsed = track.position + Math.max(0, Date.now() - track.sampledAt) * track.rate
      const position = track.duration > 0 ? Math.min(elapsed, track.duration * 1000) : elapsed
      const next = lines.findIndex(([time]) => time > position)
      const index = next < 0 ? lines.length - 1 : next - 1
      return {
        text: lines[index]?.[1] ?? track.title,
        key: JSON.stringify([track.title, track.artist, lines[index]?.[0]]),
        nextIn: next >= 0 && track.rate > 0 && (!track.duration || position < track.duration * 1000)
          ? (lines[next][0] - position) / track.rate
          : null,
      }
    }

    function Lyrics() {
      const [target, setTarget] = useState(() => document.querySelector(bottom))
      const [playback, setPlayback] = useState(null)
      const [, setTick] = useState(0)

      useEffect(() => {
        const slot = document.querySelector('[data-shell-overlay]')
        if (!slot?.parentElement) return
        const resolve = () => setTarget(document.querySelector(bottom))
        resolve()
        const observer = new MutationObserver(resolve)
        observer.observe(slot.parentElement, { childList: true })
        return () => observer.disconnect()
      }, [])

      useEffect(() => {
        const controller = new AbortController()
        let refreshing = false
        async function refresh() {
          if (document.hidden || refreshing) return
          refreshing = true
          try {
            const response = await fetch(new URL(route, document.baseURI), {
              headers: { 'x-dsh-netease-lyrics': '1' },
              signal: controller.signal,
            })
            if (!response.ok) throw new Error('Playback request failed')
            const data = await response.json()
            if (!controller.signal.aborted) setPlayback(data)
          } catch {
            if (!controller.signal.aborted) setPlayback(null)
          } finally {
            refreshing = false
          }
        }
        refresh()
        const timer = window.setInterval(refresh, 1500)
        document.addEventListener('visibilitychange', refresh)
        return () => {
          controller.abort()
          window.clearInterval(timer)
          document.removeEventListener('visibilitychange', refresh)
        }
      }, [])

      const track = playback?.track
      const line = track ? activeLine(track, playback.lines) : null
      const nextIn = line?.nextIn
      useEffect(() => {
        if (nextIn == null) return
        const timer = window.setTimeout(() => setTick(tick => tick + 1), Math.max(16, nextIn))
        return () => window.clearTimeout(timer)
      }, [line?.key, nextIn])

      if (!target || !line) return null
      const label = [track.title, track.artist].filter(Boolean).join(' · ')
      return createPortal(h('div', {
        className: 'dsh-netease-lyrics',
        'aria-label': '网易云音乐歌词',
        title: label + '\n' + line.text,
      }, h('span', { key: line.key, className: 'dsh-netease-lyrics-line' }, line.text)), target)
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const style = document.createElement('style')
        style.textContent = [
          '[data-shell-bottom]:has(> .dsh-netease-lyrics) {',
          '  display: grid; grid-template-columns: 1fr minmax(0, 640px) 1fr; align-items: center;',
          '  border-top: 1px solid var(--dsw-alias-border-l2);',
          '}',
          '[data-shell-bottom]:has(> .dsh-netease-lyrics):has(.dsh-btb-bar) {',
          '  grid-template-columns: minmax(0, 1fr) minmax(0, min(50%, 640px)) minmax(0, 1fr);',
          '}',
          "[data-shell-bottom]:has(> .dsh-netease-lyrics) > :has(.dsh-btb-bar),",
          "[data-shell-bottom]:has(> .dsh-netease-lyrics) .dsh-btb-bar {",
          '  grid-area: 1 / 3; min-width: 0; border-top: 0; background: transparent;',
          '}',
          '.dsh-netease-lyrics {',
          '  grid-area: 1 / 2; min-width: 0; height: 24px; padding: 0 12px; box-sizing: border-box;',
          '  overflow: hidden; text-align: center; white-space: nowrap;',
          '  color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 24px;',
          '}',
          '.dsh-netease-lyrics-line {',
          '  display: block; overflow: hidden; text-overflow: ellipsis;',
          '  animation: dsh-netease-lyrics-slide 180ms ease-out both;',
          '}',
          '@keyframes dsh-netease-lyrics-slide { from { transform: translateY(8px); opacity: 0; } }',
          '@media (prefers-reduced-motion: reduce) { .dsh-netease-lyrics-line { animation: none; } }',
        ].join('\n')
        ctx.effect(() => {
          document.head.append(style)
          return () => style.remove()
        })
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'netease-lyrics',
        }, Lyrics))
      },
    }
  },
})
