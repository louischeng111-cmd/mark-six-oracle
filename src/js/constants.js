// 香港六合彩官方常數、波色、生肖、五行、干支、九宮飛星與紫微斗數定義

export const TOTAL_BALLS = 49;

// 香港賽馬會官方六合彩波色對照表 (1-49)
export const RED_BALLS = new Set([1, 2, 7, 8, 12, 13, 18, 19, 23, 24, 29, 30, 34, 35, 40, 45, 46]);
export const BLUE_BALLS = new Set([3, 4, 9, 10, 14, 15, 20, 25, 26, 31, 36, 37, 41, 42, 47, 48]);
export const GREEN_BALLS = new Set([5, 6, 11, 16, 17, 21, 22, 27, 28, 32, 33, 38, 39, 43, 44, 49]);

export function getBallColor(n) {
  if (RED_BALLS.has(n)) return 'red';
  if (BLUE_BALLS.has(n)) return 'blue';
  return 'green';
}

export const COLOR_LABELS = {
  red: '紅波',
  blue: '藍波',
  green: '綠波',
};

// 天干與五行
export const HEAVENLY_STEMS = [
  { name: '甲', element: '木', yinYang: '陽' },
  { name: '乙', element: '木', yinYang: '陰' },
  { name: '丙', element: '火', yinYang: '陽' },
  { name: '丁', element: '火', yinYang: '陰' },
  { name: '戊', element: '土', yinYang: '陽' },
  { name: '己', element: '土', yinYang: '陰' },
  { name: '庚', element: '金', yinYang: '陽' },
  { name: '辛', element: '金', yinYang: '陰' },
  { name: '壬', element: '水', yinYang: '陽' },
  { name: '癸', element: '水', yinYang: '陰' },
];

// 地支、生肖、五行與時辰
export const EARTHLY_BRANCHES = [
  { name: '子', zodiac: '鼠', element: '水', yinYang: '陽', hours: '23:00–01:00', dir: '正北' },
  { name: '丑', zodiac: '牛', element: '土', yinYang: '陰', hours: '01:00–03:00', dir: '東北' },
  { name: '寅', zodiac: '虎', element: '木', yinYang: '陽', hours: '03:00–05:00', dir: '東北' },
  { name: '卯', zodiac: '兔', element: '木', yinYang: '陰', hours: '05:00–07:00', dir: '正東' },
  { name: '辰', zodiac: '龍', element: '土', yinYang: '陽', hours: '07:00–09:00', dir: '東南' },
  { name: '巳', zodiac: '蛇', element: '火', yinYang: '陰', hours: '09:00–11:00', dir: '東南' },
  { name: '午', zodiac: '馬', element: '火', yinYang: '陽', hours: '11:00–13:00', dir: '正南' },
  { name: '未', zodiac: '羊', element: '土', yinYang: '陰', hours: '13:00–15:00', dir: '西南' },
  { name: '申', zodiac: '猴', element: '金', yinYang: '陽', hours: '15:00–17:00', dir: '西南' },
  { name: '酉', zodiac: '雞', element: '金', yinYang: '陰', hours: '17:00–19:00', dir: '正西' },
  { name: '戌', zodiac: '狗', element: '土', yinYang: '陽', hours: '19:00–21:00', dir: '西北' },
  { name: '亥', zodiac: '豬', element: '水', yinYang: '陰', hours: '21:00–23:00', dir: '西北' },
];

// 河圖數理五行（按尾數對應：1,6水；2,7火；3,8木；4,9金；5,0土）
export const WUXING_BY_TAIL = {
  1: '水', 6: '水',
  2: '火', 7: '火',
  3: '木', 8: '木',
  4: '金', 9: '金',
  5: '土', 0: '土',
};

export function getBallElement(n) {
  return WUXING_BY_TAIL[n % 10];
}

// 五行相生相剋關係
export const WUXING_GENERATES = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
export const WUXING_GENERATED_BY = { 火: '木', 土: '火', 金: '土', 水: '金', 木: '水' };
export const WUXING_CONTROLS = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };
export const WUXING_CONTROLLED_BY = { 土: '木', 水: '土', 火: '水', 金: '火', 木: '金' };

export const WUXING_COLORS = {
  金: '#E2E8F0',
  木: '#34D399',
  水: '#60A5FA',
  火: '#FB7185',
  土: '#FB923C',
};

// 動態計算香港六合彩生肖（1號為當年生肖，順序倒推）
export function getBallZodiac(n, lunarYear = 2026) {
  const yearBranchIdx = ((lunarYear - 4) % 12 + 12) % 12; // 2026 => 6 (午/馬)
  const idx = ((yearBranchIdx - ((n - 1) % 12)) % 12 + 12) % 12;
  return EARTHLY_BRANCHES[idx].zodiac;
}

// 九宮飛星定義
export const FLYING_STARS = {
  1: { num: 1, name: '一白貪狼', element: '水', nature: '吉', domain: '桃花・人緣・偏財流轉', color: '#60A5FA' },
  2: { num: 2, name: '二黑巨門', element: '土', nature: '凶', domain: '病符・宜靜不宜急', color: '#94A3B8' },
  3: { num: 3, name: '三碧祿存', element: '木', nature: '凶', domain: '是非・防衝動重注', color: '#34D399' },
  4: { num: 4, name: '四綠文曲', element: '木', nature: '吉', domain: '文昌・靈感・數理直覺', color: '#10B981' },
  5: { num: 5, name: '五黃廉貞', element: '土', nature: '大凶', domain: '災煞・宜避其鋒', color: '#FB923C' },
  6: { num: 6, name: '六白武曲', element: '金', nature: '大吉', domain: '偏財・橫財・貴人提攜', color: '#FDA4AF' },
  7: { num: 7, name: '七赤破軍', element: '金', nature: '平', domain: '破財防耗・以小博大', color: '#F87171' },
  8: { num: 8, name: '八白左輔', element: '土', nature: '大吉', domain: '正財・穩健・財庫積聚', color: '#FF6B81' },
  9: { num: 9, name: '九紫右弼', element: '火', nature: '大吉', domain: '九運當旺・喜慶・爆冷奇數', color: '#E879F9' },
};

// 洛書九宮方位順序 (3x3 視覺排列：東南、正南、西南 / 正東、中宮、正西 / 東北、正北、西北)
export const LOSHU_GRID_ORDER = [
  { base: 4, dir: '東南', trigram: '巽' },
  { base: 9, dir: '正南', trigram: '離' },
  { base: 2, dir: '西南', trigram: '坤' },
  { base: 3, dir: '正東', trigram: '震' },
  { base: 5, dir: '中宮', trigram: '中' },
  { base: 7, dir: '正西', trigram: '兌' },
  { base: 8, dir: '東北', trigram: '艮' },
  { base: 1, dir: '正北', trigram: '坎' },
  { base: 6, dir: '西北', trigram: '乾' },
];

export function getBallFlyingStar(n) {
  return FLYING_STARS[((n - 1) % 9) + 1];
}

// 紫微斗數十二宮名稱
export const ZIWEI_PALACES = [
  '命宮', '兄弟', '夫妻', '子女', '財帛', '疾厄',
  '遷移', '交友', '官祿', '田宅', '福德', '父母',
];

// 十四主星屬性與財運特質
export const ZIWEI_STAR_INFO = {
  紫微: { element: '土', wealth: 88, trait: '帝座尊星，利大局與膽拖核心主膽' },
  天機: { element: '木', wealth: 76, trait: '智謀善變，利數理統計與旋轉矩陣' },
  太陽: { element: '火', wealth: 80, trait: '光明博愛，利紅波與陽數（單數）' },
  武曲: { element: '金', wealth: 96, trait: '第一財星，主剛決偏財，利金數尾數4、9' },
  天同: { element: '水', wealth: 74, trait: '福德享樂，主意外小獎，利水數與穩健單式' },
  廉貞: { element: '火', wealth: 82, trait: '次桃花與偏財星，利連號與奇異組合' },
  天府: { element: '土', wealth: 92, trait: '財庫令星，守成聚財，利複式穩健佈局' },
  太陰: { element: '水', wealth: 90, trait: '富星藏財，利晚間亥時攪珠與陰數（雙數）' },
  貪狼: { element: '木', wealth: 94, trait: '大偏財與機遇星，利冷門遺漏與博冷' },
  巨門: { element: '水', wealth: 72, trait: '暗星善析，宜避盲從，利逆向選冷' },
  天相: { element: '水', wealth: 81, trait: '印星調和，利均衡波色與對稱比' },
  天梁: { element: '土', wealth: 78, trait: '蔭星解厄，逢凶化吉，利守號長線' },
  七殺: { element: '金', wealth: 84, trait: '將星破局，波動較大，利高賠率衝刺' },
  破軍: { element: '水', wealth: 86, trait: '耗星先破後立，利跳號與大跨度組合' },
};

// 天干四化表（簡化通用中州派）
export const SIHUA_TABLE = {
  甲: { 祿: '廉貞', 權: '破軍', 科: '武曲', 忌: '太陽' },
  乙: { 祿: '天機', 權: '天梁', 科: '紫微', 忌: '太陰' },
  丙: { 祿: '天同', 權: '天機', 科: '文昌', 忌: '廉貞' },
  丁: { 祿: '太陰', 權: '天同', 科: '天機', 忌: '巨門' },
  戊: { 祿: '貪狼', 權: '太陰', 科: '右弼', 忌: '天機' },
  己: { 祿: '武曲', 權: '貪狼', 科: '天梁', 忌: '文曲' },
  庚: { 祿: '太陽', 權: '武曲', 科: '太陰', 忌: '天同' },
  辛: { 祿: '巨門', 權: '太陽', 科: '文曲', 忌: '文昌' },
  壬: { 祿: '天梁', 權: '紫微', 科: '左輔', 忌: '武曲' },
  癸: { 祿: '破軍', 權: '巨門', 科: '太陰', 忌: '貪狼' },
};

// 香港六合彩官方七個獎級定義
export const HKJC_PRIZE_TIERS = [
  { tier: 1, name: '頭獎', matchMain: 6, matchExtra: false, fixedPayout: null, poolShare: 0.45, desc: '選中 6 個攪出號碼' },
  { tier: 2, name: '二獎', matchMain: 5, matchExtra: true, fixedPayout: null, poolShare: 0.15, desc: '選中 5 個攪出號碼 + 特別號碼' },
  { tier: 3, name: '三獎', matchMain: 5, matchExtra: false, fixedPayout: null, poolShare: 0.40, desc: '選中 5 個攪出號碼' },
  { tier: 4, name: '四獎', matchMain: 4, matchExtra: true, fixedPayout: 9600, poolShare: 0, desc: '選中 4 個攪出號碼 + 特別號碼' },
  { tier: 5, name: '五獎', matchMain: 4, matchExtra: false, fixedPayout: 640, poolShare: 0, desc: '選中 4 個攪出號碼' },
  { tier: 6, name: '六獎', matchMain: 3, matchExtra: true, fixedPayout: 320, poolShare: 0, desc: '選中 3 個攪出號碼 + 特別號碼' },
  { tier: 7, name: '七獎', matchMain: 3, matchExtra: false, fixedPayout: 40, poolShare: 0, desc: '選中 3 個攪出號碼' },
];
