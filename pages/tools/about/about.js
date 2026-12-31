const appInfo = require('../../../utils/config').appInfo

Page({
  data: {
    name: appInfo.name,
    version: appInfo.version,
    slogan: appInfo.slogan,
    logo: appInfo.logo,
    features: [
      { name: '白描取字', desc: '图片转文字，拍照或选图直接站内取字' },
      { name: '壁纸', desc: '分类精选，全屏预览与收藏保存' },
      { name: '二维码', desc: '文字转码，扫一扫 / 相册识别二维码' },
      { name: '临时邮箱', desc: '24mail / Pro / 云版，进入即分配、直取验证码' },
      { name: '视频去水印', desc: '抖音、快手、小红书、B站链接解析取原片' },
      { name: '刷步数', desc: 'Zepp 账号登录，虚拟手环上传步数并同步运动平台' },
      { name: '图片编辑器', desc: '换底色、裁剪尺寸、压缩体积' },
      { name: '影视搜索', desc: '站内搜片选剧，直接播放' },
      { name: '短视频', desc: '在视频去水印页双击「待识别」进入' }
    ]
  }
})
