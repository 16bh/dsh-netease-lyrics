window.__ModuleLoader__.load({
  id: 'dsh-netease-lyrics',
  factory(require) {
    const { createElement: h, useEffect, useLayoutEffect, useRef, useState } = require('react')
    const { createPortal } = require('react-dom')
    const route = '/dsh-netease-lyrics/api/playback'
    const bottom = '[data-shell-bottom]'
    const turnMarks = '[data-conversation-scroll] nav[aria-label] button[data-index][aria-label]'
    const headers = { 'x-dsh-netease-lyrics': '1' }
    const positionKey = 'dsh-netease-lyrics:horizontal-position'
    const batteryItems = '.dsh-btb-bar > .dsh-btb-device'
    const edgePadding = 6

    function readPosition() {
      try {
        const stored = window.localStorage.getItem(positionKey)
        const fraction = Number(stored)
        if (stored !== null && Number.isFinite(fraction) && fraction >= 0 && fraction <= 1) return fraction
      } catch {
        // The bottom bar can still be positioned when storage is unavailable.
      }
      return 0.5
    }

    function clampPosition(fraction, { min, max }) {
      return Math.min(max, Math.max(min, fraction))
    }

    function Player({ target, playing, children }) {
      const ref = useRef(null)
      const gesture = useRef(null)
      const [position, setPosition] = useState(readPosition)
      const [bounds, setBounds] = useState({ width: 0, min: 0.5, max: 0.5 })
      const [dragging, setDragging] = useState(false)
      const renderedPosition = clampPosition(position, bounds)

      useLayoutEffect(() => {
        const player = ref.current

        function measure() {
          const { left, width } = target.getBoundingClientRect()
          if (!width) return
          const halfPlayer = player.getBoundingClientRect().width / 2
          const rightBoundary = [...target.querySelectorAll(batteryItems)].reduce(
            (edge, item) => Math.min(edge, item.getBoundingClientRect().left), left + width,
          )
          const min = (halfPlayer + edgePadding) / width
          const max = Math.max(min, (rightBoundary - left - halfPlayer - edgePadding) / width)
          setBounds(previous => previous.width === width && previous.min === min && previous.max === max
            ? previous : { width, min, max })
        }

        const resize = new ResizeObserver(measure)
        function watch() {
          resize.disconnect()
          resize.observe(target)
          resize.observe(player)
          for (const item of target.querySelectorAll(batteryItems)) resize.observe(item)
          measure()
        }
        const changes = new MutationObserver(records => {
          if (records.some(record => !player.contains(record.target))) watch()
        })
        changes.observe(target, { childList: true, subtree: true })
        watch()
        return () => {
          changes.disconnect()
          resize.disconnect()
        }
      }, [target])

      function savePosition(fraction) {
        setPosition(fraction)
        try {
          window.localStorage.setItem(positionKey, String(fraction))
        } catch {
          // A storage error leaves the in-window position available.
        }
      }

      function beginDrag(event) {
        if (event.button !== 0 || !bounds.width || gesture.current) return
        event.currentTarget.setPointerCapture(event.pointerId)
        gesture.current = { pointerId: event.pointerId, startX: event.clientX, position, renderedPosition }
        setDragging(true)
      }

      function dragPosition(event, start) {
        const distance = event.clientX - start.startX
        return clampPosition(start.renderedPosition + distance / bounds.width, bounds)
      }

      function moveDrag(event) {
        const start = gesture.current
        if (start?.pointerId === event.pointerId) setPosition(dragPosition(event, start))
      }

      function finishDrag(event) {
        const start = gesture.current
        if (start?.pointerId !== event.pointerId) return
        gesture.current = null
        setDragging(false)
        if (event.type === 'pointerup' && event.clientX !== start.startX) {
          savePosition(dragPosition(event, start))
        } else {
          setPosition(start.position)
        }
      }

      function moveWithKeyboard(event) {
        const step = 16 / bounds.width
        const positions = {
          ArrowLeft: renderedPosition - step,
          ArrowRight: renderedPosition + step,
          Home: bounds.min,
          End: bounds.max,
        }
        if (!bounds.width || dragging || !Object.hasOwn(positions, event.key)) return
        event.preventDefault()
        savePosition(clampPosition(positions[event.key], bounds))
      }

      return h('div', {
        ref,
        className: 'dsh-netease-player',
        'data-playing': playing,
        style: { transform: `translateX(${(renderedPosition - 0.5) * bounds.width}px)` },
      }, h('button', {
        type: 'button',
        role: 'slider',
        className: 'dsh-netease-drag',
        title: '拖动播放器',
        'aria-label': '播放器横向位置',
        'aria-valuemin': Math.round(bounds.min * 100),
        'aria-valuemax': Math.round(bounds.max * 100),
        'aria-valuenow': Math.round(renderedPosition * 100),
        'data-dragging': dragging,
        onPointerDown: beginDrag,
        onPointerMove: moveDrag,
        onPointerUp: finishDrag,
        onPointerCancel: finishDrag,
        onLostPointerCapture: finishDrag,
        onKeyDown: moveWithKeyboard,
      }, h('svg', { width: 12, height: 16, viewBox: '0 0 12 16', 'aria-hidden': true },
        h('path', {
          d: 'M4 4h.01M8 4h.01M4 8h.01M8 8h.01M4 12h.01M8 12h.01',
          stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round',
        }))), children)
    }
    const icons = {
      previous: 'M5 5v14m14-14-10 7 10 7Z',
      play: 'M8 5 19 12 8 19Z',
      pause: 'M9 5v14m6-14v14',
      next: 'M19 5v14M5 5l10 7-10 7Z',
      heart: 'M20.8 8.7c0 4.1-8.8 9.6-8.8 9.6S3.2 12.8 3.2 8.7a4.6 4.6 0 0 1 8.8-1.8 4.6 4.6 0 0 1 8.8 1.8Z',
      share: 'M12 15V3m-4 4 4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
    }

    function controlButton(icon, label, handler, disabled, pressed) {
      return h('button', {
        type: 'button', className: 'dsh-netease-control', title: label,
        'aria-label': label, 'aria-pressed': pressed, onClick: handler, disabled,
      }, h('svg', {
        width: 17, height: 17, viewBox: '0 0 24 24', fill: pressed ? 'currentColor' : 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      }, h('path', { d: icons[icon] })))
    }

    function lyricFrame(track, lines) {
      const elapsed = track.position + Math.max(0, Date.now() - track.sampledAt) * track.rate
      const position = track.duration > 0 ? Math.min(elapsed, track.duration * 1000) : elapsed
      const next = lines.findIndex(([time]) => time > position)
      const index = next < 0 ? lines.length - 1 : next - 1
      return {
        text: lines[index]?.[1] ?? (lines.length ? '' : '暂无同步歌词'),
        hasActive: index >= 0,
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
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState('')
      const [cover, setCover] = useState(null)
      const actionPending = useRef(false)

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
              headers,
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
      const itemId = track?.itemId
      useEffect(() => {
        if (!itemId) return
        const controller = new AbortController()
        const url = new URL(route, document.baseURI)
        url.searchParams.set('cover', itemId)
        fetch(url, { headers, signal: controller.signal })
          .then(response => response.ok ? response.json() : null)
          .then(data => { if (!controller.signal.aborted) setCover({ itemId, image: data?.image }) })
          .catch(() => {})
        return () => controller.abort()
      }, [itemId])

      const line = track ? lyricFrame(track, playback.lines) : null
      const nextIn = line?.nextIn
      useEffect(() => {
        if (nextIn == null) return
        const timer = window.setTimeout(() => setTick(tick => tick + 1), Math.max(16, nextIn))
        return () => window.clearTimeout(timer)
      }, [line?.key, nextIn])

      useEffect(() => {
        if (!notice) return
        const timer = window.setTimeout(() => setNotice(''), 2500)
        return () => window.clearTimeout(timer)
      }, [notice])

      async function command(action) {
        if (actionPending.current || !track?.itemId) return
        actionPending.current = true
        setBusy(true)
        setNotice('')
        try {
          const url = new URL(route, document.baseURI)
          url.search = new URLSearchParams({ action, item: track.itemId })
          const response = await fetch(url, { method: 'POST', headers, signal: AbortSignal.timeout(8000) })
          const result = await response.json()
          if (!response.ok) {
            const messages = {
              'track-changed': '歌曲已切换',
              'permission-required': '红心需要辅助功能权限',
              'heart-unconfirmed': '暂时无法确认红心状态',
            }
            setNotice(messages[result.error] ?? '网易云音乐操作失败')
            return
          }
          if (result.heart) {
            setPlayback(current => current?.track?.itemId === track.itemId
              ? { ...current, heart: result.heart } : current)
          }
        } catch {
          setNotice('网易云音乐操作失败')
        } finally {
          actionPending.current = false
          setBusy(false)
        }
      }

      async function shareSong() {
        if (!playback.songUrl) {
          setNotice('暂未找到歌曲链接')
          return
        }
        try {
          await navigator.clipboard.writeText([label, playback.songUrl].join('\n'))
          setNotice('已复制歌曲信息')
        } catch {
          setNotice('未能复制歌曲信息')
        }
      }

      if (!target || !line) return null
      const label = [track.title, track.artist].filter(Boolean).join(' · ')
      const can = capability => !busy && track.itemId && track.commands?.includes(capability)
      const playing = track.rate > 0
      const heart = playback.heart
      const liked = heart === 'liked'
      const heartLabel = {
        liked: '取消红心',
        unliked: '添加红心',
        'permission-required': '红心需要辅助功能权限',
        checking: '正在读取红心状态',
      }[heart] ?? '当前歌曲的红心不可用'
      const controls = h('div', { className: 'dsh-netease-controls', role: 'group', 'aria-label': '网易云播放控制' },
        controlButton('previous', '上一首', () => command('previous'), !can('PreviousTrack')),
        controlButton(playing ? 'pause' : 'play', playing ? '暂停' : '播放',
          () => command(playing ? 'pause' : 'play'), !can(playing ? 'Pause' : 'Play')),
        controlButton('next', '下一首', () => command('next'), !can('NextTrack')),
        controlButton('heart', heartLabel, () => command(liked ? 'unlike' : 'like'),
          busy || !track.itemId || (heart !== 'liked' && heart !== 'unliked'), liked),
      )
      const coverImage = cover?.itemId === itemId ? cover?.image : null
      const trackInfo = h('div', { className: 'dsh-netease-track', title: label },
        h('div', { className: 'dsh-netease-artwork', 'aria-hidden': true },
          coverImage ? h('img', { src: coverImage, alt: '', onError: () => {
            setCover(current => current?.itemId === itemId ? null : current)
          } }) : '♪',
        ),
        h('div', { className: 'dsh-netease-track-text' },
          h('div', { className: 'dsh-netease-title' }, track.title),
          track.artist && h('div', { className: 'dsh-netease-artist' }, track.artist),
        ),
      )
      const lyric = h('div', {
        className: 'dsh-netease-lyrics',
        'aria-label': '网易云音乐歌词',
        title: line.text,
      }, notice
        ? h('div', { role: 'status', className: 'dsh-netease-lyric-status' }, notice)
        : h('div', {
            key: line.key,
            className: line.hasActive ? 'dsh-netease-line dsh-netease-line-current' : 'dsh-netease-line',
          }, line.text))
      const lyricGroup = h('div', { className: 'dsh-netease-lyric-group' },
        lyric, controlButton('share', '复制歌曲信息', shareSong),
      )
      return createPortal(h(Player, { target, playing }, trackInfo, controls, lyricGroup), target)
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const style = document.createElement('style')
        style.textContent = [
          '@keyframes dsh-netease-ruler-wave {',
          '  0%, 100% { scale: 0.70 1; }',
          '  36% { scale: 1.80 1; }',
          '  68% { scale: 1.08 1; }',
          '}',
          '@media (prefers-reduced-motion: no-preference) {',
          `  body:has(.dsh-netease-player[data-playing="true"]) ${turnMarks}:not([aria-current="true"], [aria-busy="true"], [aria-describedby], :focus-visible)::before {`,
          '    animation: dsh-netease-ruler-wave 1.28s ease-in-out infinite;',
          '    animation-delay: var(--dsh-netease-ruler-delay, 0s);',
          '  }',
          `  ${turnMarks}:nth-child(4n+2) { --dsh-netease-ruler-delay: -0.27s; }`,
          `  ${turnMarks}:nth-child(4n+3) { --dsh-netease-ruler-delay: -0.58s; }`,
          `  ${turnMarks}:nth-child(4n+4) { --dsh-netease-ruler-delay: -0.89s; }`,
          '}',
          '[data-shell-bottom]:has(> .dsh-netease-player) {',
          '  display: grid; align-items: center;',
          '  grid-template-columns: minmax(0, 1fr) minmax(0, min(68%, 640px)) minmax(0, 1fr);',
          '  border-top: 1px solid var(--dsw-alias-border-l2);',
          '}',
          "[data-shell-bottom]:has(> .dsh-netease-player) > :has(.dsh-btb-bar),",
          "[data-shell-bottom]:has(> .dsh-netease-player) .dsh-btb-bar {",
          '  grid-area: 1 / 3; min-width: 0; border-top: 0; background: transparent;',
          '}',
          '.dsh-netease-player {',
          '  grid-area: 1 / 2; justify-self: center; display: flex; align-items: center;',
          '  width: fit-content; max-width: 100%; box-sizing: border-box; margin-block: 3px;',
          '  gap: 12px; padding: 3px 9px; border-radius: 7px;',
          '  background: var(--dsw-alias-fill-l1);',
          '}',
          '.dsh-netease-drag {',
          '  flex: 0 0 20px; margin-inline-end: -12px; align-self: stretch; display: grid; place-items: center;',
          '  border: 0; border-radius: 4px; padding: 0; padding-inline-end: 4px; background: transparent;',
          '  color: var(--dsw-alias-label-secondary); cursor: grab; touch-action: none; user-select: none;',
          '  opacity: 0;',
          '}',
          '.dsh-netease-player:has(> .dsh-netease-track:hover) > .dsh-netease-drag,',
          '.dsh-netease-drag:hover,',
          '.dsh-netease-drag:focus-visible, .dsh-netease-drag[data-dragging="true"] { opacity: 1; }',
          '.dsh-netease-drag:hover, .dsh-netease-drag[data-dragging="true"] {',
          '  background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary);',
          '}',
          '.dsh-netease-drag[data-dragging="true"] { cursor: grabbing; }',
          '.dsh-netease-drag:focus-visible { outline: 1px solid var(--dsw-focus-ring-color); }',
          '.dsh-netease-track {',
          '  display: flex; align-items: center; gap: 8px; max-width: 10rem; min-width: 0;',
          '}',
          '.dsh-netease-artwork {',
          '  flex: 0 0 32px; height: 32px; border-radius: 5px; overflow: hidden;',
          '  display: grid; place-items: center;',
          '  background: var(--dsw-alias-fill-l2); color: var(--dsw-alias-label-secondary);',
          '}',
          '.dsh-netease-artwork img { display: block; width: 100%; height: 100%; object-fit: cover; }',
          '.dsh-netease-track-text { min-width: 0; }',
          '.dsh-netease-title, .dsh-netease-artist, .dsh-netease-line, .dsh-netease-lyric-status {',
          '  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;',
          '}',
          '.dsh-netease-title { font-size: 14px; line-height: 19px; font-weight: 600; color: var(--dsw-alias-label-primary); }',
          '.dsh-netease-artist { font-size: 13px; line-height: 17px; color: var(--dsw-alias-label-secondary); }',
          '.dsh-netease-controls {',
          '  display: flex; flex: 0 0 auto; align-items: center; gap: 2px;',
          '}',
          '.dsh-netease-control {',
          '  display: grid; place-items: center; width: 27px; height: 27px; padding: 0;',
          '  border: 0; border-radius: 4px; background: transparent;',
          '  color: var(--dsw-alias-label-secondary); cursor: pointer;',
          '}',
          '.dsh-netease-control:hover:enabled { background: var(--dsw-alias-interactive-bg-hover); }',
          '.dsh-netease-control:focus-visible { outline: 1px solid var(--dsw-focus-ring-color); }',
          '.dsh-netease-control[aria-pressed="true"] { color: var(--dsw-alias-state-error-primary); }',
          '.dsh-netease-control:disabled { opacity: 0.45; cursor: default; }',
          '.dsh-netease-lyric-group { display: flex; align-items: center; gap: 6px; min-width: 0; }',
          '.dsh-netease-lyric-group > .dsh-netease-control {',
          '  flex: 0 0 24px; width: 24px; height: 24px; border-radius: 6px;',
          '  opacity: 0; transition: opacity 140ms ease;',
          '}',
          '.dsh-netease-lyric-group > .dsh-netease-control svg { width: 15px; height: 15px; }',
          '.dsh-netease-player:hover .dsh-netease-lyric-group > .dsh-netease-control,',
          '.dsh-netease-lyric-group > .dsh-netease-control:focus-visible { opacity: 1; }',
          '.dsh-netease-lyric-group > .dsh-netease-control:hover { color: var(--dsw-alias-label-primary); }',
          '.dsh-netease-lyrics {',
          '  width: 21rem; min-width: 0; overflow: hidden;',
          '  color: var(--dsw-alias-label-secondary); font-size: 16px; line-height: 24px;',
          '}',
          '.dsh-netease-line-current {',
          '  color: var(--dsw-alias-label-primary); font-weight: 600;',
          '  animation: dsh-netease-lyrics-slide 180ms ease-out both;',
          '}',
          '@keyframes dsh-netease-lyrics-slide { from { transform: translateY(4px); opacity: 0; } }',
          '@media (prefers-reduced-motion: reduce) {',
          '  .dsh-netease-line-current { animation: none; }',
          '  .dsh-netease-lyric-group > .dsh-netease-control { transition: none; }',
          '}',
          '@media (max-width: 720px) {',
          '  .dsh-netease-player { gap: 6px; padding-inline: 5px; }',
          '  .dsh-netease-drag { flex-basis: 18px; margin-inline-end: -6px; padding-inline-end: 2px; }',
          '  .dsh-netease-track { gap: 4px; }',
          '  .dsh-netease-artwork { flex-basis: 24px; height: 24px; }',
          '  .dsh-netease-control { width: 24px; }',
          '  .dsh-netease-lyric-group { gap: 4px; }',
          '}',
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
