/**
 * 首页工具架
 * --------------------------------------------------------
 * 首页平铺，按模块中文名拼音字典序排序（list/search 统一按 py 字段排序）。
 * 新增工具时：在条目里填好 py（中文名全拼、纯小写、无空格），即会自动归位，
 * 无需手工调整数组顺序。短视频（videoFeed）不在首页出现：
 * 视频去水印页双击「待识别」进入。
 */
const SHELF = [
  {
    id: 'baimiao',
    name: '白描取字',
    char: '描',
    py: 'baimiaoquzi',
    color: '#2563EB',
    color2: '#60A5FA',
    desc: '图片转文字 · 拍照选图直接在站内取字',
    keys: '白描 ocr 文字识别 图片取字 扫描 baimiao',
    route: '/pages/tools/ocr/ocr'
  },
  {
    id: 'wallpaper',
    name: '壁纸',
    char: '纸',
    py: 'bizhi',
    color: '#0EA5A4',
    color2: '#5EEAD4',
    desc: '分类精选 · 全屏预览 · 收藏保存',
    keys: '壁纸 墙纸 高清 风景 二次元 收藏 wallpaper',
    route: '/pages/tools/wallpaper/wallpaper'
  },
  {
    id: 'qrcode',
    name: '二维码',
    char: '码',
    py: 'erweima',
    color: '#16A34A',
    color2: '#86EFAC',
    desc: '文字转码 · 扫一扫 / 相册识别二维码',
    keys: '二维码 扫码 识别 生成 解码 相册 扫一扫 qrcode',
    route: '/pages/tools/qrcode/qrcode'
  },
  {
    id: 'mailbox',
    name: '临时邮箱',
    char: '邮',
    py: 'linshiyouxiang',
    color: '#FF7A1A',
    color2: '#FFA45C',
    desc: '24mail / Pro / 云版 · 进入即分配地址 · 验证码直取',
    keys: '邮箱 临时 一次性 收信 验证码 mail 24mail pro 云版 guerrilla',
    route: '/pages/tools/mailbox/mailbox'
  },
  {
    id: 'videoParse',
    name: '视频去水印',
    char: '水',
    py: 'shipinqushuiyin',
    color: '#16A34A',
    color2: '#4ADE80',
    desc: '抖音 · 快手 · 小红书 · B站，粘贴链接拿原片',
    keys: '去水印 无水印 下载 抖音 快手 小红书 b站 视频 parse',
    route: '/pages/tools/videoParse/videoParse'
  },
  {
    id: 'step',
    name: '刷步数',
    char: '步',
    py: 'shuabushu',
    color: '#F59E0B',
    color2: '#FCD34D',
    desc: 'Zepp 账号登录 · 虚拟手环上传 · 同步运动步数',
    keys: '刷步数 步数 运动 微信运动 支付宝运动 zepp 手环 step',
    route: '/pages/tools/step/step'
  },
  {
    id: 'imageEditor',
    name: '图片编辑器',
    char: '图',
    py: 'tupianbianjiqi',
    color: '#8B5CF6',
    color2: '#C4B5FD',
    desc: '换底色 · 裁剪尺寸 · 压缩体积',
    keys: '图片 修图 换底色 证件照 裁剪 尺寸 压缩 体积 image',
    route: '/pages/tools/imageEditor/imageEditor'
  },
  {
    id: 'dbxys',
    name: '影视搜索',
    char: '影',
    py: 'yingshisousuo',
    color: '#F43F5E',
    color2: '#FDA4AF',
    desc: '搜片选剧 · 站内直接播放（片源 DBXYS）',
    keys: 'dbxys 影视 电影 电视剧 动漫 综艺 解析 播放',
    route: '/pages/tools/movie/movie'
  },
  {
    id: 'videoFeed',
    name: '短视频',
    char: '播',
    py: 'duanju',
    color: '#7A5CFF',
    color2: '#A78BFA',
    desc: '自定义接口 · 上下滑切换',
    keys: '视频 短视频 播放 抖音 刷 feed video',
    route: '/pages/tools/videoFeed/videoFeed',
    hidden: true
  }
]

// 按中文名拼音字典序排序（新增功能填好 py 即可自动归位）
function byPy(a, b) {
  return (a.py || a.name).localeCompare(b.py || b.name)
}

function visible() {
  return SHELF.filter(function (t) { return !t.hidden })
}

function list() {
  return visible().slice().sort(byPy)
}

function search(kw) {
  const q = String(kw || '').trim().toLowerCase()
  if (!q) return list()
  return list().filter(function (t) {
    const hay = (t.name + ' ' + t.desc + ' ' + t.keys + ' ' + t.id).toLowerCase()
    return hay.indexOf(q) >= 0
  })
}

function byId(id) {
  for (let i = 0; i < SHELF.length; i++) {
    if (SHELF[i].id === id) return SHELF[i]
  }
  return null
}

module.exports = { list: list, search: search, byId: byId, count: visible().length }
