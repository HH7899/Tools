/**
 * OI1 分类与固化片单映射
 * --------------------------------------------------------
 * 对齐原 App（com.calculator.app）CategoryDefaultsKt 内置分类：
 *  推荐(999) + 严选/颜值/cos/少萝/爱看/樱花妹/泡菜妹/东南亚/狱卒(1..9)。
 * 在线接口被 RSA-OAEP/AES-GCM + WAF 滑块保护，离线不复刻加解密；
 * 片单由真机实测后端 v2/api/url 明文逐个分类抓包固化在 utils/oiFeedData.js，
 * 按序分页播放，不再挂旧本地素材或公开源兜底。
 */
const feedData = require('./oiFeedData.js')

// 与原 App CategoryDefaultsKt 一一对应（imageUrl 为原分类图标地址）
const CATEGORIES = [
  { id: 999, name: '推荐', imageUrl: '', needUnlock: 0 },
  { id: 1, name: '严选', imageUrl: 'https://pub.ddimg.mobi/solar-mform-service/yx_08df75696fd24406992c5b340bf1989d.png', needUnlock: 0 },
  { id: 2, name: '颜值', imageUrl: 'https://pub.ddimg.mobi/solar-mform-service/yzz_b70901926f8f4b8caa9ca69c96aed942.png', needUnlock: 0 },
  { id: 3, name: 'cos', imageUrl: 'https://pub.ddimg.mobi/solar-mform-service/cos_5fa494b1250e4d02b70de9544eaf68b2.png', needUnlock: 0 },
  { id: 4, name: '少萝', imageUrl: 'https://pub.ddimg.mobi/solar-mform-service/sl_4259072ec21b4b2aac16b15192cb32f6.png', needUnlock: 0 },
  { id: 5, name: '爱看', imageUrl: 'https://pub.ddimg.mobi/solar-mform-service/ak_8b938eff44564fa88a7461886916b1c5.png', needUnlock: 0 },
  { id: 6, name: '樱花妹', imageUrl: 'https://pub.ddimg.mobi/solar-mform-service/yhm_34c6f79dfdba42f6b0acf577fcbc51bf.png', needUnlock: 1 },
  { id: 7, name: '泡菜妹', imageUrl: 'https://pub.ddimg.mobi/solar-mform-service/pc_642098cb85624b9f878f6de50dea773a.png', needUnlock: 0 },
  { id: 8, name: '东南亚', imageUrl: 'https://pub.ddimg.mobi/solar-mform-service/dny_c34f676eabfe4ceca0753b0688a3b336.png', needUnlock: 0 },
  { id: 9, name: '狱卒', imageUrl: 'https://pub.ddimg.mobi/solar-mform-service/yz_71a8b10f865c4626a8c5902e1a5dc64c.png', needUnlock: 1 }
]

function byId(id) {
  for (let i = 0; i < CATEGORIES.length; i++) {
    if (CATEGORIES[i].id === Number(id)) return CATEGORIES[i]
  }
  return CATEGORIES[0]
}

// 取分类固化片单（保序，数组元素 { url, videoId, width, height }）
function feedPool(cat) {
  if (!cat) return []
  const f = feedData.FEED[cat.id] || feedData.FEED[String(cat.id)]
  return (f && f.items) || []
}

module.exports = { CATEGORIES: CATEGORIES, byId: byId, feedPool: feedPool }
