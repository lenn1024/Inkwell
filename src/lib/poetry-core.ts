/**
 * 诗词歌赋模块纯函数层：零外部依赖，客户端与服务端共用。
 * - 体裁元信息（古诗 / 古词 / 古文 / 辞赋 / 元曲）与朱砂篆印字样
 * - 朝代常选项、分段与背诵遮句拆分、默认题眼名句提取
 * - 传世名篇内置雅集（供用户一键体验或参考）
 */

export type PoetryCategory = "shi" | "ci" | "wen" | "fu" | "qu";
export type PoetryLayout = "horizontal" | "vertical";

export interface PoetryWorkRow {
  id: string;
  title: string;
  /** 副题 / 词序 / 题注（如：三月七日，沙湖道中遇雨…） */
  subtitle: string;
  category: PoetryCategory;
  dynasty: string;
  author: string;
  content: string;
  /** 题眼名句（选填，留空时自动提取首联或佳句） */
  highlight: string;
  /** 笺注、译文与个人赏析 */
  notes: string;
  /** 逗号分隔标签 */
  tags: string;
  layout: PoetryLayout;
  pinned: number;
  favorite: number;
  created_at: string;
  updated_at: string;
}

export interface PoetryCategoryMeta {
  id: PoetryCategory;
  label: string;
  /** 朱砂印章单字/双字印文 */
  seal: string;
  /** 雅称副标 */
  subtitle: string;
  /** 是否默认居中诗行排版（古诗/古词/元曲居中，古文/辞赋首行缩进书卷排版） */
  verseMode: boolean;
}

export const POETRY_CATEGORIES: ReadonlyArray<PoetryCategoryMeta> = [
  { id: "shi", label: "古诗", seal: "诗", subtitle: "五言七律 · 绝句乐府", verseMode: true },
  { id: "ci", label: "古词", seal: "词", subtitle: "长短句 · 婉约豪放", verseMode: true },
  { id: "wen", label: "古文", seal: "文", subtitle: "散文杂记 · 序跋尺牍", verseMode: false },
  { id: "fu", label: "辞赋", seal: "赋", subtitle: "楚辞汉赋 · 骈俪辞章", verseMode: false },
  { id: "qu", label: "元曲", seal: "曲", subtitle: "散曲小令 · 套数雅韵", verseMode: true },
];

export const POETRY_CATEGORY_MAP: Record<PoetryCategory, PoetryCategoryMeta> = {
  shi: POETRY_CATEGORIES[0],
  ci: POETRY_CATEGORIES[1],
  wen: POETRY_CATEGORIES[2],
  fu: POETRY_CATEGORIES[3],
  qu: POETRY_CATEGORIES[4],
};

export const DYNASTY_PRESETS: ReadonlyArray<string> = [
  "先秦",
  "汉",
  "魏晋",
  "南北朝",
  "唐",
  "五代",
  "宋",
  "元",
  "明",
  "清",
  "近代",
];

/** 将正文拆分为自然段落 / 诗节（空行分段，段内保留逐行） */
export function splitPoetryStanzas(content: string): string[][] {
  const normalized = content.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  return normalized
    .split(/\n{2,}/)
    .map((block) =>
      block
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
    )
    .filter((lines) => lines.length > 0);
}

/**
 * 为「默写背诵遮句模式」拆分单句：
 * - 若包含中文逗号/分号/顿号，将后半句作为遮罩目标，前半句保留提示
 * - 若整行无明显分隔符且足够长，隐藏后半段文字
 */
export function splitReciteClause(line: string): { prompt: string; hidden: string } {
  const trimmed = line.trim();
  if (trimmed.length <= 4) return { prompt: "", hidden: trimmed };

  // 优先按逗号 / 分号拆分（保留标点在提示段末）
  const commaIdx = trimmed.search(/[，；,;]/);
  if (commaIdx > 0 && commaIdx < trimmed.length - 2) {
    return {
      prompt: trimmed.slice(0, commaIdx + 1),
      hidden: trimmed.slice(commaIdx + 1),
    };
  }

  const mid = Math.ceil(trimmed.length * 0.45);
  return {
    prompt: trimmed.slice(0, mid),
    hidden: trimmed.slice(mid),
  };
}

/** 获取展示用的题眼名句（优先用户填写的 highlight，否则智能截取正文第一句） */
export function resolvePoetryHighlight(work: Pick<PoetryWorkRow, "highlight" | "content">): string {
  const manual = work.highlight.trim();
  if (manual) return manual;
  const firstLine = work.content
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((s) => s.trim())
    .find(Boolean);
  if (!firstLine) return "";
  return firstLine.length > 34 ? firstLine.slice(0, 34) + "…" : firstLine;
}

/** 格式化「朝代 · 作者」落款 */
export function formatAuthorColophon(dynasty: string, author: string): string {
  const d = dynasty.trim();
  const a = author.trim();
  if (d && a) return `〔${d}〕${a}`;
  if (a) return a;
  if (d) return `〔${d}〕佚名`;
  return "佚名";
}

/** 统计正文有效汉字与标点外字数 */
export function countPoetryChars(content: string): number {
  const matches = content.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g);
  return matches ? matches.length : content.replace(/\s+/g, "").length;
}

export interface VerticalColumn {
  key: string;
  kind: "title" | "author" | "subtitle" | "body";
  text: string;
  /** 段落首列低两格（古文/小序） */
  indent?: boolean;
  /** 本列之后留一列呼吸空隙（如词之上下阕） */
  gapAfter?: boolean;
}

/** 阿拉伯页码转中文古籍叶码（一、二、三…） */
export function toChineseLeafNumber(n: number): string {
  const digits = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  if (n <= 0) return "零";
  if (n < 10) return digits[n];
  if (n < 20) return `十${n === 10 ? "" : digits[n - 10]}`;
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return `${digits[tens]}十${ones === 0 ? "" : digits[ones]}`;
}

/** 将长句智能拆分为竖列（优先在逗号/句号/分号处断列，避免孤字） */
function splitVerticalChunks(text: string, maxChars: number): string[] {
  const chars = [...text.trim()];
  if (chars.length <= maxChars) return [text.trim()];

  const out: string[] = [];
  let start = 0;
  while (start < chars.length) {
    const remaining = chars.length - start;
    if (remaining <= maxChars) {
      out.push(chars.slice(start).join(""));
      break;
    }
    // 优先在 [maxChars*0.55 .. maxChars] 区间找中文标点自然断列
    const minCut = Math.max(4, Math.floor(maxChars * 0.55));
    let cut = -1;
    for (let i = start + maxChars - 1; i >= start + minCut; i--) {
      if (/[，。；！？、：」』]/.test(chars[i])) {
        cut = i + 1;
        break;
      }
    }
    if (cut === -1) cut = start + maxChars;
    // 避免下一列首字是标点
    if (cut < chars.length && /[，。；！？、：」』》）]/.test(chars[cut])) {
      cut += 1;
    }
    out.push(chars.slice(start, cut).join(""));
    start = cut;
  }
  return out.filter(Boolean);
}

/**
 * 将诗词或古文切分为标准「宋版竖排书叶」二维列组（每叶固定上限列数，彻底告别横向/纵向双滚动条）：
 * - 绝句 / 律诗 / 宋词 / 元曲：通常 1 叶完整呈现，居中舒展
 * - 长篇古文 / 辞赋：自动分叶装帧，支持翻叶赏读
 */
export function buildVerticalLeaves(
  work: Pick<PoetryWorkRow, "title" | "subtitle" | "category" | "dynasty" | "author" | "content">,
  maxColsPerLeaf = 11,
): VerticalColumn[][] {
  const cat = POETRY_CATEGORY_MAP[work.category] ?? POETRY_CATEGORY_MAP.shi;
  const cols: VerticalColumn[] = [];

  // 篇名列
  const titleChunks = splitVerticalChunks(work.title, 14);
  titleChunks.forEach((chunk, i) => {
    cols.push({ key: `title-${i}`, kind: "title", text: chunk });
  });

  // 朝代 · 作者列
  const colophon = formatAuthorColophon(work.dynasty, work.author);
  cols.push({ key: "author", kind: "author", text: colophon, indent: true });

  // 小序 / 题注列
  if (work.subtitle.trim()) {
    const subChunks = splitVerticalChunks(work.subtitle, 18);
    subChunks.forEach((chunk, i) => {
      cols.push({
        key: `sub-${i}`,
        kind: "subtitle",
        text: chunk,
        indent: i === 0,
        gapAfter: i === subChunks.length - 1,
      });
    });
  }

  // 正文列
  const stanzas = splitPoetryStanzas(work.content);
  const maxBodyChars = cat.verseMode ? 17 : 18;
  stanzas.forEach((stanza, si) => {
    stanza.forEach((line, li) => {
      const chunks = splitVerticalChunks(line, maxBodyChars);
      chunks.forEach((chunk, ci) => {
        const isLastOfStanza = li === stanza.length - 1 && ci === chunks.length - 1;
        cols.push({
          key: `b-${si}-${li}-${ci}`,
          kind: "body",
          text: chunk,
          indent: !cat.verseMode && ci === 0,
          gapAfter: isLastOfStanza && si < stanzas.length - 1,
        });
      });
    });
  });

  // 按每叶上限切分书叶
  const leaves: VerticalColumn[][] = [];
  for (let i = 0; i < cols.length; i += maxColsPerLeaf) {
    leaves.push(cols.slice(i, i + maxColsPerLeaf));
  }
  return leaves.length > 0 ? leaves : [cols];
}

/** 5 篇精选传世雅集（用户空态时可一键导入体验，涵盖诗、词、古文、赋、曲五体） */
export const STARTER_POETRY_WORKS: ReadonlyArray<{
  title: string;
  subtitle: string;
  category: PoetryCategory;
  dynasty: string;
  author: string;
  content: string;
  highlight: string;
  notes: string;
  tags: string;
  layout: PoetryLayout;
}> = [
  {
    title: "定风波·莫听穿林打叶声",
    subtitle: "三月七日，沙湖道中遇雨，雨具先去，同行皆狼狈，余独不觉。已而遂晴，故作此词。",
    category: "ci",
    dynasty: "宋",
    author: "苏轼",
    content: [
      "莫听穿林打叶声，何妨吟啸且徐行。",
      "竹杖芒鞋轻胜马，谁怕？一蓑烟雨任平生。",
      "",
      "料峭春风吹酒醒，微冷，山头斜照却相迎。",
      "回首向来萧瑟处，归去，也无风雨也无晴。",
    ].join("\n"),
    highlight: "竹杖芒鞋轻胜马，谁怕？一蓑烟雨任平生。",
    notes: "东坡贬谪黄州第三年所作。由一场猝不及防的春雨写开，从「莫听」「何妨」「谁怕」到末句「也无风雨也无晴」，把人生顺逆化作澄明心境，是宋词中最具旷达气象的名篇。",
    tags: "旷达, 东坡, 烟雨, 人生",
    layout: "vertical",
  },
  {
    title: "将进酒",
    subtitle: "",
    category: "shi",
    dynasty: "唐",
    author: "李白",
    content: [
      "君不见黄河之水天上来，奔流到海不复回。",
      "君不见高堂明镜悲白发，朝如青丝暮成雪。",
      "人生得意须尽欢，莫使金樽空对月。",
      "天生我材必有用，千金散尽还复来。",
      "烹羊宰牛且为乐，会须一饮三百杯。",
      "",
      "岑夫子，丹丘生，将进酒，杯莫停。",
      "与君歌一曲，请君为我倾耳听。",
      "钟鼓馔玉不足贵，但愿长醉不愿醒。",
      "古来圣贤皆寂寞，惟有饮者留其名。",
      "陈王昔时宴平乐，斗酒十千恣欢谑。",
      "主人何为言少钱，径须沽取对君酌。",
      "五花马、千金裘，呼儿将出换美酒，与尔同销万古愁。",
    ].join("\n"),
    highlight: "天生我材必有用，千金散尽还复来。",
    notes: "全篇气势如黄河奔泻，由悲入狂、由狂入豪，跌宕纵横。既见盛唐气象的昂扬自信，亦藏怀才不遇的深沉块垒。",
    tags: "盛唐, 豪放, 乐府, 饮酒",
    layout: "horizontal",
  },
  {
    title: "前赤壁赋",
    subtitle: "",
    category: "fu",
    dynasty: "宋",
    author: "苏轼",
    content: [
      "壬戌之秋，七月既望，苏子与客泛舟游于赤壁之下。清风徐来，水波不兴。举酒属客，诵明月之诗，歌窈窕之章。少焉，月出于东山之上，徘徊于斗牛之间。白露横江，水光接天。纵一苇之所如，凌万顷之茫然。浩浩乎如冯虚御风，而不知其所止；飘飘乎如遗世独立，羽化而登仙。",
      "",
      "于是饮酒乐甚，扣舷而歌之。歌曰：“桂棹兮兰桨，击空明兮溯流光。渺渺兮予怀，望美人兮天一方。”客有吹洞箫者，倚歌而和之。其声呜呜然，如怨如慕，如泣如诉，余音袅袅，不绝如缕。舞幽壑之潜蛟，泣孤舟之嫠妇。",
      "",
      "苏子愀然，正襟危坐而问客曰：“何为其然也？”客曰：“‘月明星稀，乌鹊南飞’，此非曹孟德之诗乎？西望夏口，东望武昌，山川相缪，郁乎苍苍，此非孟德之困于周郎者乎？方其破荆州，下江陵，顺流而东也，舳舻千里，旌旗蔽空，酾酒临江，横槊赋诗，固一世之雄也，而今安在哉？况吾与子渔樵于江渚之上，侣鱼虾而友麋鹿，驾一叶之扁舟，举匏樽以相属。寄蜉蝣于天地，渺沧海之一粟。哀吾生之须臾，羡长江之无穷。挟飞仙以遨游，抱明月而长终。知不可乎骤得，托遗响于悲风。”",
      "",
      "苏子曰：“客亦知夫水与月乎？逝者如斯，而未尝往也；盈虚者如彼，而卒莫消长也。盖将自其变者而观之，则天地曾不能以一瞬；自其不变者而观之，则物与我皆无尽也，而又何羡乎！且夫天地之间，物各有主，苟非吾之所有，虽一毫而莫取。惟江上之清风，与山间之明月，耳得之而为声，目遇之而成色，取之无禁，用之不竭，是造物者之无尽藏也，而吾与子之所共适。”",
      "",
      "客喜而笑，洗盏更酌。肴核既尽，杯盘狼籍。相与枕藉乎舟中，不知东方之既白。",
    ].join("\n"),
    highlight: "惟江上之清风，与山间之明月，耳得之而为声，目遇之而成色。",
    notes: "以主客问答演哲学玄理：从「变」与「不变」参透宇宙永恒，将天地清风明月视作造物无尽藏，格局超然物外。",
    tags: "赤壁, 清风明月, 哲理, 宋赋",
    layout: "horizontal",
  },
  {
    title: "兰亭集序",
    subtitle: "",
    category: "wen",
    dynasty: "魏晋",
    author: "王羲之",
    content: [
      "永和九年，岁在癸丑，暮春之初，会于会稽山阴之兰亭，修禊事也。群贤毕至，少长咸集。此地有崇山峻岭，茂林修竹，又有清流激湍，映带左右，引以为流觞曲水，列坐其次。虽无丝竹管弦之盛，一觞一咏，亦足以畅叙幽情。",
      "",
      "是日也，天朗气清，惠风和畅。仰观宇宙之大，俯察品类之盛，所以游目骋怀，足以极视听之娱，信可乐也。",
      "",
      "夫人之相与，俯仰一世。或取诸怀抱，悟言一室之内；或因寄所托，放浪形骸之外。虽趣舍万殊，静躁不同，当其欣于所遇，暂得于己，快然自足，不知老之将至；及其所之既倦，情随事迁，感慨系之矣。向之所欣，俯仰之间，已为陈迹，犹不能不以之兴怀，况修短随化，终期于尽！古人云：“死生亦大矣。”岂不痛哉！",
      "",
      "每览昔人兴感之由，若合一契，未尝不临文嗟悼，不能喻之于怀。固知一死生为虚诞，齐彭殇为妄作。后之视今，亦犹今之视昔，悲夫！故列叙时人，录其所述，虽世殊事异，所以兴怀，其致一也。后之览者，亦将有感于斯文。",
    ].join("\n"),
    highlight: "仰观宇宙之大，俯察品类之盛，所以游目骋怀，足以极视听之娱。",
    notes: "既是天下第一行书，亦是魏晋风度的至高写照。文字如清泉流玉，由雅集之乐转入生死之叹，沉静深远。",
    tags: "魏晋风度, 雅集, 书法, 山水",
    layout: "horizontal",
  },
  {
    title: "天净沙·秋思",
    subtitle: "",
    category: "qu",
    dynasty: "元",
    author: "马致远",
    content: [
      "枯藤老树昏鸦，",
      "小桥流水人家，",
      "古道西风瘦马。",
      "夕阳西下，",
      "断肠人在天涯。",
    ].join("\n"),
    highlight: "枯藤老树昏鸦，小桥流水人家，古道西风瘦马。",
    notes: "短短二十八字，纯以九组意象白描勾勒深秋羁旅画卷，无一字言愁而秋思弥漫，被誉为「秋思之祖」。",
    tags: "秋思, 小令, 意象, 羁旅",
    layout: "vertical",
  },
  {
    title: "洛神赋",
    subtitle: "黄初三年，余朝京师，还济洛川。古人有言，斯水之神，名曰宓妃。感宋玉对楚王神女之事，遂作斯赋。其辞曰：",
    category: "fu",
    dynasty: "魏晋",
    author: "曹植",
    content: [
      "余从京域，言归东藩，背伊阙，越轘辕，经通谷，陵景山。日既西倾，车殆马烦。尔乃税驾乎蘅皋，秣驷乎芝田，容与乎阳林，流眄乎洛川。于是精移神骇，忽焉思散。俯则未察，仰以殊观。睹一丽人，于岩之畔。乃援御者而告之曰：“尔有觌于彼者乎？彼何人斯，若此之艳也！”御者对曰：“臣闻河洛之神，名曰宓妃。然则君王所见，无乃是乎？其状若何，臣愿闻之。”",
      "",
      "余告之曰：“其形也，翩若惊鸿，婉若游龙。荣曜秋菊，华茂春松。髣髴兮若轻云之蔽月，飘飖兮若流风之回雪。远而望之，皎若太阳升朝霞；迫而察之，灼若芙蕖出渌波。秾纤得衷，修短合度。肩若削成，腰如约素。延颈秀项，皓质呈露。芳泽无加，铅华弗御。云髻峨峨，修眉联娟。丹唇外朗，皓齿内鲜，明眸善睐，靥辅承权。瑰姿艳逸，仪静体闲。柔情绰态，媚于语言。奇服旷世，骨像应图。披罗衣之璀粲兮，珥瑶碧之华琚。戴金翠之首饰，缀明珠以耀躯。践远游之文履，曳雾绡之轻裾。微幽兰之芳蔼兮，步踟蹰于山隅。",
      "",
      "于是忽焉纵体，以遨以嬉。左倚采旄，右荫桂旗。攘皓腕于神浒兮，采湍濑之玄芝。余情悦其淑美兮，心振荡而不怡。无良媒以接欢兮，托微波而通辞。愿诚素之先达兮，解玉佩以要之。嗟佳人之信修兮，羌习礼而明诗。抗琼珶以和予兮，指潜渊而为期。执眷眷之款实兮，惧斯灵之我欺。感交甫之弃言兮，怅犹豫而狐疑。收和颜而静志兮，申礼防以自持。",
      "",
      "于是洛灵感焉，徙倚彷徨，神光离合，乍阴乍阳。竦轻躯以鹤立，若将飞而未翔。践椒涂之郁烈，步蘅薄而流芳。超长吟以永慕兮，声哀厉而弥长。尔乃众灵杂沓，命俦啸侣，或戏清流，或翔神渚，或采明珠，或拾翠羽。从南湘之二妃，携汉滨之游女。叹匏瓜之无匹兮，咏牵牛之独处。扬轻袿之猗靡兮，翳修袖以延伫。体迅飞凫，飘忽若神，凌波微步，罗袜生尘。动无常则，若危若安。进止难期，若往若还。转眄流精，光润玉颜。含辞未吐，气若幽兰。华容婀娜，令我忘餐。",
      "",
      "于是屏翳收风，川后静波。冯夷鸣鼓，女娲清歌。腾文鱼以警乘，鸣玉鸾以偕逝。六龙俨其齐首，载云车之容裔，鲸鲵踊而夹毂，水禽翔而为卫。于是越北沚，过南冈，纡素领，回清扬，动朱唇以徐言，陈交接之大纲。恨人神之道殊兮，怨盛年之莫当。抗罗袂以掩涕兮，泪流襟之浪浪。悼良会之永绝兮，哀一逝而异乡。无微情以效爱兮，献江南之明珰。虽潜处于太阳，长寄心于君王。忽不悟其所舍，怅神宵而蔽光。",
      "",
      "于是背下陵高，足往神留，遗情想像，顾望怀愁。冀灵体之复形，御轻舟而上溯。浮长川而忘反，思绵绵而增慕。夜耿耿而不寐，沾繁霜而至曙。命仆夫而就驾，吾将归乎东路。揽騑辔以抗策，怅盘桓而不能去。”",
    ].join("\n"),
    highlight: "翩若惊鸿，婉若游龙。髣髴兮若轻云之蔽月，飘飖兮若流风之回雪。",
    notes: "建安辞赋的极致华章。全篇以洛水邂逅宓妃为托，辞采秾丽清逸，声韵流转如玉，既写绝世神姿，亦寄人神殊途、盛年难遇之深怅。",
    tags: "辞赋, 建安风骨, 洛水, 绝美辞章",
    layout: "horizontal",
  },
  {
    title: "滕王阁序",
    subtitle: "",
    category: "wen",
    dynasty: "唐",
    author: "王勃",
    content: [
      "豫章故郡，洪都新府。星分翼轸，地接衡庐。襟三江而带五湖，控蛮荆而引瓯越。物华天宝，龙光射牛斗之墟；人杰地灵，徐孺下陈蕃之榻。雄州雾列，俊采星驰。台隍枕夷夏之交，宾主尽东南之美。都督阎公之雅望，棨戟遥临；宇文新州之懿范，襜帷暂驻。十旬休假，胜友如云；千里逢迎，高朋满座。腾蛟起凤，孟学士之词宗；紫电青霜，王将军之武库。家君作宰，路出名区；童子何知，躬逢胜饯。",
      "",
      "时维九月，序属三秋。潦水尽而寒潭清，烟光凝而暮山紫。俨骖騑于上路，访风景于崇阿；临帝子之长洲，得天人之旧馆。层峦耸翠，上出重霄；飞阁流丹，下临无地。鹤汀凫渚，穷岛屿之萦回；桂殿兰宫，即冈峦之体势。",
      "",
      "披绣闼，俯雕甍，山原旷其盈视，川泽纡其骇瞩。闾阎扑地，钟鸣鼎食之家；舸舰弥津，青雀黄龙之舳。云销雨霁，彩彻区明。落霞与孤鹜齐飞，秋水共长天一色。渔舟唱晚，响穷彭蠡之滨；雁阵惊寒，声断衡阳之浦。",
      "",
      "遥襟甫畅，逸兴遄飞。爽籁发而清风生，纤歌凝而白云遏。睢园绿竹，气凌彭泽之樽；邺水朱华，光照临川之笔。四美具，二难并。穷睇眄于中天，极娱游于暇日。天高地迥，觉宇宙之无穷；兴尽悲来，识盈虚之有数。望长安于日下，目吴会于云间。地势极而南溟深，天柱高而北辰远。关山难越，谁悲失路之人？萍水相逢，尽是他乡之客。怀帝阍而不见，奉宣室以何年？",
      "",
      "嗟乎！时运不齐，命途多舛。冯唐易老，李广难封。屈贾谊于长沙，非无圣主；窜梁鸿于海曲，岂乏明时？所赖君子见机，达人知命。老当益壮，宁移白首之心？穷且益坚，不坠青云之志。酌贪泉而觉爽，处涸辙以犹欢。北海虽赊，扶摇可接；东隅已逝，桑榆非晚。孟尝高洁，空余报国之情；阮籍猖狂，岂效穷途之哭！",
      "",
      "勃，三尺微命，一介书生。无路请缨，等终军之弱冠；有怀投笔，慕宗悫之长风。舍簪笏于百龄，奉晨昏于万里。非谢家之宝树，接孟氏之芳邻。他日趋庭，叨陪鲤对；今兹捧袂，喜托龙门。杨意不逢，抚凌云而自惜；钟期既遇，奏流水以何惭？",
      "",
      "呜呼！胜地不常，盛筵难再；兰亭已矣，梓泽丘墟。临别赠言，幸承恩于伟饯；登高作赋，是所望于群公。敢竭鄙怀，恭疏短引；一言均赋，四韵俱成。请洒潘江，各倾陆海云尔：",
      "",
      "滕王高阁临江渚，佩玉鸣鸾罢歌舞。画栋朝飞南浦云，珠帘暮卷西山雨。闲云潭影日悠悠，物换星移几度秋。阁中帝子今何在？槛外长江空自流。",
    ].join("\n"),
    highlight: "落霞与孤鹜齐飞，秋水共长天一色。",
    notes: "初唐骈文千古绝唱。王勃少年挥毫，由洪都盛景写到秋水长天，再转入「穷且益坚，不坠青云之志」的孤愤与豪情，声律铿锵、气象万千。",
    tags: "初唐, 骈文, 秋景, 青云之志",
    layout: "horizontal",
  },
  {
    title: "项脊轩志",
    subtitle: "",
    category: "wen",
    dynasty: "明",
    author: "归有光",
    content: [
      "项脊轩，旧南阁子也。室仅方丈，可容一人居。百年老屋，尘泥渗漉，雨泽下注；每移案，顾视无可置者。又北向，不能得日，日过午已昏。余稍为修葺，使不上漏。前辟四窗，垣墙周庭，以当南日，日影反照，室始洞然。又杂植兰桂竹木于庭，旧时栏楯，亦遂增胜。借书满架，偃仰啸歌，冥然兀坐，万籁有声；而庭阶寂寂，小鸟时来啄食，人至不去。三五之夜，明月半墙，桂影斑驳，风移影动，珊珊可爱。",
      "",
      "然余居于此，多可喜，亦多可悲。先是，庭中通南北为一。迨诸父异爨，内外多置小门墙，往往而是。东犬西吠，客逾庖而宴，鸡栖于厅。庭中始为篱，已为墙，凡再变矣。家有老妪，尝居于此。妪，先大母婢也，乳二世，先妣抚之甚厚。室西连于中闺，先妣尝一至。妪每谓余曰：“某所，而母立于兹。”妪又曰：“汝姊在吾怀，呱呱而泣；娘以指叩门扉曰：‘儿寒乎？欲食乎？’吾从板外相为应答。”语未毕，余泣，妪亦泣。余自束发读书轩中，一日，大母过余曰：“吾儿，久不见若影，何竟日默默在此，大类女郎也？”比去，以手阖门，自语曰：“吾家读书久不效，儿之成，则可待乎！”顷之，持一象笏至，曰：“此吾祖太常公宣德间执此以朝，他日汝当用之！”瞻顾遗迹，如在昨日，令人长号不自禁。",
      "",
      "轩东故尝为厨，人往，从轩前过。余扃牖而居，久之，能以足音辨人。轩凡四遭火，得不焚，殆有神护者。",
      "",
      "项脊生曰：“蜀清守丹穴，利甲天下，其后秦皇帝筑女怀清台；刘玄德与曹操争天下，诸葛孔明起陇中。方二人之昧昧于一隅也，世何足以知之？余区区处败屋中，方扬眉瞬目，谓有奇景。人知之者，其谓与坎井之蛙何异？”",
      "",
      "余既为此志，后五年，吾妻来归，时至轩中，从余问古事，或凭几学书。吾妻归宁，述诸小妹语曰：“闻姊家有阁子，且何谓阁子也？”其后六年，吾妻死，室坏不修。其后二年，余久卧病无聊，乃使人复葺南阁子，其制稍异于前。然自后余多在外，不常居。",
      "",
      "庭有枇杷树，吾妻死之年所手植也，今已亭亭如盖矣。",
    ].join("\n"),
    highlight: "庭有枇杷树，吾妻死之年所手植也，今已亭亭如盖矣。",
    notes: "以百年老屋一室贯串三代家事悲欢：前期写修葺小轩、明月桂影之清趣，继写母爱与祖母期许之深悲，末以一句「庭有枇杷树」收束，无一字言哀而令人潸然。",
    tags: "明代散文, 书房, 怀人, 枇杷树",
    layout: "horizontal",
  },
];
