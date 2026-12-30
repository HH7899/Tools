/**
 * 短视频「播放源」接口列表的存取（纯本机本地存储）
 * --------------------------------------------------------
 *  - 进页面：从本机缓存读内置预设之外的运行态
 *  - 新建、编辑、删除：只落本机，不再上云备份
 *  - 本地默认没有任何接口，只有内建的「示例片源」
 */
const KEY_SOURCES = 'videoFeedSources'
// 换个 key，老版本存下的「当前接口」不再沿用，默认回到示例片源
const KEY_ACTIVE = 'videoFeedActiveV2'

const DEMO_ID = 'demo'
const DEMO = [
  { url: 'https://media.w3.org/2010/05/sintel/trailer.mp4', title: '示例片源 · Sintel 预告', author: '示例', kind: 'video' },
  { url: 'https://media.w3.org/2010/05/bunny/trailer.mp4', title: '示例片源 · Big Buck Bunny', author: '示例', kind: 'video' },
  { url: 'https://media.w3.org/2010/05/video/movie_300.mp4', title: '示例片源 · 300 帧短片', author: '示例', kind: 'video' }
]

function normalize(arr) {
  const out = []
  if (!Array.isArray(arr)) return out
  for (let i = 0; i < arr.length; i++) {
    const it = arr[i]
    if (!it || typeof it !== 'object') continue
    if (it.id === DEMO_ID) continue
    out.push({
      id: String(it.id || 's' + i),
      name: String(it.name || ''),
      url: String(it.url || ''),
      group: String(it.group || it.source || ''),
      source: String(it.source || it.group || ''),
      kind: String(it.kind || 'direct'),
      iconUrl: String(it.iconUrl || ''),
      preset: !!it.preset,
      cloud: it.cloud !== false,
      noPage: !!it.noPage,
      state: it.state === 'ok' || it.state === 'bad' ? it.state : ''
    })
  }
  return out
}

function local() {
  let arr = []
  try {
    arr = wx.getStorageSync(KEY_SOURCES) || []
  } catch (e) {
    arr = []
  }
  return normalize(arr)
}

function saveLocal(arr) {
  const list = normalize(arr)
  try {
    wx.setStorageSync(KEY_SOURCES, list)
  } catch (e) {}
  return list
}

function activeId() {
  let id = ''
  try {
    id = wx.getStorageSync(KEY_ACTIVE) || ''
  } catch (e) {
    id = ''
  }
  return id || DEMO_ID
}

function saveActive(id) {
  try {
    wx.setStorageSync(KEY_ACTIVE, id || DEMO_ID)
  } catch (e) {}
}

/* 纯本机：没有云端可拉，直接返回本机缓存 */
function pull() {
  return Promise.resolve({ ok: true, exists: false, sources: local(), updatedAt: 0 })
}

/* 纯本机：只落本机，不再上云 */
function push(sources) {
  const list = saveLocal(sources)
  return Promise.resolve({ ok: true, count: list.length })
}

module.exports = {
  KEY_SOURCES: KEY_SOURCES,
  KEY_ACTIVE: KEY_ACTIVE,
  DEMO_ID: DEMO_ID,
  DEMO: DEMO,
  normalize: normalize,
  local: local,
  saveLocal: saveLocal,
  activeId: activeId,
  saveActive: saveActive,
  pull: pull,
  sync: pull,
  push: push
}
