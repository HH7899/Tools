// 云函数：ocr —— 图片转文字
// 通道一：微信云调用 ocr.printedText（认证小程序可用，无需 key、无域名白名单）
// 通道二：OCR.Space（内置 key，或用用户自备 key）
// 入参：{ imgUrl?: '云存储临时链接', img?: 'base64', key?: '自备 ocr.space key' }
// 返回：{ ok, text, lines, via } 或 { ok:false, error, needKey }
const https = require('https')
const querystring = require('querystring')

const DEF_KEY = 'helloworld'

let cloud = null
let cloudErr = ''
try {
  cloud = require('wx-server-sdk')
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
} catch (e) {
  cloudErr = (e && e.message) || 'wx-server-sdk 不可用'
}

function post(host, path, body) {
  return new Promise(function (resolve) {
    const req = https.request({
      hostname: host,
      path: path,
      method: 'POST',
      timeout: 25000,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body)
      }
    }, function (res) {
      let data = ''
      res.setEncoding('utf8')
      res.on('data', function (c) { data += c })
      res.on('end', function () { resolve({ status: res.statusCode, body: data }) })
    })
    req.on('timeout', function () {
      req.destroy()
      resolve({ status: 0, body: '' })
    })
    req.on('error', function () { resolve({ status: 0, body: '' }) })
    req.end(body)
  })
}

function splitLines(text) {
  return String(text || '')
    .split('\n')
    .map(function (s) { return s.replace(/\s+$/, '') })
    .filter(function (s) { return s.trim() })
}

async function viaWxOpenApi(imgUrl) {
  if (!imgUrl) return { ok: false, error: '没有图片地址' }
  if (!cloud) return { ok: false, error: '云环境未就绪：' + cloudErr }
  try {
    const res = await cloud.openapi.ocr.printedText({ type: 'photo', imgUrl: imgUrl })
    const items = (res && res.items) || []
    const text = items.map(function (x) { return x.text || '' }).join('\n').trim()
    if (!text) return { ok: false, error: '这张图里没读出字' }
    return { ok: true, text: text, lines: splitLines(text), via: '微信识别' }
  } catch (e) {
    const msg = (e && (e.errMsg || e.message)) || '微信识别通道不可用'
    return { ok: false, error: msg, via: '微信识别' }
  }
}

async function viaOcrSpace(img, key) {
  const b64 = String(img || '').replace(/^data:[^,]+,/, '')
  if (!b64) return { ok: false, error: '没有图片数据' }
  const body = querystring.stringify({
    apikey: key,
    language: 'chs',
    isOverlayRequired: 'false',
    OCREngine: '2',
    scale: 'true',
    base64Image: 'data:image/png;base64,' + b64
  })
  const r = await post('api.ocr.space', '/parse/image', body)
  if (!r.body) return { ok: false, error: '备用识别连不上' }
  let j
  try { j = JSON.parse(r.body) } catch (e) { return { ok: false, error: '识别服务返回异常' } }
  if (j.error) {
    const msg = String(j.error || '')
    const rate = /E58\d/i.test(msg)
    return {
      ok: false,
      error: rate ? '备用通道排队已满' : msg.slice(0, 80),
      needKey: rate
    }
  }
  if (j.IsErroredOnProcessing) {
    const msg = Array.isArray(j.ErrorMessage) ? j.ErrorMessage.join(' ') : String(j.ErrorMessage || '')
    const rate = /rate limit|E58\d/i.test(msg)
    return { ok: false, error: rate ? '备用通道排队已满' : (msg || '识别失败'), needKey: rate }
  }
  const text = (j.ParsedResults || []).map(function (x) { return x.ParsedText || '' }).join('\n').trim()
  if (!text) return { ok: false, error: '这张图里没读出字' }
  return { ok: true, text: text, lines: splitLines(text), via: '备用识别' }
}

exports.main = async function (event) {
  const p = event || {}
  const errs = []
  try {
    const a = await viaWxOpenApi(p.imgUrl)
    if (a.ok) return a
    errs.push('微信识别：' + a.error)

    const b = await viaOcrSpace(p.img, String(p.key || process.env.OCR_KEY || DEF_KEY).trim())
    if (b.ok) return b
    errs.push('备用识别：' + b.error)

    return { ok: false, error: errs.join('；'), needKey: !!b.needKey }
  } catch (e) {
    return { ok: false, error: '识别异常：' + ((e && e.message) || '未知错误') }
  }
}
