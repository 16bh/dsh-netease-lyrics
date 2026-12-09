// Executed by macOS osascript (JavaScript for Automation).
ObjC.import('AppKit')
ObjC.import('ApplicationServices')
ObjC.bindFunction('AXUIElementCopyAttributeValue', ['int', ['id', 'id', 'id *']])
ObjC.bindFunction('AXUIElementPerformAction', ['int', ['id', 'id']])

const menuStates = {
  '喜欢歌曲': 'unliked',
  '取消喜欢': 'liked',
  Like: 'unliked',
  Dislike: 'liked',
}

function attribute(element, key) {
  const result = Ref()
  return $.AXUIElementCopyAttributeValue(element, $(key), result) === 0 ? result[0] : null
}

function children(element) {
  if (!element) return []
  const items = attribute(element, 'AXChildren')
  return items ? Array.from({ length: Number(items.count) }, (_, index) => items.objectAtIndex(index)) : []
}

function title(element) {
  return ObjC.unwrap(attribute(element, 'AXTitle'))
}

function run([desired]) {
  if (!$.AXIsProcessTrusted()) return 'permission-required'
  const apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier('com.netease.163music')
  if (Number(apps.count) !== 1) return 'unavailable'

  const app = ObjC.castRefToObject($.AXUIElementCreateApplication(apps.firstObject.processIdentifier))
  const menuBar = attribute(app, 'AXMenuBar')
  const controls = children(menuBar).find(item => /^(控制|Controls?)$/.test(title(item)))
  const heart = children(controls).flatMap(children).find(item => Object.hasOwn(menuStates, title(item)))
  if (!heart || !ObjC.unwrap(attribute(heart, 'AXEnabled'))) return 'unavailable'

  const state = menuStates[title(heart)]
  if (!desired || desired === state) return state
  if (desired !== 'liked' && desired !== 'unliked') return 'unavailable'
  return $.AXUIElementPerformAction(heart, $('AXPress')) === 0 ? 'pending' : 'unavailable'
}
