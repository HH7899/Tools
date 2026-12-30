/**
 * 内置分组与接口预设（原样对齐 com.calculator.app BuiltInApiDefaults）
 * --------------------------------------------------------
 * 分组顺序与名称、接口 id/名称/地址/类型/分组均以原 App 实测反编译为准：
 *   GROUPS: all 全部 / oi1 OI1 / oi2 OI2 / sy 赏颜悦色 / loc 小姐姐 / kkx 看看侠 / custom 自定义
 * 在线接口 kind=direct；loc 本地快照 kind=local，由 localVideos 键生成。
 * 注意：oi1 分组对应的是加密分类（推荐 999 + 1..9），见 utils/oiCategories.js。
 */
const localVideos = require('./localVideos.js')
const LOCAL_NAMES = localVideos.NAMES || {}

const GROUPS = [
  { key: 'all', name: '全部' },
  { key: 'oi1', name: 'OI1' },
  { key: 'oi2', name: 'OI2' },
  { key: 'kkx', name: '看看侠' },
  { key: 'sy', name: '赏颜悦色' },
  { key: 'loc', name: '小姐姐' },
  { key: 'custom', name: '自定义' }
]

const PRESETS = [
  { id: "jk1", name: "JK1", url: "https://api.suyanw.cn/api/jksp.php", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "jk2", name: "JK2", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=jk", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "gzl", name: "高质量", url: "https://api.yujn.cn/api/zzxjj.php?type=video", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "xgg", name: "帅哥", url: "http://api.yujn.cn/api/xgg.php?type=video", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rewu1", name: "热舞1", url: "http://api.yujn.cn/api/rewu.php?type=video", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_NvDa", name: "女大", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=NvDa", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_NvGao", name: "女高", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=NvGao", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_ReWu", name: "热舞", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=ReWu", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_QingCun", name: "清纯", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=QingCun", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_YuZu", name: "玉足", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=YuZu", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_SheJie", name: "师姐", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=SheJie", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_BaiSi", name: "白丝", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=BaiSi", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_ChuanDa", name: "穿搭", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=ChuanDa", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_GZLXJJ", name: "高质量小姐姐", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=GaoZhiLiangXiaoJieJie", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_HanFu", name: "汉服", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=HanFu", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_HeiSi", name: "黑丝", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=HeiSi", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_BianZhuang", name: "变装", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=BianZhuang", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_LuoLi", name: "萝莉", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=LuoLi", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_TianMei", name: "甜美", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=TianMei", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "rc_YuMeng", name: "郁梦", url: "https://api.qzqi.com/api/v1/Randclip?type=mp4&id=YuMeng", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "y_baisis", name: "白丝", url: "http://api.yujn.cn/api/baisis.php?type=video", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "y_ksxjjsp", name: "快手小姐姐", url: "http://api.yujn.cn/api/ksxjjsp.php", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "y_luoli", name: "萝莉", url: "http://api.yujn.cn/api/luoli.php?type=video", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "y_tianmei", name: "甜美", url: "http://api.yujn.cn/api/tianmei.php?type=video", iconUrl: "", kind: "direct", source: "oi2", mode: "source" },
  { id: "y_bianzhuang", name: "变装", url: "http://api.yujn.cn/api/bianzhuang.php?type=video", iconUrl: "", kind: "direct", source: "kkx", mode: "source" },
  { id: "y_xjj", name: "小姐姐", url: "http://api.yujn.cn/api/xjj.php?type=video", iconUrl: "", kind: "direct", source: "kkx", mode: "source" },
  { id: "rc_dy", name: "抖音随机", url: "https://api.qzqi.com/api/v1/DyRandomVideo?type=mp4", iconUrl: "", kind: "direct", source: "kkx", mode: "source" },
  { id: "sy_xjj", name: "小姐姐", url: "http://www.yujn.cn/api/zzxjj.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_yuzu", name: "钰足", url: "http://www.yujn.cn/api/yuzu.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_tianmei", name: "甜妹", url: "http://www.yujn.cn/api/tianmei.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_jk", name: "JK", url: "http://www.yujn.cn/api/jksp.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_ndym", name: "欲梦", url: "http://www.yujn.cn/api/ndym.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_sbkl", name: "双倍", url: "http://www.yujn.cn/api/sbkl.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_rewu", name: "热舞", url: "http://www.yujn.cn/api/rewu.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_luoli", name: "萝莉", url: "http://www.yujn.cn/api/luoli.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_hanfu", name: "汉服", url: "http://www.yujn.cn/api/hanfu.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_manyao", name: "慢摇", url: "http://www.yujn.cn/api/manyao.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_diaodai", name: "吊带", url: "http://www.yujn.cn/api/diaodai.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_cos", name: "COS", url: "http://www.yujn.cn/api/COS.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_nvgao", name: "女高", url: "http://www.yujn.cn/api/nvgao.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_jiepai", name: "街拍", url: "http://www.yujn.cn/api/jiepai.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_wmsc", name: "身材", url: "http://www.yujn.cn/api/wmsc.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_shwd", name: "舞蹈", url: "http://www.yujn.cn/api/shwd.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_chuanda", name: "穿搭", url: "http://www.yujn.cn/api/chuanda.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_jjy", name: "鞠婧祎", url: "http://www.yujn.cn/api/jjy.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_zrn", name: "章若楠", url: "http://www.yujn.cn/api/zrn.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" },
  { id: "sy_heisi", name: "黑丝", url: "https://api.yujn.cn/api/heisis.php?type=video", iconUrl: "", kind: "direct", source: "sy", mode: "source" }
]

function build() {
  const online = PRESETS.map(function (p) {
    return Object.assign({}, p)
  })
  // loc 本地快照：与原 App loc_<key> 一致，名称/地址均为原拼音键
  const locKeys = Object.keys(localVideos.LISTS)
  const locals = locKeys.map(function (key) {
    return {
      id: 'loc_' + key,
      name: LOCAL_NAMES[key] || key,
      url: key,
      iconUrl: '',
      kind: 'local',
      source: 'loc',
      mode: 'source'
    }
  })
  return online.concat(locals)
}

// 内置预设 + 本机保存项合并：同 id 以预设的 url/name/kind/source 为准，
// 旧缓存只覆盖运行态（state/noPage/cloud）；自定义（非预设 id）整条保留。
function merge(saved) {
  const presets = build()
  const out = presets.map(function (p) { return Object.assign({}, p) })
  ;(saved || []).forEach(function (s) {
    if (!s || !s.id) return
    const idx = out.findIndex(function (p) { return p.id === s.id })
    if (idx >= 0) {
      out[idx] = Object.assign({}, out[idx], {
        state: s.state,
        cloud: s.cloud !== false,
        noPage: !!s.noPage
      })
    } else {
      out.push(Object.assign({}, s))
    }
  })
  return out
}

function groupName(key) {
  for (let i = 0; i < GROUPS.length; i++) {
    if (GROUPS[i].key === key) return GROUPS[i].name
  }
  return key
}

// 内置 id 白名单（47 在线直源 + 28 本地快照）
const PRESET_IDS = {}
build().forEach(function (p) { PRESET_IDS[p.id] = 1 })

function isPreset(id) {
  return !!PRESET_IDS[id]
}

// 从保存项里只保留内置条目（丢弃历史用户自定义），内置运行态（state/noPage/cloud）照常保留
function stripCustom(saved) {
  const out = []
  ;(saved || []).forEach(function (s) {
    if (s && s.id && PRESET_IDS[s.id]) out.push(s)
  })
  return out
}

// 管理页 / 面板里源分组的展示顺序与名称（与播放页 chips 对齐，除「全部」外）
const SOURCE_GROUPS = [
  { key: 'oi1', name: 'OI1' },
  { key: 'oi2', name: 'OI2' },
  { key: 'kkx', name: '看看侠' },
  { key: 'sy', name: '赏颜悦色' },
  { key: 'loc', name: '小姐姐' },
  { key: 'custom', name: '自定义' }
]

module.exports = { GROUPS: GROUPS, SOURCE_GROUPS: SOURCE_GROUPS, PRESETS: PRESETS, build: build, merge: merge, groupName: groupName, PRESET_IDS: PRESET_IDS, isPreset: isPreset, stripCustom: stripCustom }
