# 模拟引擎技术规格 v1.0

## 目标

以教育性模拟为目标，构建一个稳定、可解释、无需个体参数的餐后血糖和胰岛素响应引擎，用于单页交互演示。

## 食物输入与派生指标

每个食物条目至少包含：

- `carbsPer100g`
- `fiberPer100g`
- `proteinPer100g`
- `fatPer100g`
- `gi`
- `defaultPortionG`

派生规则：

- `availableCarbs = max(carbsPer100g - fiberPer100g, 0) * portionG / 100`
- `glycemicLoad = gi * availableCarbs / 100`
- 组合餐 GI 采用可利用碳水加权平均
- `macroSlowdown = 1 + protein*0.015 + fat*0.02 + fiber*0.025`
- 更高 `glycemicLoad` 提升峰值幅度
- 更高 `gi` 提前达峰
- 更高蛋白、脂肪、膳食纤维会降低峰值并延迟回落

## 曲线函数

时间轴使用 5 分钟粒度，共 289 个点（0:00-24:00）。

对每个餐点 `m`：

- `glucoseAmplitude = 18 + glycemicLoad * 2.4`
- `insulinAmplitude = 9 + glycemicLoad * 0.9 + glucoseAmplitude * 0.14`
- `glucoseRiseHours = clamp(0.55 + (80 - gi) / 90 + slowdownBias, 0.45, 1.7)`
- `glucoseDecayHours = clamp(1.8 + macroSlowdown * 0.55, 1.7, 4.8)`
- `insulinDelayHours = clamp(0.18 + fat / 250 + protein / 350, 0.12, 0.55)`
- `insulinDecayHours = clamp(glucoseDecayHours + 0.45, 2.1, 5.2)`

核函数：

`kernel(x, rise, decay) = (1 - exp(-x / rise)) * exp(-x / decay)`，其中 `x >= 0`，再做峰值归一化。

总曲线为所有餐点响应叠加：

- `glucose(t) = baselineGlucose + Σ response_m(t)`
- `insulin(t) = baselineInsulin + Σ response_m(t - insulinDelay)`

## 基线与参考线

- 血糖基线：`78`
- 血糖参考线：`110`
- 胰岛素基线：`7 µU/mL`
- 胰岛素参考线：`18 µU/mL`

血糖在界面中定义为“相对指数 + 参考区间”，刻度仍沿用直观数值范围，避免暗示个人真实化验结果。  
胰岛素显示为“估算值（µU/mL）”，必须在图例和说明区重复标注。

## 提醒规则

- `late_meal`：任一餐点时间位于 `20:00-24:00` 或 `00:00-07:00`
- `glucose_exposure`：血糖曲线高于参考线累计超过 2 小时
- `insulin_exposure`：胰岛素曲线高于参考线累计超过 2 小时

提醒文案仅允许使用行为教育表述：

- 晚间进食提醒
- 高负荷暴露偏长提醒
- 建议关注

## 非目标

- 不映射真实个体病理状态
- 不输出糖尿病、胰岛素阻抗等诊断结论
- 不支持药物、运动、睡眠等多变量建模
