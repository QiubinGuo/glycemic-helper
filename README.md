# 食物摄入升糖动态小助手

一个面向普通用户的单页互动式健康教育工具。用户可以在 24 小时时间轴中新增餐点，输入食物与份量，实时观察血糖趋势与胰岛素估算响应如何随进食内容、数量和时机发生变化。

当前展示版本：`v1.4.0`

![项目封面](./assets/cover.png)

## 我解决了什么问题

很多健康饮食内容会告诉用户“少吃高 GI 食物”或“不要太晚吃”，但很少把这件事用一个可交互、可解释、可叠加的 24 小时视角讲清楚。这个项目试图解决的是：

- 用户很难把“食物种类、份量、进食时间”直接映射成一条全天趋势曲线
- 传统静态科普图难以解释多餐叠加、晚间进食和高负荷暴露时长
- 一旦把话题做成“血糖/胰岛素”，产品很容易越界成医学判断，因此需要明确教育工具边界

## 为什么这个产品有意思

- 它不是只展示单餐，而是把多次进食放进同一张 24 小时曲线里
- 它不是只说“高 GI 不好”，而是把 `可利用碳水 + GI/GL + 膳食结构 + 进食时间` 一起转成可观察的趋势
- 它在产品表达上刻意收敛：保留科学依据，但不假装做个体化医疗预测
- 它把健康教育产品做成了可体验的 Spatial UI 界面，而不是传统表单或静态图解

## 项目定位

- 目标：帮助用户快速理解“吃什么、吃多少、几点吃”如何影响全天餐后代谢趋势
- 形式：单页互动式 Web Demo，无需注册、无需登录
- 边界：用于健康教育与饮食理解，不构成医疗建议、诊断依据或个体级真实预测

## v1 边界

- 面向普通健康用户，不假设用户理解 GI、GL、胰岛素阻抗等专业术语
- 只接收四类输入：`食物名称`、`规格/数量`、`进食时间`、`组合餐`
- 支持单餐模拟，也支持多餐叠加为 24 小时曲线
- 不引入体重、运动、睡眠、疾病史、CGM、问卷建模等个体化参数
- 黄色提示是行为提醒，不是风险判定，也不是拟诊断信号

## 核心功能

- 24 小时时间轴录入
  点击图表时间轴即可新增餐点，再补录食物和份量
- 血糖与胰岛素双曲线
  血糖以相对趋势表达，胰岛素以教育性估算值展示
- 多餐叠加模拟
  同一天内多次进食会形成前后叠加的动态曲线
- 高负荷与晚间进食提醒
  当曲线长期高于参考线，或晚间进食时，界面显示黄色行为提醒
- Spatial UI 视觉风格
  采用 VisionOS / XR 风格的半透明悬浮面板、重模糊和深层阴影

## 产品思路

- 交互上优先采用“时间轴先录入”，让用户先点时间，再补餐点信息，降低表单负担
- 血糖曲线用相对趋势表达，重点解释一餐一餐如何把全天基线推高或拉平
- 胰岛素曲线保留医学单位，但明确标注为教育性估算值，避免被误解为真实检测结果
- 提醒机制只落在可解释的行为层：晚间进食提醒、持续高于建议范围提醒

## 界面展示

### 1. 首页与时间轴交互

这是用户第一次进入页面最关键的认知入口：顶部公告栏解释玩法，图表区域负责承接“点击时间点新增餐点”的主交互。

![顶部公告栏与图表总览](./assets/chart-overview.png)

### 2. Spatial UI 风格的品牌与输入区

左侧面板既承担品牌识别，也承接当前餐点的编辑动作，用半透明悬浮面板统一视觉语言。

![品牌区与输入说明](./assets/cover.png)

### 3. 黄色行为提醒

提醒只表达行为层建议，不做疾病判断。这里重点传达的是“晚间进食”和“持续高于建议范围时间偏长”。

![黄色提醒](./assets/warnings.png)

### 4. 顶部公告栏与模式切换

图表模式支持血糖、胰岛素、双曲线三种阅读方式，帮助用户在一个页面里切换不同观察视角。

![公告栏](./assets/announcement-bar.png)

## 科学表达说明

- 食物响应主要由可利用碳水、GI/GL、餐食结构和进食时间共同驱动
- 同一天内前一餐可能抬高后一餐开始时的基线，因此曲线会出现累积叠加
- 图中的峰值标签表示**单餐贡献峰值**，不是全天总曲线最高点
- 双曲线为双纵轴展示，仅用于趋势理解，不应直接比较两条线的绝对高度

## 数据与科学依据

- 营养成分库：`USDA FoodData Central`
- 营养指导框架：`Dietary Guidelines for Americans`
- GI / GL 参考：`International tables of glycemic index and glycemic load values 2021`
- 医学边界说明：`NIDDK`
- 晚间进食与代谢节律参考：Bandin 2015、Vujovic 2022

项目中的工程近似遵循这条简化逻辑：

```text
availableCarb = totalCarb - fiber
GI_meal = Σ(GI_i * availableCarb_i) / Σ(availableCarb_i)
GL_meal = GI_meal * availableCarb / 100
```

也就是说，峰值高度主要受 `GL` 和可利用碳水影响，峰值快慢则继续受 `GI`、加工方式、液体/固体、纤维、脂肪、蛋白质等因素调节。

更详细的模拟规则可见 [TECH_SPEC.md](./TECH_SPEC.md)。

## 迭代记录

- 修正了同一时间多食物未正确累加的问题，避免出现“两份白米饭反而低于米饭+苹果”的错误结果
- 调整了模拟核函数，让更高摄入量不仅峰值更高，也会带来更长的暴露时长，避免早期版本里平行衰减的失真观感
- 增加曲线峰值处的食物组合标签，便于把图上峰值和具体餐点对应起来
- 将首页说明收敛为顶部公告栏，并把整体视觉升级为 Spatial UI / VisionOS 风格

## 关键截图导览

- `chart-overview.png`：展示时间轴优先录入和 24 小时双曲线总览
- `cover.png`：展示品牌区、版本号和 Spatial UI 风格的输入面板
- `warnings.png`：展示行为提醒卡如何解释晚间进食与高负荷暴露
- `announcement-bar.png`：展示顶部公告栏与三种图表模式切换

## 技术栈

- React 19
- Vite 7
- 原生 SVG 图表渲染
- 本地静态食物库 + 前端模拟引擎

## 本地运行

```bash
npm install
npm run dev
```

## 目录结构

- `src/foods.js`：精选食物数据、GI/GL 相关字段、食物检索别名
- `src/simulation.js`：血糖/胰岛素模拟引擎、提醒规则、单餐峰值标注
- `src/main.jsx`：单页应用、时间轴交互、图表与标签渲染
- `src/styles.css`：Spatial UI 界面样式
- `assets/`：README 展示图片
- `TECH_SPEC.md`：模拟引擎技术规格

## 说明

本项目不包含用户账户、注册流程或线上密钥依赖，适合作为前端交互作品与健康教育方向的产品原型展示。

## 局限性

- 不用于诊断糖尿病、胰岛素阻抗或任何临床疾病
- 不预测个体真实血糖值，也不替代 A1C、OGTT、CGM 等医学检测
- 由于没有引入个体生理参数，同一食物在不同人群中的真实差异不会被完整反映

## 参考资料

- [USDA FoodData Central](https://fdc.nal.usda.gov/)
- [Dietary Guidelines for Americans](https://www.dietaryguidelines.gov/)
- [NIDDK: Insulin Resistance & Prediabetes](https://www.niddk.nih.gov/health-information/diabetes/overview/what-is-diabetes/prediabetes-insulin-resistance)
- [Atkinson et al., 2021, International tables of glycemic index and glycemic load values 2021](https://doi.org/10.1093/ajcn/nqab233)
- [Bandin et al., 2015, Meal timing affects glucose tolerance](https://doi.org/10.1038/ijo.2014.182)
- [Vujovic et al., 2022, Late isocaloric eating increases hunger and alters metabolism](https://doi.org/10.1016/j.cmet.2022.09.007)
