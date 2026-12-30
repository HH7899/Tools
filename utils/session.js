/**
 * 会话启动：静默拿 OPENID，供抽屉里的账号卡显示状态。
 * 全局只跑一次，失败可重试。
 */
const account = require('./account.js')

let task = null

function ensure() {
  if (task) return task
  task = account
    .login()
    .catch(function (err) {
      task = null
      throw err
    })
  return task
}

function reset() {
  task = null
  return ensure()
}

module.exports = { ensure: ensure, reset: reset }
