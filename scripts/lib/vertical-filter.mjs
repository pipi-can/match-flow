/**
 * 岗位垂直度校验：以 JD 正文为准，剔除方向漂移岗位
 */
const GARBAGE_TITLE =
  /^(登录|首页|招聘系统|校园招聘|智联|人才富滇|企业简介|加入我们|基恩士有着|校园招聘$|human\s*reso|校招流程|华勤招聘|价格咨询|小马智行$|27届校招$|^\d+届校招$|^\d+届秋招$|^\d+届$|技术支持工程师$|研发项目与科创|founder|words|领英专访|公司介绍|集团简介)|^[\s·\-—]*$|招聘系统--首页|满意度调研|研究所$|研究院$/i;

const VERTICAL_CONFIG = {
  图像测试: {
    category: "测试",
    categoryRe: /测试|qa|质量|评测|验证|测开|检验|效果测试|系统验证|功能验证/i,
    /** 高权重：影像测试核心词（须出现在 JD 职责句） */
    imageDomainRe:
      /图像质量|画质评测|画质测试|影像效果|影像.*测试|图像.*测试|效果测试|相机.*测试|isp.*测试|拍照.*测试|imatest|\biq\b|图卡|dxo|主观测试|客观测试|画质标准|影像评测|camera.*test|pipeline.*测试|模组.*测试|sensor.*验证|白平衡.*标定|色彩还原.*测试|解析力|信噪比|噪点|眩光|紫边|shading|固件iq|影像调试.*测试|协助.*测试环境|cv.*测试|计算机视觉.*测试|视觉算法.*测试|算法.*测试/i,
    /** 中权重：影像领域词（须搭配测试职责） */
    weakImageRe: /图像|影像|相机|isp|画质|拍照|camera|模组|cmos|sensor|光学|色彩/i,
    testDutyRe: /测试|qa|质量|评测|验证|测开|检验|bug|测试用例|测试报告|测试环境|功能测试|系统验证|效果测试/i,
    /** 反向/漂移：设计、算法研发、编解码、门户噪声等 */
    contextTrapRe:
      /视觉设计|视觉产出|视觉风格|视觉传达|视觉内容|视觉包装|视觉渲染|视频编解码|短视频运营|短视频内容|视频制作|视频广告|买量创意|3d渲染|效果图渲染|美术设计|图像资产|comfyui|创意策划|雇主品牌|法规标准|激光设备|光路调试|振镜|编解码|h\.264|h\.265|rtos|嵌入式.*开发|算法开发|算法研发|模型训练|深度学习|三维重建|halcon|opencv.*开发|缺陷检测算法|机器视觉.*开发|方案设计.*集成|3a算法|ae算法|af算法|awb算法|图像工程师(?!.*测试)|视觉算法(?!.*测试)|ai算法工程师|多模态|llm|agent|rag|视频面试|skip to content|投递须知|招聘系统|电机测试|储能|变流器|传感器芯片|sensor.*工艺|sensor.*可靠性|led显示|实训讲师|cicd|售前技术支持|无人装载|pack线|视觉焊接|视觉方案评估|操作视频|无忧工作网|版权所有|教学大纲|广告投放|投放增长|增长专员|meta.*google|tiktok|素材脚本|测试方案生成|智能空间|语音助手|蓝牙\/wifi/i,
    devTitleRe:
      /算法工程师(?!.*测试)|图像工程师(?!.*测试)|视觉算法(?!.*测试)|ai工程师|光学系统|光学工程师|嵌入式|设备软件|硬件工程师|渲染|设计师|美术|运营|法规|自动化工程师(?!.*测试)|软件开发岗|技术支持(?!.*测试)|数采|标定方案|工业设计|党群|营销|电竞|直转播|储能|pack线|买量|广告创意|短视频岗|视频设计|美学色彩|雇主品牌|英雄联盟|cicd|实训讲师|研发技术工程师|视觉实习生|传感器测试|投放增长|增长专员|^[\d届校招\-—]*测试工程师(?!.*(?:影像|图像|画质|iq|cv|camera|isp|效果))|测试实习生(?!.*(?:影像|图像|画质|iq|cv))|评测系统开发|有限公司$|科技有限公司$|智能空间/i,
    titleGoodRe:
      /(?:影像|图像|画质|iq|camera|isp|效果).*(?:测试|评测|验证)|(?:测试|评测|验证|测开).*(?:影像|图像|画质|iq|camera|isp|效果)|影像效果测试|图像测试|imatest|影像调试|图像调试|cv.*测试|算法测试工程师/i,
    reverseRe:
      /硬件电路|射频|\bpcb\b|机械结构|产线良率|固件开发|驱动开发|嵌入式底层|wifi\/蓝牙|蓝牙模块|传感器驱动|硬件兼容|电路测试|射频性能|可靠性测试(?!.*影像)|中试测试|车联网安全|结构测试|机电测试|fpga测试(?!.*图像)|芯片测试(?!.*图像)/i,
    jdMinLen: 50,
  },
  嵌入式开发: {
    category: "开发",
    categoryRe: /嵌入式|linux|c\+\+|c\/c\+\+|固件|驱动|bsp|rtos|mcu|arm|fpga|上位机|软件工程师|开发工程师/i,
    imageDomainRe: /嵌入式|linux|固件|驱动|bsp|rtos|mcu|arm|c\+\+|ethercat|can总线|spi|i2c|uart|qt|内核|soc/i,
    weakImageRe: /软件设计|模块开发|系统编程|通信协议/i,
    testDutyRe: /开发|设计|编程/i,
    contextTrapRe: /纯测试|qa工程师|软件测试(?!.*嵌入式)|销售|产品经理|java后端|前端开发|数据分析/i,
    devTitleRe: /测试工程师(?!.*嵌入式)|软件测试|qa工程师|产品经理|销售/i,
    titleGoodRe: /嵌入式|linux|固件|驱动|bsp|rtos|mcu|arm|c\+\+|fpga/i,
    reverseRe: /纯测试|qa工程师|软件测试(?!.*嵌入式)|销售|产品经理/i,
  },
  推荐算法: {
    category: "算法",
    categoryRe: /算法|机器学习|深度学习|人工智能|ai|推荐|nlp|cv/i,
    imageDomainRe: /推荐系统|ctr|召回|排序|用户画像|搜广推|机器学习|深度学习|模型训练|pytorch|tensorflow/i,
    weakImageRe: /数据分析|特征工程|ab test/i,
    testDutyRe: /算法|模型|训练|研发/i,
    contextTrapRe: /纯测试|硬件|嵌入式|前端开发|产品经理/i,
    devTitleRe: /测试工程师|硬件工程师|嵌入式/i,
    titleGoodRe: /算法|机器学习|深度学习|推荐|ai/i,
    reverseRe: /纯测试|硬件|嵌入式|前端开发|产品经理/i,
  },
  后端开发: {
    category: "开发",
    categoryRe: /后端|服务端|后台|server|java|go开发|c\+\+开发|rust|微服务|开发工程师/i,
    imageDomainRe: /后端|服务端|微服务|api|分布式|mysql|redis|kafka|spring|go语言|高并发/i,
    weakImageRe: /数据库|中间件|架构/i,
    testDutyRe: /开发|设计|编程/i,
    contextTrapRe: /纯测试|qa|前端|嵌入式|硬件|产品经理|销售/i,
    devTitleRe: /测试工程师|嵌入式|前端工程师|产品经理/i,
    titleGoodRe: /后端|服务端|java|go开发|微服务/i,
    reverseRe: /纯测试|qa|前端|嵌入式|硬件|产品经理|销售/i,
  },
  软件测试: {
    category: "测试",
    categoryRe: /测试|qa|质量|评测|验证|测开/i,
    imageDomainRe: /测试工程师|测试开发|自动化测试|功能测试|性能测试|软件测试|qa/i,
    weakImageRe: /测试用例|测试报告|bug|质量保障/i,
    testDutyRe: /测试|qa|质量|验证/i,
    contextTrapRe: /纯销售|产品经理|java开发工程师|后端开发(?!.*测试)|算法工程师(?!.*测试)/i,
    devTitleRe: /java开发|后端开发(?!.*测试)|算法工程师(?!.*测试)|产品经理|销售/i,
    titleGoodRe: /测试|qa|测开|验证/i,
    reverseRe: /纯销售|产品经理|java开发工程师|后端开发(?!.*测试)|算法工程师(?!.*测试)/i,
  },
};

function countRe(text, re) {
  if (!re || !text) return 0;
  return (text.match(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g")) ?? []).length;
}

function findEvidence(jd, re) {
  const parts = jd.split(/[。；\n]/).map((s) => s.trim()).filter((s) => s.length > 8);
  for (const p of parts) {
    if (re.test(p)) return p.slice(0, 120);
  }
  return "";
}

/** 清洗 JD：去 HTML 标签与实体 */
export function normalizeJd(text) {
  return (text ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#8211;|&amp;|&lt;|&gt;|&quot;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** 门户页/无效 JD */
function isGarbageJd(jd, title) {
  const minLen = 25;
  if (!jd || jd.length < minLen) return "JD 过短或为空";
  const compact = jd.replace(/\s/g, "");
  if (compact.length < 30) return "JD 有效内容不足";
  if (/skip to content|满意度调研|投递须知|招聘系统--首页|welcome.*campus|点击进入/i.test(jd)) {
    return "门户/流程页 HTML，非岗位 JD";
  }
  if (/价格咨询|基恩士中国官方|t0492655/i.test(`${title} ${jd}`)) return "产品页/价格页，非招聘 JD";
  if (/算法的——如端到端|感知算法|行为预测/i.test(jd) && jd.length < 200) return "公司介绍页，非具体 JD";
  if (/无忧工作网|版权所有|-->|\t\t\t|KEYENCE|热门关键词|请输入您要查找|员工风采|企业简介|最新招聘/i.test(jd) && jd.length < 400) {
    return "门户 HTML 噪声，非岗位 JD";
  }
  if (/有限公司|科技$/.test(title.trim()) && title.length > 10) return "公司名标题，非具体岗位";
  if (/founder|words|专访|领英|关于我们|集团简介|企业文化|领导发言|员工风采/i.test(`${title} ${jd}`)) {
    return "宣传/新闻页，非具体招聘岗位";
  }
  if (/^[\u4e00-\u9fa5a-zA-Z0-9（）()\-]{2,12}$/.test(title.trim()) && title === title.trim() && !/工程师|开发|软件|算法|设计|测试|实习/i.test(title)) {
    return "标题疑似公司/品牌名，非具体岗位";
  }
  if (/研究所|研究院/.test(title) && !/工程师|开发|软件|算法|设计/i.test(title)) {
    return "机构名标题，非具体岗位";
  }
  return null;
}

function isGarbageTitle(title) {
  if (!title || title.length < 4) return true;
  if (GARBAGE_TITLE.test(title)) return true;
  if (/^[\d届校招秋招正式批\s\-—【】]+$/i.test(title)) return true;
  if (/有限公司$|科技有限公司$|研究所$/.test(title.trim())) return true;
  if (/founder|words|专访|领英|新闻|关于我们|公司介绍|员工风采|计划专员|储干/i.test(title)) return true;
  if (/^中国电子科技|^\S+研究所$/.test(title.trim()) && !/工程师|开发/i.test(title)) return true;
  if (title.length <= 8 && /校招|秋招|招聘/.test(title) && !/工程师|测试|开发|算法|设计/i.test(title)) return true;
  return false;
}

/** 嵌入式 Linux 应用：职责句列表（过滤噪声） */
function dutySentences(jd) {
  return jd
    .split(/[。；\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8 && !/^[\d、\.]+\s*$/.test(s));
}

/** 嵌入式开发严格垂直度（宋灿画像：Linux 应用/C++/工业协议/Qt） */
function scoreEmbeddedDev(_job, title, jd) {
  const dutyLines = dutySentences(jd);
  const head = dutyLines.slice(0, 5).join("\n");
  const blob = `${title}\n${jd}`;

  const titleBlockRe =
    /硬件工程师|硬件开发|单板硬件|layout|射频工程师|游戏引擎|游戏服务器|游戏c\+\+|服务端开发工程师|算法工程师|ai算法|图像工程师|具身.*算法|大模型|数字验证|tap\s*out|tape\s*out|\buvm\b|产品管理|产品经理|管培|营销|公关|数据分析|质量储干|仪表储干|流媒体工程师|运维工程师|运维值班|信息安全工程师|founder|words|专访|领英|研究所$|研究院$|计划专员|员工风采|设备工程师|仿真工程师|振动|java开发|后端开发|电气工程师|电气研发|自控仪表|平台架构|it工程师|项目经理|项目管理|sdk开发|agent产品/i;
  const titleGoodRe =
    /嵌入式软件|嵌入式开发|嵌入式工程师|linux.*c\+\+|c\+\+.*嵌入式|嵌入式方向|bms软件|arm软件|固件|bsp|驱动开发|存储驱动|上位机|soc.*驱动|linux.*开发|嵌入式控制|物联网.*软件/i;

  const titleGood = titleGoodRe.test(title);

  if (titleBlockRe.test(title) && !titleGood) {
    return {
      filtered: true,
      vertical_score: 15,
      vertical_level: "不垂直",
      discard_reason: `大类否决：岗位「${title}」属硬件/游戏/算法/IC验证/产品运营类，非嵌入式 Linux 应用`,
      evidence: title,
      direction_tag: null,
    };
  }

  const reverseRe =
    /游戏服务端|游戏服务器|游戏引擎|游戏逻辑|\bmmo\b|帧同步|unity|unreal|platform\s*sdk|平台\s*sdk|游戏.*sdk|tuyoo|模型训练|深度学习|\bcnn\b|transformer|论文发表|顶会|pytorch|tensorflow|3a算法|图像算法|目标检测|语义分割|\bpcb\b|layout|射频|硬件电路|示波器|\bemc\b|器件选型|单板硬件|硬件开发(?!.*嵌入式软件)|数字验证|tape\s*out|tap\s*out|\buvm\b|fpga原型|芯片前端|渗透测试|安全攻防|漏洞挖掘|等保|合规审计|金融产品|财富管理|\bprd\b|需求调研|用户运营|营销策划|产品管理|管培生|服务营销|公关|数据分析|供应链方向|流媒体|cdn|高并发.*后端|微服务架构|kubernetes|\bk8s\b|java程序|java研发|\bjava开发|spring框架|mybatis|产销协同|生产计划|计划排程|erp.*计划|社交项目.*java|海外业务.*java|it生产系统|mes.*运维|7\s*\*\s*24.*运维|轮班值守/i;

  const reverseHead = countRe(head, reverseRe);
  const reverseAll = countRe(jd, reverseRe);
  if (reverseHead >= 1 || reverseAll >= 2) {
    return {
      filtered: true,
      vertical_score: 20,
      vertical_level: "不垂直",
      discard_reason: `反向信号：JD 核心为游戏/算法/硬件/IC验证/金融运营（职责前段命中${reverseHead}，全文${reverseAll}）`,
      evidence: findEvidence(head || jd, reverseRe),
      direction_tag: null,
    };
  }

  const anchorHighRe =
    /嵌入式\s*(?:linux|android|rtos|系统|平台|软件|应用|开发)|linux\s*(?:系统|应用|平台|环境).*(?:开发|编程|软件)|(?:ethercat|can总线|canopen|modbus|rs485|spi|i2c|uart).*(?:开发|调试|协议|通信|栈)|(?:arm|mcu|dsp|imx|soc|bsp|rtos|freertos|zephyr).*(?:软件|开发|应用|驱动|移植)|(?:物联网|iot|工业控制|运动控制|机器人控制|伺服|plc).*(?:软件|开发|系统|终端|设备)|(?:qt|qml).*(?:工业|上位机|调试|人机|界面|客户端|软件)|上位机.*(?:开发|软件)|scada.*(?:开发|软件)|mes.*(?:开发|软件|平台)|边缘计算.*(?:软件|开发)|终端软件|设备端.*(?:软件|开发)|ffmpeg|gstreamer|嵌入式.*编解码|bms.*软件|存储驱动|固件开发|bootloader|linux\s*驱动|内核模块|系统编程|socket|epoll|进程线程/i;

  const anchorLowRe = /c\+\+|c\/c\+\+|linux|嵌入式|驱动|固件|通信协议|软件工程师|模块开发/i;

  const anchorHigh = countRe(jd, anchorHighRe);
  const anchorLow = countRe(jd, anchorLowRe);
  const anchorHead = countRe(head, anchorHighRe);

  if (anchorHigh === 0 && anchorHead === 0) {
    if (!titleGood) {
      return {
        filtered: true,
        vertical_score: 45,
        vertical_level: "不垂直",
        discard_reason: "正向锚定不足：JD 无嵌入式 Linux/工业协议/ARM 设备软件/Qt 上位机等核心场景",
        evidence: findEvidence(jd, anchorLowRe) || jd.slice(0, 100),
        direction_tag: null,
      };
    }
    if (anchorLow < 2) {
      return {
        filtered: true,
        vertical_score: 50,
        vertical_level: "不垂直",
        discard_reason: "仅有 C++/Linux 泛词，缺少嵌入式/工业/设备软件场景描述",
        evidence: title,
        direction_tag: null,
      };
    }
  }

  // 标题迷惑：泛称软件工程师但 JD 无嵌入式锚定
  if (/^软件工程师|软件开发岗|系统开发/i.test(title) && !titleGood && anchorHigh === 0) {
    return {
      filtered: true,
      vertical_score: 48,
      vertical_level: "不垂直",
      discard_reason: "岗位名称泛化：软件工程师但 JD 未体现嵌入式/工业软件场景",
      evidence: findEvidence(jd, anchorLowRe) || title,
      direction_tag: null,
    };
  }

  // 开发画像：排除以测试/QA 为主职责的岗位（含「嵌入式软件测试」）
  const isPrimaryTestRole =
    /测试工程师|软件测试|硬件测试|测试岗|质量工程师|qa工程师|验证工程师|测开工程师|测试开发/i.test(title) &&
    !/(?:嵌入式|linux|c\+\+).*开发工程师|开发工程师.*(?:嵌入式|linux)/i.test(title);
  if (isPrimaryTestRole) {
    return {
      filtered: true,
      vertical_score: 35,
      vertical_level: "不垂直",
      discard_reason: `职责漂移：岗位「${title}」以测试/QA 为主，非嵌入式 Linux 应用开发`,
      evidence: findEvidence(jd, /测试|验证|qa/i) || title,
      direction_tag: null,
    };
  }

  // 纯测试岗：无嵌入式测试对象则拦截（遗留兜底）
  if (/^测试工程师|软件测试/i.test(title) && !/嵌入式|bms|设备|硬件(?!电路)/i.test(title)) {
    const embedTest = /嵌入式.*测试|设备.*测试|bms.*测试|固件.*测试|驱动.*测试/i.test(jd);
    if (!embedTest) {
      return {
        filtered: true,
        vertical_score: 50,
        vertical_level: "不垂直",
        discard_reason: "测试岗细分漂移：非嵌入式/设备软件测试对象",
        evidence: findEvidence(jd, /测试|验证/i) || title,
        direction_tag: null,
      };
    }
  }

  let score = 60;
  if (anchorHigh >= 3 || (titleGood && anchorHigh >= 2)) score = 96;
  else if (anchorHigh >= 2 || (titleGood && anchorHigh >= 1)) score = 93;
  else if (anchorHigh >= 1 && (anchorHead >= 1 || titleGood)) score = 88;
  else if (titleGood && anchorLow >= 2) score = 78;
  else if (titleGood) score = 72;

  score = Math.min(98, Math.max(0, Math.round(score)));

  if (score < 60) {
    return {
      filtered: true,
      vertical_score: score,
      vertical_level: "不垂直",
      discard_reason: `垂直度 ${score} 分：与嵌入式 Linux 工业软件方向重合不足`,
      evidence: findEvidence(jd, anchorHighRe) || title,
      direction_tag: null,
    };
  }

  let direction_tag = "嵌入式应用";
  if (/驱动|bsp|固件|bootloader|内核|storage|存储/i.test(blob)) direction_tag = "嵌入式驱动";
  else if (/qt|上位机|scada|mes|cam|工业软件/i.test(blob)) direction_tag = "工业软件";
  else if (/物联网|iot|终端|边缘/i.test(blob)) direction_tag = "物联网";

  const level = score >= 90 ? "强垂直" : "弱垂直";
  const evidence = findEvidence(jd, anchorHighRe) || findEvidence(jd, anchorLowRe) || title;
  const match_reason =
    score >= 90
      ? `JD 命中嵌入式/工业软件核心场景（高权重锚定${anchorHigh}处）·${direction_tag}`
      : `与嵌入式 Linux 应用部分重合（锚定${anchorHigh}，辅助${anchorLow}）·${direction_tag}`;

  return {
    filtered: false,
    vertical_score: score,
    vertical_level: level,
    match_reason,
    evidence,
    direction_tag,
    highHits: anchorHigh,
    reverseHits: reverseAll,
  };
}

const CO_TEST_RE = /测试|评测|验证|测开|检验|qa/i;
const CO_IMAGE_RE =
  /图像|影像|相机|isp|画质|拍照|imatest|\biq\b|camera|cmos|影像效果|图像质量|成像|摄像头.*(?:测试|验证|评测|画质|iq|isp)|模组.*(?:测试|验证)|cv|计算机视觉/i;

/** 同句共现：测试职责 + 影像领域词 */
function countCooccurrenceHits(jd, cfg) {
  let count = 0;
  for (const s of jd.split(/[。；\n]/)) {
    if (s.length < 8) continue;
    if (cfg.contextTrapRe.test(s)) continue;
    if (CO_TEST_RE.test(s) && CO_IMAGE_RE.test(s)) count++;
    if (/测试.*(?:cv|计算机视觉|视觉算法|图像分类|目标检测|消图|扩图)/i.test(s)) count++;
  }
  return count;
}

/** 图像测试：「视频」仅在相机/画质/IQ 语境下计分 */
function countImageDomainHits(jd) {
  let hits = countRe(jd, VERTICAL_CONFIG.图像测试.imageDomainRe);
  const sentences = jd.split(/[。；\n]/);
  for (const s of sentences) {
    if (/视频/.test(s) && /画质|相机|影像|拍照|isp|iq|测试|评测|验证/.test(s) && !/编解码|运营|剪辑|广告|短视频|面试|音视频|音视频/.test(s)) {
      hits += 1;
    }
    if (/视觉/.test(s) && /测试|评测|验证|相机|影像|画质|isp|iq|camera/.test(s) && !/设计|产出|风格|传达|包装|渲染|内容制作/.test(s)) {
      hits += 1;
    }
    if (/光学/.test(s) && /相机|影像|画质|isp|cmos|sensor|镜头|模组|测试|评测/.test(s) && !/激光|法规|光路|振镜|制程/.test(s)) {
      hits += 1;
    }
  }
  return hits;
}

/** 从画像推断垂直方向（大类+细分） */
export function deriveVerticalDirection(profile, inbox) {
  const target = `${inbox?.resume?.targetRoles ?? ""} ${profile.targetTokens?.join(" ") ?? ""}`.toLowerCase();
  if (/图像|影像|iq|相机|画质|isp|视觉|imatest|camera/.test(target)) return "图像测试";
  if (/嵌入式|linux|c\+\+|固件|驱动|上位机|ethercat/.test(target)) return "嵌入式开发";
  if (/推荐|搜广推|机器学习|深度学习|算法/.test(target)) return "推荐算法";
  if (/后端|服务端|java|go开发|微服务/.test(target)) return "后端开发";
  if (profile.mainDirection === "测试工程师") return "软件测试";
  if (profile.mainDirection === "嵌入式开发") return "嵌入式开发";
  if (profile.mainDirection === "算法工程师") return "推荐算法";
  if (profile.mainDirection === "后端开发") return "后端开发";
  return profile.mainDirection ?? "软件测试";
}

function scoreImageTest(job, title, jd) {
  const cfg = VERTICAL_CONFIG.图像测试;

  const coHits = countCooccurrenceHits(jd, cfg);
  const imageHits = countImageDomainHits(jd);
  const weakImageHits = countRe(jd, cfg.weakImageRe);
  const testHits = countRe(jd, cfg.testDutyRe);
  const trapHits = countRe(jd, cfg.contextTrapRe);
  const reverseHits = countRe(jd, cfg.reverseRe);
  const titleGood = cfg.titleGoodRe.test(title);
  const titleDev = cfg.devTitleRe.test(title);

  if (titleDev && !titleGood) {
    return {
      filtered: true,
      vertical_score: 20,
      vertical_level: "不垂直",
      discard_reason: `岗位名称偏离：「${title}」非图像/影像测试方向`,
      evidence: title,
    };
  }

  if (trapHits >= 2 && imageHits === 0 && testHits <= 1) {
    return {
      filtered: true,
      vertical_score: 25,
      vertical_level: "不垂直",
      discard_reason: `上下文漂移：JD 命中设计/算法/编解码/门户噪声（${trapHits}处），非图像测试`,
      evidence: findEvidence(jd, cfg.contextTrapRe),
    };
  }

  if (reverseHits >= 2 && imageHits === 0) {
    return {
      filtered: true,
      vertical_score: 20,
      vertical_level: "不垂直",
      discard_reason: `反向信号：JD 核心为硬件/射频/嵌入式测试（${reverseHits}处）`,
      evidence: findEvidence(jd, cfg.reverseRe),
    };
  }

  // 图像测试：JD 必须同时有测试职责 + 影像领域
  if (testHits === 0 && !titleGood) {
    return {
      filtered: true,
      vertical_score: 30,
      vertical_level: "不垂直",
      discard_reason: "大类不符：JD 无测试/评测/验证职责（纯研发或设计岗）",
      evidence: findEvidence(jd, cfg.weakImageRe) || jd.slice(0, 100),
    };
  }

  if (imageHits === 0 && !titleGood) {
    const titleHasImage = /影像|图像|画质|iq|camera|isp|效果测试|影像调试|图像调试/i.test(title);
    if (!titleHasImage) {
      return {
        filtered: true,
        vertical_score: testHits >= 1 ? 55 : 50,
        vertical_level: "不垂直",
        discard_reason:
          testHits >= 1
            ? "细分漂移：属通用软件/平台测试，JD 无图像/相机/ISP/画质/IQ 垂直词"
            : "核心对象缺失：JD 无图像/相机/ISP/画质/IQ 等垂直词",
        evidence: findEvidence(jd, cfg.testDutyRe) || jd.slice(0, 100),
      };
    }
  }

  // 关键：测试词与影像词须在同句共现，或标题已明确影像测试方向
  if (coHits === 0 && !titleGood) {
    return {
      filtered: true,
      vertical_score: 52,
      vertical_level: "不垂直",
      discard_reason: "职责共现不足：JD 中测试与影像/相机/IQ 词未在同一职责句出现",
      evidence: findEvidence(jd, cfg.testDutyRe) || findEvidence(jd, cfg.weakImageRe) || jd.slice(0, 100),
    };
  }

  // 纯研发岗：标题含算法/图像工程师且无测试向职责
  if (/算法工程师|图像工程师|视觉算法|ai工程师/i.test(title) && !/测试|评测|验证|测开/i.test(title)) {
    const devHeavy = countRe(jd, /算法开发|算法研发|3a算法|模型训练|设计.*开发|优化.*调试/i);
    const testLight = countRe(jd, /测试|评测|验证/i);
    if (devHeavy >= 1 && testLight <= 1) {
      return {
        filtered: true,
        vertical_score: 40,
        vertical_level: "不垂直",
        discard_reason: "偏研发：岗位为图像/算法工程师，JD 核心为开发调试而非测试评测",
        evidence: findEvidence(jd, /算法|开发|调试/i),
      };
    }
  }

  let score = 50;
  if (coHits >= 2 && imageHits >= 1) score = 96;
  else if (coHits >= 1 && imageHits >= 1 && testHits >= 2) score = 94;
  else if (coHits >= 1 && (imageHits >= 1 || titleGood)) score = 90;
  else if (titleGood && imageHits >= 1) score = 88;
  else if (titleGood && weakImageHits >= 2) score = 78;
  else if (titleGood && /画质|相机|isp|摄像头|影像|图像/i.test(jd)) score = 72;

  if (titleDev && score >= 90) score = 72;
  if (trapHits >= 1 && imageHits === 0) score -= 15;
  if (reverseHits >= 1) score -= 10;

  score = Math.min(100, Math.max(0, Math.round(score)));

  if (score < 60) {
    return {
      filtered: true,
      vertical_score: score,
      vertical_level: "不垂直",
      discard_reason: `垂直度 ${score} 分：测试大类一致但影像细分重合不足`,
      evidence: findEvidence(jd, cfg.imageDomainRe) || findEvidence(jd, cfg.testDutyRe),
    };
  }

  const level = score >= 90 ? "强垂直" : "弱垂直";
  const evidence = findEvidence(jd, cfg.imageDomainRe) || findEvidence(jd, cfg.testDutyRe) || title;
  const match_reason =
    score >= 90
      ? `JD 含影像测试核心职责（影像词${imageHits}，测试词${testHits}）`
      : `测试大类一致，与影像测试部分重合（影像词${imageHits}，测试词${testHits}）`;

  return { filtered: false, vertical_score: score, vertical_level: level, match_reason, evidence, highHits: imageHits, reverseHits };
}

function scoreGeneric(job, profile, title, jd) {
  const cfg = VERTICAL_CONFIG[profile.verticalDirection] ?? VERTICAL_CONFIG["软件测试"];
  const blob = `${title}\n${jd}`;

  const domainHits = countRe(jd, cfg.imageDomainRe);
  const weakHits = countRe(jd, cfg.weakImageRe);
  const testHits = countRe(jd, cfg.testDutyRe);
  const trapHits = countRe(jd, cfg.contextTrapRe);
  const reverseHits = countRe(jd, cfg.reverseRe);
  const categoryOk = cfg.categoryRe.test(jd) || (cfg.categoryRe.test(title) && domainHits + weakHits > 0);

  if (!categoryOk) {
    return {
      filtered: true,
      vertical_score: 20,
      vertical_level: "不垂直",
      discard_reason: `大类不符：用户方向「${profile.verticalDirection}」要求${cfg.category}类职责`,
      evidence: title,
    };
  }

  if (cfg.devTitleRe?.test(title) && !cfg.titleGoodRe?.test(title) && domainHits === 0) {
    return {
      filtered: true,
      vertical_score: 25,
      vertical_level: "不垂直",
      discard_reason: `岗位名称迷惑：「${title}」与「${profile.verticalDirection}」细分不符`,
      evidence: title,
    };
  }

  let score = 50;
  if (domainHits >= 3) score = 96;
  else if (domainHits === 2) score = 93;
  else if (domainHits === 1) score = 88;
  else if (weakHits >= 2) score = 72;
  else if (weakHits >= 1) score = 62;

  if (reverseHits >= 2 && domainHits === 0) score = Math.max(15, score - 30);
  if (trapHits >= 2) score -= 15;
  score = Math.min(100, Math.max(0, Math.round(score)));

  if (score < 60) {
    return {
      filtered: true,
      vertical_score: score,
      vertical_level: "不垂直",
      discard_reason: `垂直度 ${score} 分：细分与「${profile.verticalDirection}」重合不足`,
      evidence: findEvidence(jd, cfg.imageDomainRe) || jd.slice(0, 100),
    };
  }

  const level = score >= 90 ? "强垂直" : "弱垂直";
  return {
    filtered: false,
    vertical_score: score,
    vertical_level: level,
    match_reason: `JD 与「${profile.verticalDirection}」方向重合（领域词${domainHits}）`,
    evidence: findEvidence(jd, cfg.imageDomainRe) || title,
    highHits: domainHits,
    reverseHits,
  };
}

/**
 * @returns {{ vertical_score: number, vertical_level: string, match_reason: string, discard_reason?: string, evidence?: string, filtered: boolean }}
 */
export function scoreVerticalAlignment(job, profile) {
  const title = (job.title ?? "").replace(/\s*\n?\s*置顶\s*$/i, "").trim();
  const jd = normalizeJd(`${job.duty ?? ""}\n${job.require ?? ""}`);

  if (isGarbageTitle(title)) {
    return {
      filtered: true,
      vertical_score: 10,
      vertical_level: "不垂直",
      discard_reason: "无效或门户级岗位标题，非具体 JD",
      evidence: title.slice(0, 80),
    };
  }

  const garbageReason = isGarbageJd(jd, title);
  if (garbageReason) {
    return {
      filtered: true,
      vertical_score: 15,
      vertical_level: "不垂直",
      discard_reason: garbageReason,
      evidence: jd.slice(0, 80),
    };
  }

  if (profile.verticalDirection === "图像测试") {
    return scoreImageTest(job, title, jd);
  }
  if (profile.verticalDirection === "嵌入式开发") {
    return scoreEmbeddedDev(job, title, jd);
  }
  return scoreGeneric(job, profile, title, jd);
}

export { VERTICAL_CONFIG };
