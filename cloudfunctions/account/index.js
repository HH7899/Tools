// 账号云函数（零依赖）
// 只做一件事：把微信身份（openid）交给客户端。
// 不用 wx-server-sdk、不连数据库，所以不会再出现依赖/开库导致的启动失败。
// 用户资料（昵称、头像 fileID、关掉的功能）由客户端存到云存储 accounts/<openid>.json，
// 换手机用同一个微信号登录即可自动恢复。
exports.main = async function (event) {
  const info = (event && event.userInfo) || {}
  const openid = String(info.openid || info.openId || '')
  if (!openid) {
    return { ok: false, msg: '没有取到微信身份，请在小程序内调用' }
  }
  return { ok: true, openid: openid, appId: String(info.appId || '') }
}
