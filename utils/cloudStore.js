/**
 * 云存储读写（账号资料落地）
 * --------------------------------------------------------
 * 云函数只负责给 openid；真正要存的东西（昵称、头像 fileID、
 * 关掉的功能）放云存储 accounts/<openid>.txt，一个微信一个文件。
 * 注意：云存储不给 .json 签发下载地址（-403003），所以用 .txt 存 JSON 内容。
 * 云数据库没有集合、云函数没装依赖都不会影响这里。
 */
const ROOT = 'cloud://cloud1-d6g56rp9obd424e51.636c-cloud1-d6g56rp9obd424e51-1538710529/'
const DIR = 'accounts/'

function fileID(path) {
  return ROOT + path
}

function profilePath(openid) {
  return DIR + String(openid || '') + '.txt'
}

function profileFileID(openid) {
  return fileID(profilePath(openid))
}

function readJSON(path) {
  return new Promise(function (resolve) {
    if (!wx.cloud) return resolve(null)
    wx.cloud.downloadFile({
      fileID: fileID(path),
      success: function (res) {
        try {
          const txt = wx.getFileSystemManager().readFileSync(res.tempFilePath, 'utf8')
          resolve(JSON.parse(txt))
        } catch (e) {
          resolve(null)
        }
      },
      fail: function () {
        resolve(null)
      }
    })
  })
}

function writeJSON(path, data) {
  return new Promise(function (resolve, reject) {
    if (!wx.cloud) return reject(new Error('当前微信版本不支持云开发'))
    const tmp = wx.env.USER_DATA_PATH + '/acc-' + Date.now() + '.json'
    try {
      wx.getFileSystemManager().writeFileSync(tmp, JSON.stringify(data || {}), 'utf8')
    } catch (e) {
      return reject(e)
    }
    wx.cloud.uploadFile({
      cloudPath: path,
      filePath: tmp,
      success: function (res) {
        resolve(res.fileID)
      },
      fail: function (err) {
        reject(err)
      }
    })
  })
}

/* 兜底超时：云端不响应时不要让界面一直转 */
function guard(p, ms, onTimeout) {
  return new Promise(function (resolve, reject) {
    let done = false
    const t = setTimeout(function () {
      if (done) return
      done = true
      onTimeout(resolve, reject)
    }, ms)
    p.then(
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

function readProfile(openid) {
  if (!openid) return Promise.resolve(null)
  return guard(readJSON(profilePath(openid)), 12000, function (resolve) {
    resolve(null)
  })
}

function writeProfile(openid, data) {
  if (!openid) return Promise.reject(new Error('没有账号'))
  return guard(writeJSON(profilePath(openid), data), 15000, function (resolve, reject) {
    reject(new Error('云端写入超时'))
  })
}

/* 把云端的头像拉成本地临时文件，换手机也能显示 */
function download(fileID) {
  return new Promise(function (resolve) {
    if (!fileID || !wx.cloud) return resolve('')
    wx.cloud.downloadFile({
      fileID: fileID,
      success: function (res) {
        resolve(res.tempFilePath || '')
      },
      fail: function () {
        resolve('')
      }
    })
  })
}

function uploadAvatar(tempFilePath, openid) {
  return new Promise(function (resolve, reject) {
    if (!tempFilePath) return reject(new Error('没有选择图片'))
    if (!wx.cloud) return reject(new Error('当前微信版本不支持云开发'))
    const m = String(tempFilePath).match(/\.(\w{2,5})(\?|$)/)
    const ext = m ? m[1] : 'jpg'
    const cloudPath = 'avatars/' + (openid || 'u') + '-' + Date.now() + '.' + ext
    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: tempFilePath,
      success: function (res) {
        resolve(res.fileID)
      },
      fail: function (err) {
        reject(err)
      }
    })
  })
}

module.exports = {
  ROOT,
  fileID,
  profilePath,
  profileFileID,
  readJSON,
  writeJSON,
  readProfile,
  writeProfile,
  download,
  uploadAvatar
}
