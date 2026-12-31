// 云函数：stepProxy —— Zepp（小米运动健康 / 华米）虚拟手环刷步数中转
// 链路：登录拿 access_token → 换 app_token → 查设备（无则绑虚拟手环）→ 上传伪造步数
// 入参 event: { action:'run', account, password, steps, type:'phone'|'email' }
// 返回 { ok:true, ... } 或 { ok:false, error }
const https = require('https')
const http = require('http')
const crypto = require('crypto')
const { URL } = require('url')
const wave = require('./wave.json')

// ---------------- 固定常量（复刻自原 App） ----------------
const AES_KEY = 'xeNtBVqzDc6tuNTh'
const AES_IV = 'MAAAYAAAAAAAAABg'
const REDIRECT_URI = 'https://s3-us-west-2.amazonaws.com/hm-registration/successsignin.html'

const UA_LIST = [
  'Mozilla/5.0 (Linux; Android 14; 23116PN5BC Build/UKQ1.230804.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/128.0.6613.58 Mobile Safari/537.36 XiaoMi/MiuiBrowser/21.11.20-go',
  'Mozilla/5.0 (Linux; Android 13; 2201123C Build/TKQ1.221114.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/115.0.5790.166 Mobile Safari/537.36 XiaoMi/MiuiBrowser/20.7.22-go',
  'Mozilla/5.0 (Linux; Android 14; 2312DRA50C Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.122 Mobile Safari/537.36 XiaoMi/MiuiBrowser/21.11.14-go'
]

const DEVICE_ID_POOL = [
  'a1b2c3d4-5e6f-4789-9a0b-c1d2e3f40506',
  'f7e8d9c0-1b2a-3c4d-5e6f-7a8b9c0d1e2f',
  'c4d5e6f7-8a9b-0c1d-2e3f-4a5b6c7d8e9f',
  '9a8b7c6d-5e4f-4321-8f0a-b9c8d7e6f504',
  'efd38eeb-160d-44e4-9317-6df2145bcb0a',
  'efd38eeb-160d-44e4-9317-6df2145bcb0a'
]

const DID = 'DA932FFFFE8816E7'
const LAST_DEVICEID = 'C4D2D4FFFE8C5068'

// 手环活动汇总（summary）固定模板
const SLP = {
  st: 1628296479, ed: 1628296479, dp: 0, lt: 0, wk: 0, usrSt: -1440, usrEd: -1440,
  wc: 0, is: 0, lb: 0, to: 0, dt: 0, rhr: 0, ss: 0
}
const STAGE = [
  { start: 327, stop: 341, mode: 1, dis: 481, cal: 13, step: 680 },
  { start: 342, stop: 367, mode: 3, dis: 2295, cal: 95, step: 2874 },
  { start: 368, stop: 377, mode: 4, dis: 1592, cal: 88, step: 1664 },
  { start: 378, stop: 386, mode: 3, dis: 1072, cal: 51, step: 1245 },
  { start: 387, stop: 393, mode: 4, dis: 1036, cal: 57, step: 1124 },
  { start: 394, stop: 398, mode: 3, dis: 488, cal: 19, step: 607 },
  { start: 399, stop: 414, mode: 4, dis: 2220, cal: 120, step: 2371 },
  { start: 415, stop: 427, mode: 3, dis: 1268, cal: 59, step: 1489 },
  { start: 428, stop: 433, mode: 1, dis: 152, cal: 4, step: 238 },
  { start: 434, stop: 444, mode: 3, dis: 2295, cal: 95, step: 2874 },
  { start: 445, stop: 455, mode: 4, dis: 1592, cal: 88, step: 1664 },
  { start: 456, stop: 466, mode: 3, dis: 1072, cal: 51, step: 1245 },
  { start: 467, stop: 477, mode: 4, dis: 1036, cal: 57, step: 1124 },
  { start: 478, stop: 488, mode: 3, dis: 488, cal: 19, step: 607 },
  { start: 489, stop: 499, mode: 4, dis: 2220, cal: 120, step: 2371 },
  { start: 500, stop: 511, mode: 3, dis: 1268, cal: 59, step: 1489 },
  { start: 512, stop: 522, mode: 1, dis: 152, cal: 4, step: 238 }
]

// ---------------- 工具 ----------------
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)] }

function enc(s) { return encodeURIComponent(String(s == null ? '' : s)) }

function nowSec() { return Math.floor(Date.now() / 1000) }

function cnDate() {
  const d = new Date(Date.now() + 8 * 3600 * 1000)
  const p = function (n) { return n < 10 ? '0' + n : '' + n }
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate())
}

function aesEncrypt(plain) {
  const c = crypto.createCipheriv('aes-128-cbc', Buffer.from(AES_KEY, 'utf8'), Buffer.from(AES_IV, 'utf8'))
  return Buffer.concat([c.update(plain, 'utf8'), c.final()])
}

function randHex16() {
  const hex = '0123456789ABCDEF'
  let s = ''
  for (let i = 0; i < 16; i++) s += hex[Math.floor(Math.random() * 16)]
  return s
}

function randMac() {
  const hex = '0123456789ABCDEF'
  const seg = function () { return hex[Math.floor(Math.random() * 16)] + hex[Math.floor(Math.random() * 16)] }
  return [seg(), seg(), seg(), seg(), seg(), seg()].join(':')
}

// 不跟随重定向的 HTTP 请求，保留 Location 头
function request(opts) {
  opts = opts || {}
  return new Promise(function (resolve, reject) {
    let u
    try { u = new URL(opts.url) } catch (e) { return reject(new Error('链接格式不对')) }
    const lib = u.protocol === 'http:' ? http : https
    const headers = Object.assign({
      'Accept': 'application/json',
      'Accept-Language': 'zh-CN,zh;q=0.8',
      'Connection': 'keep-alive',
      'app_name': 'com.xiaomi.hm.health',
      'appname': 'com.xiaomi.hm.health',
      'appplatform': 'android_phone',
      'User-Agent': pick(UA_LIST)
    }, opts.headers || {})

    const req = lib.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: opts.method || 'GET',
      timeout: 15000,
      headers: headers
    }, function (res) {
      let data = []
      res.on('data', function (c) { data.push(c) })
      res.on('end', function () {
        const buf = Buffer.concat(data)
        resolve({ status: res.statusCode || 0, headers: res.headers, body: buf.toString('utf8'), buf: buf })
      })
    })
    req.on('timeout', function () { req.destroy(new Error('请求超时')) })
    req.on('error', reject)
    if (opts.body) req.write(opts.body)
    req.end()
  })
}

function parseJson(text) {
  try { return JSON.parse(text) } catch (e) { return null }
}

// ---------------- 链路 ----------------

// 第一步：账号密码登录，拿 access token（302 Location）
async function stepLogin(account, password, thirdName) {
  const plain =
    'emailOrPhone=' + enc(account) +
    '&password=' + enc(password) +
    '&state=REDIRECTION&client_id=HuaMi&country_code=CN&token=access' +
    '&redirect_uri=' + enc(REDIRECT_URI)
  const cipher = aesEncrypt(plain)
  const res = await request({
    method: 'POST',
    url: 'https://api-user.zepp.com/v2/registrations/tokens',
    headers: { 'x-hm-ekv': '1', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: cipher
  })
  if (res.status === 429) {
    throw new Error('请求过于频繁（429），IP 被限流，换网络或等半小时后再试')
  }
  const loc = res.headers.location || ''
  if (!loc) throw new Error('登录失败，账号或密码不正确（状态码 ' + res.status + '）')
  if (loc.indexOf('error=') >= 0) throw new Error('登录失败，账号或密码不正确')
  let m = loc.match(/[?&]access=([^&]+)/)
  if (!m) m = loc.match(/[?&]refresh=([^&]+)/)
  if (!m) throw new Error('登录失败：响应里没有令牌')
  return m[1]
}

// 第二步：access token 换 app_token / user_id
async function stepClientLogin(accessToken, thirdName) {
  const form =
    'app_name=com.xiaomi.hm.health&country_code=CN' +
    '&code=' + enc(accessToken) +
    '&device_id=' + pick(DEVICE_ID_POOL) +
    '&device_model=android_phone&app_version=6.14.0&grant_type=access_token&allow_registration=false' +
    '&dn=account.zepp.com,api-user.zepp.com,api-mifit.zepp.com,api-watch.zepp.com,app-analytics.zepp.com,api-analytics.huami.com,auth.zepp.com' +
    '&third_name=' + thirdName +
    '&source=com.xiaomi.hm.health:6.14.0:50818&lang=zh'
  const res = await request({
    method: 'POST',
    url: 'https://account.zepp.com/v2/client/login',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form
  })
  const j = parseJson(res.body)
  if (j && j.result === 'ok' && j.token_info) {
    return { userId: String(j.token_info.user_id), appToken: String(j.token_info.app_token) }
  }
  const msg = (j && (j.message || j.error)) || ('状态码 ' + res.status)
  throw new Error('换取登录令牌失败：' + msg)
}

// 第三步 a：设备列表
async function stepListDevices(userId, appToken) {
  const res = await request({
    method: 'GET',
    url: 'https://api-mifit-cn3.zepp.com/users/' + userId + '/devices?enableMultiDevice=1&enableMultiDeviceOnMultiType=1',
    headers: { apptoken: appToken, vb: '202509231429' }
  })
  const j = parseJson(res.body)
  const items = (j && j.items) || []
  return Array.isArray(items) ? items : []
}

// 第三步 b：绑定虚拟手环
async function stepBindDevice(userId, appToken) {
  const deviceid = randHex16()
  const mac = randMac()
  const params = {
    deviceid: deviceid,
    userid: userId,
    device_type: '0',
    device_source: '212',
    mac: mac
  }
  let url = 'https://api-mifit-cn3.zepp.com/v1/device/binds.json?deviceid={deviceid}&userid={userid}&device_type={device_type}&device_source={device_source}&mac={mac}'
  Object.keys(params).forEach(function (k) { url = url.replace('{' + k + '}', params[k]) })

  const bodyFields = {
    deviceid: deviceid,
    userid: userId,
    device_type: '0',
    device_source: '212',
    mac: mac,
    brand: 'Xiaomi',
    sys_model: 'Mi 10',
    sys_version: '10',
    soft_version: '9.13.0',
    fw_version: 'V8.8.8.88',
    hardwareVersion: 'V0.18.3.6',
    productVersion: '257',
    productId: '91',
    app_time: String(nowSec()),
    displayName: '虚拟手环-52pojie.cn-wystudio',
    code: '000000',
    sn: '5386779642',
    auth_key: '98F73C5AFCEA109C685490F66B5C4544',
    fw_hr_version: 'V0.18.3.6',
    bind_timezone: '0',
    brandType: '0',
    activeStatus: '0',
    createUserId: '0',
    appid: '428135909242707968',
    channel: 'Normal',
    enableMultiDevice: '1'
  }
  const form = Object.keys(bodyFields).map(function (k) { return enc(k) + '=' + enc(bodyFields[k]) }).join('&')
  const res = await request({
    method: 'POST',
    url: url,
    headers: { apptoken: appToken, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form
  })
  const j = parseJson(res.body)
  const status = j && j.data && j.data.status
  if (status !== 1) {
    const msg = (j && j.message) || ('状态码 ' + res.status)
    throw new Error('绑定虚拟手环失败：' + msg)
  }
}

// 第四步：上传伪造步数
async function stepUpload(appToken, userId, steps) {
  const summary = {
    v: 6,
    slp: SLP,
    stp: {
      ttl: steps,
      dis: 10627, cal: 510, wk: 41, rn: 50, runDist: 7654, runCal: 397,
      stage: STAGE
    },
    goal: 8000,
    tz: '28800'
  }
  const dataJson = [{
    data_hr: wave.dataHr,
    date: cnDate(),
    data: [{ start: 0, stop: 1439, value: wave.value, tz: 32, did: DID, src: 24 }],
    summary: JSON.stringify(summary),
    source: 24,
    type: 0
  }]
  // 原 App：去掉所有空格后整段 URL 编码作为 data_json 值
  const dataJsonStr = JSON.stringify(dataJson).replace(/\s/g, '')
  const stamp = String(nowSec())
  const form =
    'data_json=' + enc(dataJsonStr) +
    '&userid=' + enc(userId) +
    '&device_type=0' +
    '&last_sync_data_time=' + stamp +
    '&last_deviceid=' + LAST_DEVICEID

  const res = await request({
    method: 'POST',
    url: 'https://api-mifit-cn.zepp.com/v1/data/band_data.json?&t=' + stamp,
    headers: { apptoken: appToken, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form
  })
  const j = parseJson(res.body)
  // 原 App：band_data 成功响应 code 为 1（与多数接口的 0 相反），message 为 success
  if (j && (Number(j.code) === 1 || j.message === 'success')) return
  const msg = (j && j.message) || ('状态码 ' + res.status)
  throw new Error('提交步数失败：' + msg)
}

async function run(event) {
  const account = String(event.account || '').trim()
  const password = String(event.password || '')
  let steps = Number(event.steps)
  let type = String(event.type || '')

  if (!account || !password) throw new Error('请填写账号和密码')
  if (!steps || steps <= 0) throw new Error('请填写有效的步数')
  if (steps > 98000) throw new Error('步数不能超过 98000')

  // 类型：未指定时按是否含 @ 自动判定
  if (type !== 'phone' && type !== 'email') {
    type = account.indexOf('@') >= 0 ? 'email' : 'phone'
  }
  const thirdName = type === 'email' ? 'email' : 'huami_phone'
  const zeppAccount = type === 'email' ? account : '+86' + account

  const accessToken = await stepLogin(zeppAccount, password, thirdName)
  const session = await stepClientLogin(accessToken, thirdName)
  const devices = await stepListDevices(session.userId, session.appToken)
  if (devices.length === 0) {
    await stepBindDevice(session.userId, session.appToken)
  }
  await stepUpload(session.appToken, session.userId, steps)
  return { ok: true, steps: steps, date: cnDate() }
}

exports.main = async function (event) {
  try {
    return await run(event || {})
  } catch (e) {
    return { ok: false, error: (e && e.message) || '网络异常' }
  }
}
