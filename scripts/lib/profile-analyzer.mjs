/**
 * 宏观技术画像：从简历判定主方向，方向一致即推荐（不抠具体技能）
 */
import { parseResumeEducation } from "./education.mjs";
import { parseResumeSchool } from "./school-tier.mjs";

/** 主方向定义：简历信号 + 岗位关键词 + 推荐/回避 */
export const DIRECTIONS = {
  算法工程师: {
    resumeSignals: /深度学习|机器学习|pytorch|tensorflow|模型训练|调参|论文|cvpr|iccv|eccv|nlp|推荐系统|搜广推|天池|kaggle|acm竞赛|算法竞赛|神经网络|transformer|cnn|目标检测|语义分割/gi,
    titlePatterns: /算法|机器学习|深度学习|人工智能|AI工程师|CV工程师|计算机视觉|NLP|自然语言|推荐|研究员|Research/i,
    blobPatterns: /算法工程师|模型训练|深度学习框架|pytorch|tensorflow/i,
    primaryTitles: ["算法工程师", "机器学习工程师", "深度学习工程师", "AI工程师", "计算机视觉工程师"],
  },
  后端开发: {
    resumeSignals: /微服务|高并发|api接口|服务端|spring|django|flask|mysql|redis|kafka|分布式系统|后台开发|go语言|java开发|c\+\+|socket|epoll|多路复用/gi,
    titlePatterns: /后端|服务端|后台|server|中间件|微服务|java开发|go开发|c\+\+开发|rust开发|业务开发/i,
    blobPatterns: /后端开发|服务端开发|spring|微服务架构/i,
    primaryTitles: ["后端开发工程师", "服务端开发工程师", "Java开发工程师", "Go开发工程师"],
  },
  嵌入式开发: {
    resumeSignals: /嵌入式|linux系统编程|linux环境|socket网络|epoll|ethercat|soem|qt|qml|mcu|arm|fpga|驱动|固件|bsp|rtos|上位机|c\+\+11|cmake|gdb|valgrind|i\.mx|imx|工业通信|can总线|uart|spi|i2c/gi,
    titlePatterns: /嵌入式|c\+\+工程师|c\/c\+\+|c、|c\+\+|c开发|linux|固件|驱动|bsp|fpga|mcu|arm|上位机|qt|软件工程师.*嵌入式/i,
    blobPatterns: /嵌入式软件|嵌入式开发|linux开发|固件工程师|驱动开发/i,
    primaryTitles: ["嵌入式软件工程师", "嵌入式开发工程师", "Linux开发工程师", "固件工程师", "C++开发工程师"],
  },
  前端开发: {
    resumeSignals: /vue|react|angular|webpack|vite|typescript|javascript|小程序|h5|electron|界面交互|前端工程/gi,
    titlePatterns: /前端|web开发|h5|小程序|react|vue|fe工程师/i,
    blobPatterns: /前端开发|web前端|react|vue/i,
    primaryTitles: ["前端开发工程师", "Web开发工程师", "H5工程师"],
  },
  客户端开发: {
    resumeSignals: /android|ios|swift|kotlin|objective-c|鸿蒙|移动端|app开发|uniapp/gi,
    titlePatterns: /android|ios|移动端|鸿蒙|app开发|客户端/i,
    blobPatterns: /android开发|ios开发|移动端开发/i,
    primaryTitles: ["Android开发工程师", "iOS开发工程师", "移动端开发工程师"],
  },
  测试工程师: {
    resumeSignals: /测试工程师|qa|质量保障|自动化测试|性能测试|白盒|黑盒|测试用例|测试报告|imatest|iq测试|影像质量|画质评测|主观测试|客观测试|评测|测开|软件测试|硬件测试|bug单/gi,
    titlePatterns: /测试|qa|测开|系统验证|评测|iq|影像效果测试|camera.*test|软件测试|硬件测试|ate.*测试|测试验证|验证测试|可靠性测试|质量测试/i,
    blobPatterns: /测试工程师|qa工程师|测试开发|质量测试|影像.*测试|画质.*测试/i,
    primaryTitles: ["测试开发工程师", "软件测试工程师", "QA工程师", "图像测试工程师", "算法测试工程师"],
  },
  "数据工程师/分析师": {
    resumeSignals: /数据分析|数据挖掘|bi报表|数仓|etl|hadoop|spark|flink|hive|数据平台|tableau|powerbi/gi,
    titlePatterns: /数据分析|数据挖掘|数仓|bi|etl|大数据|数据开发|数据分析师/i,
    blobPatterns: /数据分析|数据挖掘|数仓|etl/i,
    primaryTitles: ["数据分析师", "数据开发工程师", "数据工程师"],
  },
  "基础架构/运维/SRE": {
    resumeSignals: /kubernetes|k8s|devops|云原生|linux内核|监控告警|中间件运维|sre|容器|网络协议|存储系统|资源调度/gi,
    titlePatterns: /基础架构|运维|sre|devops|云原生|系统工程师|infra/i,
    blobPatterns: /基础架构|运维工程师|sre工程师|devops/i,
    primaryTitles: ["基础架构工程师", "运维工程师", "SRE工程师", "云原生工程师"],
  },
  安全工程师: {
    resumeSignals: /渗透测试|密码学|安全攻防|逆向工程|漏洞挖掘|合规审计|信息安全|ctf/gi,
    titlePatterns: /安全|风控|渗透|攻防|逆向|漏洞|合规|隐私|信息安全/i,
    blobPatterns: /安全工程师|信息安全|渗透测试/i,
    primaryTitles: ["安全工程师", "信息安全工程师"],
  },
  "产品/非技术": {
    resumeSignals: /需求分析|产品设计|用户调研|交互设计|运营策划|用户增长|商业分析(?!.*数据)/gi,
    titlePatterns: /产品经理|产品设计|用户研究|交互设计|运营|策划|管培生|顾问|销售|经纪人|审计|咨询/i,
    blobPatterns: /产品经理|用户研究|交互设计/i,
    primaryTitles: ["产品经理", "产品运营", "交互设计师"],
  },
};

const DOMAIN_TAGS = {
  图像算法基础: {
    resumeSignals: /图像处理|计算机视觉|opencv|isp|camera|cmos|sensor|光学|色彩|画质|影像|图卡|模组/gi,
    titlePatterns: /影像|图像|光学|camera|isp|sensor|模组|画质|iq|cv|计算机视觉|影像软件|影像调试|cam测试|cam工程师|cam开发/i,
    secondaryTitles: ["计算机视觉工程师", "影像工程师", "光学工程师", "图像算法工程师", "影像调试工程师", "影像软件工程师"],
    // 测试主方向下，影像辅助只推影像相关岗，排除传感器/矢量化等研发硬岗
    titlePatternsForTest: /影像软件|影像调试|影像工程师|图像算法|计算机视觉工程师|光学工程师|图像处理|画质|iq|camera|isp|影像效果/i,
    avoidForTest: /传感器|矢量化|位移|伺服|电路|机电|架构(?!.*测试)|技术$/i,
  },
  嵌入式基础: {
    resumeSignals: /嵌入式|linux|c\+\+|qt|mcu|arm|fpga|驱动|固件|bsp|rtos/gi,
    // 仅当主方向为嵌入式/后端时才用于岗位推荐；测试画像里 RK/adb 只是调参工具
    titlePatterns: /嵌入式软件|嵌入式开发|固件工程师|驱动工程师|bsp|rtos|fpga工程师|mcu开发/i,
    secondaryTitles: ["嵌入式软件工程师", "固件工程师", "驱动工程师"],
    matchWhenMain: ["后端开发", "嵌入式开发", "客户端开发", "基础架构/运维/SRE"],
  },
  自动化测试: {
    resumeSignals: /自动化测试|测试脚本|selenium|playwright|pytest|测试框架|测试平台/gi,
    titlePatterns: /自动化|测开|测试开发|测试平台/i,
    secondaryTitles: ["测试开发工程师"],
  },
};

/** 各主方向应回避的标题特征（仅看 title，避免 JD 正文误伤） */
const AVOID_BY_MAIN = {
  测试工程师: /java开发|go开发|后端|前端|工艺|机加工|销售|顾问|审计|咨询|策划|管培|经纪人|人力资源|(?<![a-z])hr(?![a-z])|财务|会计|营销|贸易|结构研发|硬件工程师(?!.*测试)|ic设计|版图|协议栈|agent开发|游戏数值|产品经理|项目经理(?!.*测试)|制造管理|供应链|海外工程|工艺工程师|机加工|财富顾问|交易并购|远程交付|ad-campus|campus方案|嵌入式(?!.*测试)|嵌入式硬件|嵌入式软件(?!.*测试)|固件工程师|驱动工程师|bsp工程师|fpga(?!.*测试)|上位机(?!.*测试)|电路|伺服|机电(?!.*测试)|矢量化|位移传感器/i,
  嵌入式开发: /测试工程师(?!.*嵌入式)|软件测试|qa工程师|数据分析|数据分析师|顾问|咨询|游戏测试|品质技术|可靠性测试|中试测试/i,
  后端开发: /测试工程师(?!.*开发)|qa工程师|前端工程师|产品经理|销售/i,
  算法工程师: /测试工程师|运维工程师|前端工程师|销售顾问/i,
};

const GARBAGE_TITLE = /^(登录|首页|招聘系统|校园招聘|智联|人才富滇|企业简介|加入我们|实名身份|勃林格|校招流程|凡岛招聘|帆软校园|百度校园|四三九九|拼多多集团|游酷盛世|国华投资|凡岛|提供完整电源|数字领航|创造简单|影响.*amazon|微派网络|campus$|human\s*reso)/i;

function countSignals(text, pattern) {
  if (!text || !pattern) return 0;
  const re = new RegExp(pattern.source, pattern.flags);
  return (text.match(re) ?? []).length;
}

function titleMatches(cfg, title) {
  return cfg.titlePatterns?.test(title) ?? false;
}

/** 从 Inbox 简历判定宏观画像 */
export function analyzeProfile(inbox) {
  const raw = inbox.resume?.rawText ?? "";
  const target = inbox.resume?.targetRoles ?? "";
  const notes = inbox.resume?.notes ?? "";
  const corpus = `${target}\n${notes}\n${raw}`;

  const internBlock = raw.match(/实习经历[\s\S]*?(?=项目经历|教育背景|自我评价|$)/i)?.[0] ?? "";
  const projectBlock = raw.match(/项目经历[\s\S]*?(?=实习经历|教育背景|自我评价|$)/i)?.[0] ?? "";
  const weightedCorpus = `${internBlock.repeat(3)}\n${projectBlock.repeat(2)}\n${corpus}`;

  const scores = {};
  for (const [name, cfg] of Object.entries(DIRECTIONS)) {
    scores[name] = countSignals(weightedCorpus, cfg.resumeSignals);
  }

  for (const [name, cfg] of Object.entries(DIRECTIONS)) {
    for (const t of cfg.primaryTitles) {
      if (target.includes(t.replace(/工程师$/, "")) || target.includes(name.slice(0, 2))) {
        scores[name] += 5;
      }
    }
    // 意向岗位关键词加权（如 嵌入式软件、Linux应用）
    for (const tok of target.split(/[/、,，|；;\s]+/).filter((s) => s.length >= 2)) {
      if (cfg.titlePatterns?.test(tok) || cfg.resumeSignals?.test(tok)) {
        scores[name] += 3;
      }
    }
  }

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [topName, topScore] = ranked[0] ?? ["测试工程师", 0];
  const [, secondScore] = ranked[1] ?? ["", 0];

  let confidence = "低";
  if (topScore >= 8 && topScore >= secondScore * 1.5) confidence = "高";
  else if (topScore >= 4 && topScore > secondScore) confidence = "中";

  const auxiliary = [];
  for (const [tag, cfg] of Object.entries(DOMAIN_TAGS)) {
    if (countSignals(weightedCorpus, cfg.resumeSignals) >= 2) auxiliary.push(tag);
  }

  const reason =
    `${topName}信号 ${topScore} 次（${ranked.slice(1, 3).map(([n, s]) => `${n}${s}`).join("、")} 次之）。` +
    (internBlock.trim() ? "实习内容权重最高；" : "") +
    (auxiliary.length ? `辅助领域：${auxiliary.join("、")}。` : "");

  const mainCfg = DIRECTIONS[topName];
  const primary = [...(mainCfg?.primaryTitles ?? [topName])];
  const secondary = [];
  for (const tag of auxiliary) {
    secondary.push(...(DOMAIN_TAGS[tag]?.secondaryTitles ?? []));
  }

  return {
    mainDirection: topName,
    confidence,
    reason,
    auxiliaryTags: auxiliary.slice(0, 3),
    recommendations: {
      primary: [...new Set(primary)],
      secondary: [...new Set(secondary.filter((s) => !primary.includes(s)))],
      avoid: [],
    },
    directionScores: scores,
    targetTokens: target
      .split(/[/、,，|；;\n|]+/)
      .map((s) => s.replace(/^意向岗位[：:]\s*/, "").trim())
      .filter((s) => s.length >= 2),
    resumeEducation: parseResumeEducation(raw, notes),
    school: parseResumeSchool(raw),
    corpus: corpus.toLowerCase(),
    preferLocation: /深圳/.test(notes) ? "深圳" : "",
  };
}

/** 判断岗位方向层级：primary / secondary / avoid（以岗位标题为主） */
export function classifyJobDirection(job, profile) {
  const title = (job.title ?? "").replace(/\s*\n?\s*置顶\s*$/i, "").trim();
  const blob = `${title} ${job.duty ?? ""} ${job.require ?? ""}`;
  const main = profile.mainDirection;
  const mainCfg = DIRECTIONS[main];

  if (!title || title.length < 3 || GARBAGE_TITLE.test(title)) {
    return { tier: "avoid", hits: [], blob, reason: "无效岗位标题" };
  }

  const avoidRe = AVOID_BY_MAIN[main];
  if (avoidRe?.test(title)) {
    return { tier: "avoid", hits: [], blob, reason: "标题方向回避" };
  }

  // 标题强匹配主方向
  if (titleMatches(mainCfg, title)) {
    return { tier: "primary", hits: [main], blob, reason: "标题命中主方向" };
  }

  // 意向关键词命中标题（如 影像效果测试）；单字「测试」需搭配其他词
  for (const tok of profile.targetTokens) {
    if (tok.length >= 2 && title.toLowerCase().includes(tok.toLowerCase())) {
      return { tier: "primary", hits: [main], blob, reason: "标题命中意向关键词" };
    }
  }
  if (/测试/.test(title) && title.length >= 4) {
    return { tier: "primary", hits: [main], blob, reason: "标题含测试关键词" };
  }

  // 辅助领域：标题命中影像/光学等（测试主方向更严格）
  for (const tag of profile.auxiliaryTags) {
    const cfg = DOMAIN_TAGS[tag];
    if (!cfg) continue;
    if (tag === "嵌入式基础" && main === "测试工程师") continue;
    if (cfg.matchWhenMain && !cfg.matchWhenMain.includes(main)) continue;

    if (tag === "图像算法基础" && main === "测试工程师") {
      const strict = cfg.titlePatternsForTest?.test(title);
      if (!strict && cfg.avoidForTest?.test(title)) continue;
      const listed = profile.recommendations.secondary.some((sec) => {
        const stem = sec.replace(/工程师$/, "");
        return (
          stem.length >= 4 &&
          title.includes(stem) &&
          /工程师|测试|调试|评测|算法|开发/.test(title)
        );
      });
      if (strict || listed) {
        return { tier: "secondary", hits: [tag], blob, reason: `标题命中影像相关辅助方向` };
      }
      continue;
    }

    if (cfg?.titlePatterns?.test(title)) {
      return { tier: "secondary", hits: [tag], blob, reason: `标题命中辅助领域「${tag}」` };
    }
  }

  // 推荐 secondary 职称（标题须含工程师/测试/调试等，避免「计算机视觉技术」类硬岗）
  for (const sec of profile.recommendations.secondary) {
    const stem = sec.replace(/工程师$/, "");
    if (
      stem.length >= 4 &&
      title.includes(stem) &&
      /工程师|测试|调试|评测|算法|开发/.test(title)
    ) {
      return { tier: "secondary", hits: [sec], blob, reason: "标题命中辅助推荐方向" };
    }
  }

  // 标题属于其他主方向且无测试/影像信号 → 回避
  for (const [name, cfg] of Object.entries(DIRECTIONS)) {
    if (name === main) continue;
    if (name === "产品/非技术") continue;
    if (titleMatches(cfg, title)) {
      return { tier: "avoid", hits: [name], blob, reason: `标题偏「${name}」` };
    }
  }

  // 产品/职能类
  if (titleMatches(DIRECTIONS["产品/非技术"], title)) {
    return { tier: "avoid", hits: ["产品/非技术"], blob, reason: "职能/产品类岗位" };
  }

  return { tier: "avoid", hits: [], blob, reason: "标题与主方向无关联" };
}
