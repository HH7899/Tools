const config = require('./utils/config')

App({
  globalData: {
    logo: '/icon.png',
    appName: '工具收集箱',
    cloudReady: false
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
  }
})
