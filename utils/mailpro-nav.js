/**
 * 复刻版临时邮箱的自定义导航尺寸
 * 原工程靠 app.globalData 存这三个值，并入工具收集箱后统一从这里取。
 */
function metrics() {
  let statusBarHeight = 20
  let navBarHeight = 44
  try {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    statusBarHeight = info.statusBarHeight || 20
  } catch (e) {}
  try {
    const r = wx.getMenuButtonBoundingClientRect()
    if (r && r.height) {
      navBarHeight = (r.top - statusBarHeight) * 2 + r.height
    }
  } catch (e) {}
  if (!navBarHeight || navBarHeight < 32) navBarHeight = 44
  return {
    statusBarHeight: statusBarHeight,
    navBarHeight: navBarHeight,
    headerHeight: statusBarHeight + navBarHeight
  }
}

module.exports = { metrics: metrics }
