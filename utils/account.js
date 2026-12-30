/**
 * 账号（微信登录 + 云端同步）
 * --------------------------------------------------------
 * 一个微信 = 一个账号：云函数 account 只返回 OPENID，认人靠它。
 * 昵称、头像 fileID、「关掉的功能」写进云存储 accounts/<openid>.txt，
 * 换手机用同一个微信登录即可自动恢复；本机同时留一份缓存，断网也能用。
 *
 * 昵称/头像优先级（重写后的硬规则）：
 * 1. 本机改过的（nickSet）永远优先，云端只做备份，不再回灌旧值；
 * 2. 本机没有记录（换设备、重装、清缓存）才用云端的；
 * 3. 云端写入失败打 dirtyNick 标记，下次登录自动补推。
 */
const cloudStore = require('./cloudStore.js')

const KEY = 'account'
const FN = 'account'
const OFF_KEY = 'disabledFeatures'

let loginTask = null

function raw() {
  try {
    return wx.getStorageSync(KEY) || null
  } catch (e) {
    return null
  }
}

/* 本机头像文件可能被系统清掉，失效就退回文字头像 */
function exists(p) {
  if (!p) return false
  const str = String(p)
  try {
    wx.getFileSystemManager().accessSync(str)
    return true
  } catch (e) {
    return str.indexOf('https://') === 0 || str.indexOf('cloud://') === 0
  }
}

function get() {
  const v = raw()
  if (!v || !v.openid) return null
  if ('nickName' in v) v.nickName = clean(v.nickName)
  if (v.avatar && !exists(v.avatar)) {
    v.avatar = ''
    save({ avatar: '' })
  }
  return v
}

function isLogin() {
  return !!get()
}

function save(patch) {
  const p = Object.assign({}, patch || {})
  if ('nickName' in p) p.nickName = clean(p.nickName)
  const next = Object.assign({}, raw() || {}, p, { ts: Date.now() })
  try {
    wx.setStorageSync(KEY, next)
  } catch (e) {}
  return next
}

function logout() {
  wx.removeStorageSync(KEY)
}

/* 昵称清洗：去掉空白和零宽字符，允许留空 */
function clean(name) {
  const raw = String(name == null ? '' : name)
  let v = raw
  try {
    v = raw
      .replace(/[\u115f\u1160\u17b4\u17b5\u2800\u3164\uffa0]/g, '')
      .replace(/\p{Zs}/gu, ' ')
      .replace(/\p{C}/gu, '')
  } catch (e) {
    v = raw.replace(/[\u00a0\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f\u2060-\u206f\u3000\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u2800\u3164\ufeff\uffa0]/g, '')
  }
  return v.replace(/\s+/g, ' ').trim()
}

function displayName(acc) {
  return clean((acc || get() || {}).nickName)
}

function avatarMark(acc) {
  const name = displayName(acc)
  return clean(name).charAt(0) || '我'
}

function mask(openid) {
  const s = String(openid || '')
  if (s.length <= 8) return s
  return s.slice(0, 4) + '****' + s.slice(-4)
}

function offList() {
  try {
    const v = wx.getStorageSync(OFF_KEY)
    return Array.isArray(v) ? v : []
  } catch (e) {
    return []
  }
}

function timeout(promise, ms, msg) {
  return new Promise(function (resolve, reject) {
    let done = false
    const t = setTimeout(function () {
      if (done) return
      done = true
      reject(new Error(msg || '网络超时'))
    }, ms || 12000)
    promise.then(
      function (v) {
        if (done) return
        done = true
        clearTimeout(t)
        resolve(v)
      },
      function (e) {
        if (done) return
        done = true
        clearTimeout(t)
        reject(e)
      }
    )
  })
}

function call(data) {
  return timeout(new Promise(function (resolve, reject) {
    if (!wx.cloud) return reject(new Error('当前微信版本不支持云开发'))
    wx.cloud.callFunction({
      name: FN,
      data: data || {},
      success: function (res) {
        resolve((res && res.result) || {})
      },
      fail: function (err) {
        reject(err)
      }
    })
  }), 12000, '连接云端超时，请检查网络或稍后重试')
}

/* 头像：本机有就用本机的，没有就从云端拉一份临时文件 */
function ensureAvatar(cloud, same, old) {
  const c = cloud || {}
  if (same && old.avatar) return Promise.resolve(old.avatar)
  if (!c.avatarFileID) return Promise.resolve('')
  return cloudStore.download(c.avatarFileID).then(function (p) {
    return p || ''
  })
}

/* 云端整份资料（昵称、头像 fileID、关掉的功能、时间戳） */
function profileData(disabled) {
  const cur = get() || {}
  const now = Date.now()
  return {
    openid: cur.openid,
    nickName: clean(cur.nickName),
    nickSet: !!cur.nickSet,
    nickTs: Number(cur.nickTs || 0),
    avatarFileID: cur.avatarFileID || '',
    disabled: Array.isArray(disabled) ? disabled : offList(),
    createdAt: Number(cur.cloudCreatedAt || 0) || now,
    updatedAt: now
  }
}

/* 静默登录：拿 OPENID，再把云端的账号资料拉下来 */
function login() {
  if (loginTask) return loginTask
  const old = raw() || {}
  loginTask = call({ action: 'login' })
    .then(function (r) {
      loginTask = null
      if (!r || !r.ok || !r.openid) throw new Error((r && r.msg) || '登录失败')
      const openid = r.openid
      const same = old.openid === openid
      return cloudStore.readProfile(openid).then(function (cloud) {
        return ensureAvatar(cloud, same, old).then(function (avatar) {
          const c = cloud || {}
          const cloudNick = clean(c.nickName)
          const localNick = clean(old.nickName)
          /* 本机有记录（哪怕是空昵称）就以本机为准，云端只做备份 */
          const useLocal = same && (!!old.nickSet || localNick !== '' || 'nickName' in old)
          const nickName = useLocal ? localNick : cloudNick
          const needPush = useLocal && (localNick !== cloudNick || !!old.dirtyNick)
          const acc = save({
            openid: openid,
            nickName: nickName,
            nickSet: useLocal,
            nickTs: Number((same && old.nickTs) || c.nickTs || 0) || 0,
            avatarFileID: (same && old.avatar && old.avatarFileID) || c.avatarFileID || '',
            avatar: avatar,
            cloudCreatedAt: Number(c.createdAt || (same ? old.cloudCreatedAt : 0)) || 0,
            loginAt: (same && old.loginAt) || Date.now()
          })
          if (needPush) pushProfile()
          return {
            account: acc,
            cloud: {
              openid: openid,
              nickName: cloudNick,
              avatarFileID: c.avatarFileID || '',
              disabled: Array.isArray(c.disabled) ? c.disabled : [],
              createdAt: Number(c.createdAt || 0),
              updatedAt: Number(c.updatedAt || 0)
            },
            created: !cloud
          }
        })
      })
    })
    .catch(function (err) {
      loginTask = null
      throw err
    })
  return loginTask
}

/* 昵称 / 头像改动：先写本机，再推云端；失败留 dirtyNick 下次补推 */
function pushProfile() {
  const acc = get()
  if (!acc || !acc.openid) return Promise.resolve({ ok: false, msg: '未登录' })
  const openid = acc.openid
  const data = profileData()
  return cloudStore.writeProfile(openid, data).then(function () {
    save({ cloudCreatedAt: data.createdAt, syncedAt: data.updatedAt, dirtyNick: false })
    return { ok: true }
  }).catch(function (e) {
    save({ dirtyNick: true })
    return { ok: false, msg: String((e && (e.errMsg || e.message)) || e) }
  })
}

/* 保存昵称：本机立即生效（决定界面显示什么），云端只做备份 */
function saveNick(name) {
  const acc = get()
  const nickName = clean(name)
  if (!acc || !acc.openid) return Promise.resolve({ ok: false, msg: '未登录', nickName: nickName })
  save({ nickName: nickName, nickSet: true, nickTs: Date.now(), dirtyNick: true })
  return pushProfile().then(function (r) {
    return { ok: !!(r && r.ok), msg: (r && r.msg) || '', nickName: nickName }
  })
}

/* 功能开关变化：把整份资料（含 disabled）推上去 */
function pushDisabled(list) {
  const acc = get()
  if (!acc || !acc.openid) return Promise.resolve({ ok: false, msg: '未登录' })
  const openid = acc.openid
  const data = profileData(list)
  return cloudStore.writeProfile(openid, data).then(function () {
    save({ cloudCreatedAt: data.createdAt, syncedAt: data.updatedAt, dirtyNick: false })
    return { ok: true }
  }).catch(function (e) {
    return { ok: false, msg: String((e && (e.errMsg || e.message)) || e) }
  })
}

/* 头像临时图落成本地文件，保证没网也能显示 */
function saveLocal(tempFilePath) {
  return new Promise(function (resolve) {
    if (!tempFilePath) return resolve('')
    if (String(tempFilePath).indexOf('wxfile://usr') === 0) return resolve(tempFilePath)
    wx.getFileSystemManager().saveFile({
      tempFilePath: tempFilePath,
      success: function (res) {
        resolve(res.savedFilePath)
      },
      fail: function () {
        resolve(tempFilePath)
      }
    })
  })
}

function removeLocal(path) {
  if (!path) return
  try {
    wx.getFileSystemManager().removeSavedFile({ filePath: path })
  } catch (e) {}
}

function uploadAvatar(tempFilePath, openid) {
  return cloudStore.uploadAvatar(tempFilePath, openid || (get() || {}).openid)
}

module.exports = {
  KEY,
  get,
  isLogin,
  save,
  logout,
  login,
  clean,
  displayName,
  avatarMark,
  mask,
  pushProfile,
  pushDisabled,
  saveNick,
  saveLocal,
  removeLocal,
  uploadAvatar
}
