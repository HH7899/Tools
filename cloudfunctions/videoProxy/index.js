// 本函数只做公网抓取，不需要 wx-server-sdk，避免云端依赖安装失败
const http = require('http')
const https = require('https')
const { URL } = require('url')

function isPrivateHost(host) {
  if (!host) return true
  if (host === 'localhost' || host === '::1') return true
  if (/^127\./.test(host)) return true
  if (/^10\./.test(host)) return true
  if (/^192\.168\./.test(host)) return true
  if (/^169\.254\./.test(host)) return true
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true
  return false
}

function pickArray(raw) {
  if (Array.isArray(raw)) return raw
  if (!raw || typeof raw !== 'object') return []
  const keys = ['data', 'list', 'items', 'result', 'records', 'rows', 'videos']
  for (let i = 0; i < keys.length; i++) {
    if (Array.isArray(raw[keys[i]])) return raw[keys[i]]
  }
  if (raw.data && typeof raw.data === 'object') {
    for (let i = 0; i < keys.length; i++) {
      if (Array.isArray(raw.data[keys[i]])) return raw.data[keys[i]]
    }
  }
  return []
}

function slim(raw) {
  const arr = pickArray(raw)
  const list = []
  for (let i = 0; i < arr.length && list.length < 30; i++) {
    const it = arr[i]
    if (typeof it === 'string') {
      if (/^https?:\/\//i.test(it)) list.push({ url: it })
      continue
    }
    if (!it || typeof it !== 'object') continue
    const url = it.url || it.videoUrl || it.video || it.play || it.src || it.mp4 || it.playUrl ||
      it.video_url || it.video_url || it.mp4_url || it.mp4Url || it.play_url || it.play_url ||
      it.url_video || it.video_link || it.link || it.videoLink || it.playAddr || ''
    if (!/^https?:\/\//i.test(String(url))) continue
    list.push({
      url: url,
      title: String(it.title || it.desc || it.text || it.caption || it.name || '').slice(0, 80),
      author: String(it.author || it.nickname || it.user || it.name || it.uname || '').slice(0, 40),
      cover: it.cover || it.poster || it.coverUrl || it.thumb || it.image || it.pic || it.thumbnail || ''
    })
  }
  if (list.length) return list
  // 兜底：接口只返回单条（如 {data:{link:'...mp4'}}），从整个 JSON 里捞视频直链
  const found = []
  const seen = {}
  ;(function dig(node, depth) {
    if (!node || depth > 6 || found.length >= 10) return
    if (typeof node === 'string') {
      if (/^https?:\/\/[^\s"']+\.(mp4|m3u8|mov|webm|flv)(\?|$)/i.test(node) && !seen[node]) {
        seen[node] = 1
        found.push({ url: node, title: '', author: '', cover: '' })
      }
      return
    }
    if (typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) dig(node[i], depth + 1)
      return
    }
    const keys = Object.keys(node)
    for (let i = 0; i < keys.length; i++) dig(node[keys[i]], depth + 1)
  })(raw, 0)
  return found
}

function getJson(target, redirects) {
  return new Promise(function (resolve) {
    let u
    try {
      u = new URL(target)
    } catch (e) {
      resolve({ error: '地址不合法' })
      return
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      resolve({ error: '只支持 http/https' })
      return
    }
    if (isPrivateHost(u.hostname)) {
      resolve({ error: '不允许请求内网地址' })
      return
    }
    const lib = u.protocol === 'https:' ? https : http
    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port || undefined,
        path: u.pathname + u.search,
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15',
          Accept: 'application/json,text/plain,*/*'
        },
        timeout: 10000
      },
      function (res) {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && (redirects || 0) < 2) {
          res.resume()
          resolve(getJson(res.headers.location, (redirects || 0) + 1))
          return
        }
        const ctype = String(res.headers['content-type'] || '')
        if (/^(video|audio)\//i.test(ctype) || /\.(mp4|m3u8|mov|webm|flv)(\?|$)/i.test(target)) {
          res.resume()
          resolve({ statusCode: 200, data: { list: [{ url: target, title: '自定义视频', author: '视频直链', kind: 'video' }], total: 1 } })
          return
        }
        let body = ''
        let over = false
        res.setEncoding('utf8')
        res.on('data', function (chunk) {
          if (over) return
          body += chunk
          if (body.length > 8 * 1024 * 1024) {
            over = true
            req.destroy()
          }
        })
        res.on('end', function () {
          if (over) {
            resolve({ error: '接口返回内容超过 8MB，请更换更精简的接口' })
            return
          }
          let parsed = null
          const text = body.trim()
          try {
            parsed = JSON.parse(text)
          } catch (e) {
            const m = text.match(/^[\w$.]+\((.*)\)\s*;?$/s)
            if (m) {
              try {
                parsed = JSON.parse(m[1])
              } catch (e2) { }
            }
            if (parsed === null) {
              const found = []
              const hit = {}
              const re = /https?:\/\/[^\s"'<>]+\.(mp4|m3u8|mov|webm|flv)(\?[^\s"'<>]*)?/gi
              let m
              while ((m = re.exec(text)) && found.length < 10) {
                if (!hit[m[0]]) { hit[m[0]] = 1; found.push({ url: m[0], title: '', author: '', cover: '' }) }
              }
              if (found.length) {
                resolve({ statusCode: res.statusCode, data: { list: found, total: found.length } })
                return
              }
              const head = text.slice(0, 80).replace(/\s+/g, ' ')
              resolve({
                error: /^</.test(text)
                  ? '接口返回的是网页（HTML），请填写返回 JSON 的 API 地址，而不是视频网页链接'
                  : '接口返回的不是 JSON，开头内容：' + head
              })
              return
            }
          }
          resolve({
            statusCode: res.statusCode,
            data: { list: slim(parsed), total: pickArray(parsed).length }
          })
        })
      }
    )
    req.on('timeout', function () {
      req.destroy()
      resolve({ error: '请求超时' })
    })
    req.on('error', function (e) {
      resolve({ error: (e && e.message) || '请求失败' })
    })
    req.end()
  })
}


exports.main = async function (event) {
  const url = String((event && event.url) || '').trim()
  if (!/^https?:\/\//i.test(url)) {
    return { error: '请传入 http(s):// 开头的地址' }
  }
  return await getJson(url, 0)
}
