const config = require('./utils/config')
const session = require('./utils/session.js')

App({
  globalData: {
    logo: '/小程序头像.png',
    appName: '工具收集箱',
    cloudReady: false,
    booted: null
  },
  onLaunch() {
    try {
      if (wx.cloud && config.appInfo.cloudEnv) {
        wx.cloud.init({ env: config.appInfo.cloudEnv, traceUser: true })
        this.globalData.cloudReady = true
      }
    } catch (e) {
      console.error('cloud init fail', e)
    }
    // 静默登录：一个微信一个账号，登录后把功能开关从云端拉下来
    if (this.globalData.cloudReady) {
      this.globalData.booted = session.ensure().catch(function () {})
    }
  }
})
