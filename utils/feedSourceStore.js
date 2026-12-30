/**
 * 短视频「播放源」接口列表的存取
 * --------------------------------------------------------
 * 云端（云存储 feedSources/<openid>.txt）存整份，本地只做缓存：
 *  - 进页面 / 打开面板：pull 一次，云端整份拉回本地
 *  - 新建、编辑、删除：先落本地，再把整份推上去备份
 *  - 本地默认没有任何接口，只有内建的「示例片源」
 * 用云存储而不是云数据库：不用建集合、不用装依赖，换手机同一个微信就能恢复。
 */
const cloudStore = require('./cloudStore.js')
const account = require('./account.js')
const session = require('./session.js')

const KEY_SOURCES = 'videoFeedSources'
// 换个 key，老版本存下的「当前接口」不再沿用，默认回到示例片源
const KEY_ACTIVE = 'videoFeedActiveV2'
const DIR = 'feedSources/'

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

/* 拿 openid：本机有就用，没有就走一次静默登录 */
function openid() {
  const acc = account.get()
  if (acc && acc.openid) return Promise.resolve(acc.openid)
  return session.ensure().then(function () {
    const a = account.get()
    return (a && a.openid) || ''
  })
}

function cloudPath(id) {
  return DIR + String(id || '') + '.txt'
}

function pull() {
  return openid().then(function (id) {
    if (!id) return { ok: false, exists: false, sources: [] }
    return cloudStore.readJSON(cloudPath(id)).then(function (data) {
      if (!data || !Array.isArray(data.sources)) {
        return { ok: true, exists: false, sources: [], updatedAt: 0 }
      }
      return {
        ok: true,
        exists: true,
        sources: normalize(data.sources),
        updatedAt: Number(data.updatedAt) || 0
      }
    })
  })
}

function push(sources) {
  return openid().then(function (id) {
    if (!id) throw new Error('还没有登录，先点右上角登录一下')
    const list = normalize(sources)
    return cloudStore
      .writeJSON(cloudPath(id), { sources: list, updatedAt: Date.now() })
      .then(function () {
        return { ok: true, count: list.length }
      })
  })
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
