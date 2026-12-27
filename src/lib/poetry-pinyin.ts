/**
 * 古诗词文疑难晦涩字与古音多音词注音引擎（零外部依赖）。
 * 设计原则：
 * - 仅标注真正生僻、易读错或古音异读的字词，日常常用字绝不画蛇添足，保持宣纸卷面清雅留白；
 * - 词组级上下文优先匹配（准确处理「会稽 kuài jī」「冯虚 píng」「宓妃 fú」「属客 zhǔ」「扁舟 piān」「山川相缪 liáo」等古文异读）；
 * - 单字级字典兜底覆盖《洛神赋》《滕王阁序》《前赤壁赋》《兰亭集序》《项脊轩志》《将进酒》《定风波》等百余高频古文生僻字。
 */

export interface RubyToken {
  text: string;
  pinyin?: string;
}

/**
 * 词组级古音/多音词表（优先匹配：只标注词内需要注音的字，其余字保持 null）
 * 数组按长度降序排布，保证长词优先命中。
 */
const CONTEXT_PHRASES: ReadonlyArray<[string, ReadonlyArray<string | null>]> = [
  ["山川相缪", [null, null, null, "liáo"]],
  ["倚歌而和", [null, null, null, "hè"]],
  ["感慨系之", [null, null, "xì", null]],
  ["无尽藏", [null, null, "zàng"]],
  ["冯虚御风", ["píng", null, null, null]],
  ["殆有神护", ["dài", null, null, null]],
  ["长号不自", [null, "háo", null, null]],
  ["一死生", [null, null, null]],
  ["会稽", ["kuài", "jī"]],
  ["宓妃", ["fú", null]],
  ["冯夷", ["píng", null]],
  ["属客", ["zhǔ", null]],
  ["相属", [null, "zhǔ"]],
  ["扁舟", ["piān", null]],
  ["枕藉", [null, "jiè"]],
  ["狼籍", [null, "jí"]],
  ["趣舍", ["qū", null]],
  ["崇阿", [null, "ē"]],
  ["潦水", ["lǎo", null]],
  ["叨陪", ["tāo", null]],
  ["凭几", [null, "jī"]],
  ["陈蕃", [null, "fān"]],
  ["浪浪", ["láng", "láng"]],
  ["蘅薄", ["héng", "bó"]],
  ["槛外", ["jiàn", null]],
  ["斗牛", ["dǒu", null]],
  ["斗酒", ["dǒu", null]],
  ["呱呱", ["gū", "gū"]],
  ["枇杷", ["pí", "pa"]],
  ["珊珊", ["shān", "shān"]],
  ["屏翳", ["píng", "yì"]],
  ["采旄", [null, "máo"]],
  ["虽赊", [null, "shē"]],
  ["多舛", [null, "chuǎn"]],
  ["涸辙", ["hé", null]],
  ["修禊", [null, "xì"]],
  ["方丈", [null, null]],
  ["一苇", [null, "wěi"]],
  ["潜蛟", [null, "jiāo"]],
  ["孤舟", [null, null]],
  ["盛年", [null, null]],
  ["盛筵", [null, "yán"]],
  ["伟饯", [null, "jiàn"]],
  ["胜饯", [null, "jiàn"]],
  ["明珰", [null, "dāng"]],
  ["云髻", [null, "jì"]],
  ["联娟", [null, "juān"]],
  ["善睐", [null, "lài"]],
  ["靥辅", ["yè", null]],
  ["承权", [null, "quán"]],
  ["璀粲", ["cuǐ", "càn"]],
  ["瑶碧", ["yáo", null]],
  ["华琚", [null, "jū"]],
  ["雾绡", [null, "xiāo"]],
  ["轻裾", [null, "jū"]],
  ["芳蔼", [null, "ǎi"]],
  ["神浒", [null, "hǔ"]],
  ["玄芝", [null, null]],
  ["琼珶", ["qióng", "dì"]],
  ["款实", [null, null]],
  ["杂沓", [null, "tà"]],
  ["命俦", [null, "chóu"]],
  ["匏瓜", ["páo", null]],
  ["轻袿", [null, "guī"]],
  ["猗靡", ["yī", "mǐ"]],
  ["延伫", [null, "zhù"]],
  ["飞凫", [null, "fú"]],
  ["鲸鲵", [null, "ní"]],
  ["夹毂", [null, "gǔ"]],
  ["北沚", [null, "zhǐ"]],
  ["素领", [null, null]],
  ["罗袂", [null, "mèi"]],
  ["捧袂", [null, "mèi"]],
  ["騑辔", ["fēi", "pèi"]],
  ["盘桓", [null, "huán"]],
  ["翼轸", [null, "zhěn"]],
  ["瓯越", ["ōu", null]],
  ["徐孺", [null, "rú"]],
  ["台隍", [null, "huáng"]],
  ["棨戟", ["qǐ", "jǐ"]],
  ["懿范", ["yì", null]],
  ["襜帷", ["chān", "wéi"]],
  ["骖騑", ["cān", "fēi"]],
  ["鹤汀", [null, "tīng"]],
  ["凫渚", ["fú", "zhǔ"]],
  ["绣闼", [null, "tà"]],
  ["雕甍", [null, "méng"]],
  ["闾阎", ["lǘ", "yán"]],
  ["舸舰", ["gě", null]],
  ["弥津", [null, null]],
  ["雨霁", [null, "jì"]],
  ["孤鹜", [null, "wù"]],
  ["彭蠡", [null, "lǐ"]],
  ["遄飞", ["chuán", null]],
  ["爽籁", [null, "lài"]],
  ["睢园", ["suī", null]],
  ["邺水", ["yè", null]],
  ["睇眄", ["dì", "miǎn"]],
  ["地迥", [null, "jiǒng"]],
  ["南溟", [null, "míng"]],
  ["帝阍", [null, "hūn"]],
  ["簪笏", ["zān", "hù"]],
  ["宗悫", [null, "què"]],
  ["梓泽", ["zǐ", null]],
  ["丘墟", [null, "xū"]],
  ["窈窕", ["yǎo", "tiǎo"]],
  ["桂棹", [null, "zhào"]],
  ["袅袅", ["niǎo", "niǎo"]],
  ["幽壑", [null, "hè"]],
  ["嫠妇", ["lí", null]],
  ["愀然", ["qiǎo", null]],
  ["舳舻", ["zhú", "lú"]],
  ["旌旗", ["jīng", null]],
  ["酾酒", ["shī", null]],
  ["横槊", [null, "shuò"]],
  ["渔樵", [null, "qiáo"]],
  ["江渚", [null, "zhǔ"]],
  ["麋鹿", ["mí", null]],
  ["匏樽", ["páo", "zūn"]],
  ["蜉蝣", ["fú", "yóu"]],
  ["一粟", [null, "sù"]],
  ["须臾", [null, "yú"]],
  ["挟飞", ["xié", null]],
  ["肴核", ["yáo", null]],
  ["激湍", [null, "tuān"]],
  ["流觞", [null, "shāng"]],
  ["嗟悼", ["jiē", "dào"]],
  ["彭殇", [null, "shāng"]],
  ["渗漉", [null, "lù"]],
  ["修葺", [null, "qì"]],
  ["垣墙", ["yuán", null]],
  ["栏楯", [null, "shǔn"]],
  ["偃仰", ["yǎn", null]],
  ["兀坐", ["wù", null]],
  ["万籁", [null, "lài"]],
  ["斑驳", [null, "bó"]],
  ["异爨", [null, "cuàn"]],
  ["逾庖", [null, "páo"]],
  ["老妪", [null, "yù"]],
  ["先妣", [null, "bǐ"]],
  ["门扉", [null, "fēi"]],
  ["阖门", ["hé", null]],
  ["象笏", [null, "hù"]],
  ["扃牖", ["jiōng", "yǒu"]],
  ["岑夫", ["cén", null]],
  ["馔玉", ["zhuàn", null]],
  ["欢谑", [null, "xuè"]],
  ["沽取", ["gū", null]],
  ["一蓑", [null, "suō"]],
  ["料峭", [null, "qiào"]],
  ["萧瑟", [null, "sè"]],
];

/**
 * 单字疑难/生僻古文字典（仅收录常见语境下较晦涩或易误读的汉字）
 */
const RARE_CHAR_PINYIN: Record<string, string> = {
  // 洛神赋高频生僻字
  轘: "huán",
  眄: "miǎn",
  觌: "dí",
  蘅: "héng",
  皋: "gāo",
  秣: "mò",
  驷: "sì",
  髣: "fǎng",
  髴: "fú",
  飖: "yáo",
  蕖: "qú",
  渌: "lù",
  秾: "nóng",
  髻: "jì",
  睐: "lài",
  靥: "yè",
  瑰: "guī",
  粲: "càn",
  珥: "ěr",
  琚: "jū",
  绡: "xiāo",
  裾: "jū",
  踟: "chí",
  蹰: "chú",
  旄: "máo",
  浒: "hǔ",
  湍: "tuān",
  濑: "lài",
  珶: "dì",
  徙: "xǐ",
  竦: "sǒng",
  沓: "tà",
  俦: "chóu",
  匏: "páo",
  袿: "guī",
  猗: "yī",
  翳: "yì",
  伫: "zhù",
  凫: "fú",
  鲵: "ní",
  毂: "gǔ",
  沚: "zhǐ",
  纡: "yū",
  袂: "mèi",
  珰: "dāng",
  騑: "fēi",
  辔: "pèi",
  桓: "huán",
  // 滕王阁序高频生僻字
  轸: "zhěn",
  瓯: "ōu",
  孺: "rú",
  隍: "huáng",
  棨: "qǐ",
  戟: "jǐ",
  懿: "yì",
  襜: "chān",
  帷: "wéi",
  俨: "yǎn",
  骖: "cān",
  汀: "tīng",
  渚: "zhǔ",
  闼: "tà",
  甍: "méng",
  闾: "lǘ",
  阎: "yán",
  舸: "gě",
  舳: "zhú",
  霁: "jì",
  鹜: "wù",
  蠡: "lǐ",
  遄: "chuán",
  籁: "lài",
  睢: "suī",
  邺: "yè",
  睇: "dì",
  迥: "jiǒng",
  溟: "míng",
  阍: "hūn",
  舛: "chuǎn",
  涸: "hé",
  赊: "shē",
  簪: "zān",
  笏: "hù",
  悫: "què",
  梓: "zǐ",
  墟: "xū",
  // 前赤壁赋 / 兰亭集序 / 项脊轩志 / 将进酒
  棹: "zhào",
  溯: "sù",
  袅: "niǎo",
  壑: "hè",
  嫠: "lí",
  愀: "qiǎo",
  舻: "lú",
  旌: "jīng",
  酾: "shī",
  槊: "shuò",
  麋: "mí",
  樽: "zūn",
  蜉: "fú",
  蝣: "yóu",
  臾: "yú",
  肴: "yáo",
  禊: "xì",
  觞: "shāng",
  嗟: "jiē",
  殇: "shāng",
  漉: "lù",
  葺: "qì",
  楯: "shǔn",
  偃: "yǎn",
  迨: "dài",
  爨: "cuàn",
  庖: "páo",
  妪: "yù",
  妣: "bǐ",
  扉: "fēi",
  阖: "hé",
  扃: "jiōng",
  牖: "yǒu",
  殆: "dài",
  馔: "zhuàn",
  恣: "zì",
  谑: "xuè",
  沽: "gū",
  蓑: "suō",
  峭: "qiào",
  // 其他常见古诗词生僻字扩展
  窈: "yǎo",
  窕: "tiǎo",
  霭: "ǎi",
  霰: "xiàn",
  霪: "yín",
  潋: "liàn",
  滟: "yàn",
  岫: "xiù",
  巘: "yǎn",
  嵯: "cuó",
  巉: "chán",
  杳: "yǎo",
  缱: "qiǎn",
  绻: "quǎn",
  悱: "fěi",
  怊: "chāo",
  悒: "yì",
  惝: "chǎng",
  倏: "shū",
  荏: "rěn",
  苒: "rǎn",
  邂: "xiè",
  逅: "hòu",
  徜: "cháng",
  徉: "yáng",
  寤: "wù",
  娉: "pīng",
  纨: "wán",
  璎: "yīng",
  珞: "luò",
  玳: "dài",
  瑁: "mào",
  珩: "héng",
  璜: "huáng",
  钿: "diàn",
  屐: "jī",
  藜: "lí",
  俎: "zǔ",
  鼐: "nài",
  磬: "qìng",
  箜: "kōng",
  篌: "hóu",
  笳: "jiā",
  砧: "zhēn",
  杵: "chǔ",
  楫: "jí",
  樯: "qiáng",
  橹: "lǔ",
  舫: "fǎng",
  骥: "jì",
  骅: "huá",
  骝: "liú",
  骢: "cōng",
  鹄: "hú",
  雎: "jū",
  鸠: "jiū",
  鹧: "zhè",
  鸪: "gū",
  蜩: "tiáo",
  蛩: "qióng",
  螭: "chī",
  魍: "wǎng",
  魉: "liǎng",
  觥: "gōng",
  耄: "mào",
  耋: "dié",
  髫: "tiáo",
  帙: "zhì",
  罍: "léi",
  醴: "lǐ",
  醪: "láo",
  饕: "tāo",
  餮: "tiè",
  踽: "jǔ",
  蹉: "cuō",
  跎: "tuó",
  踯: "zhí",
  躅: "zhú",
  蹒: "pán",
  跚: "shān",
  矍: "jué",
  铄: "shuò",
};

/**
 * 将一段古文/诗句拆分为带可选读音的 RubyToken 数组。
 * - 先尝试词组级上下文匹配（准确消歧古音多音字）
 * - 再查单字生僻字典
 * - 连续无注音的普通文字合并为单个文本节点，保持 DOM 极简高效
 */
export function tokenizePoetryPinyin(text: string): RubyToken[] {
  const chars = [...text];
  const annotations: Array<string | undefined> = new Array(chars.length).fill(undefined);
  const locked = new Uint8Array(chars.length);

  // 1) 词组上下文匹配（按表内顺序：长词优先）
  for (const [phrase, pinyins] of CONTEXT_PHRASES) {
    const pChars = [...phrase];
    const pLen = pChars.length;
    if (pLen === 0 || pLen > chars.length) continue;

    for (let i = 0; i <= chars.length - pLen; i++) {
      let match = true;
      for (let j = 0; j < pLen; j++) {
        if (locked[i + j] || chars[i + j] !== pChars[j]) {
          match = false;
          break;
        }
      }
      if (!match) continue;
      for (let j = 0; j < pLen; j++) {
        locked[i + j] = 1;
        const py = pinyins[j];
        if (py) annotations[i + j] = py;
      }
    }
  }

  // 2) 未被词组锁定的字，查单字生僻字典
  for (let i = 0; i < chars.length; i++) {
    if (locked[i]) continue;
    const py = RARE_CHAR_PINYIN[chars[i]];
    if (py) annotations[i] = py;
  }

  // 3) 合并相邻普通字符
  const tokens: RubyToken[] = [];
  let plainBuf = "";
  const flushPlain = () => {
    if (plainBuf) {
      tokens.push({ text: plainBuf });
      plainBuf = "";
    }
  };

  for (let i = 0; i < chars.length; i++) {
    const py = annotations[i];
    if (py) {
      flushPlain();
      tokens.push({ text: chars[i], pinyin: py });
    } else {
      plainBuf += chars[i];
    }
  }
  flushPlain();
  return tokens;
}

/** 统计整篇作品中被标注读音的疑难字数量 */
export function countAnnotatedChars(text: string): number {
  let count = 0;
  for (const token of tokenizePoetryPinyin(text)) {
    if (token.pinyin) count++;
  }
  return count;
}
