import React, { startTransition, useDeferredValue, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { FOOD_LIBRARY, PORTION_UNITS, findFoodById, searchFoods } from "./foods.js";
import {
  GLUCOSE_REFERENCE,
  INSULIN_REFERENCE,
  createEmptyMeal,
  createFoodEntry,
  parseTimeToHours,
  simulateDay,
  toTimeLabel
} from "./simulation.js";
import "./styles.css";

const APP_VERSION = "v1.4.0";
const CHART_WIDTH = 860;
const CHART_HEIGHT = 430;
const CHART_LEFT = 56;
const CHART_TOP = 28;
const CHART_INNER_WIDTH = CHART_WIDTH - 96;
const CHART_INNER_HEIGHT = CHART_HEIGHT - 82;

const seededMeals = (() => {
  const breakfast = createEmptyMeal("07:30");
  breakfast.foods = [createFoodEntry(findFoodById("oatmeal")), createFoodEntry(findFoodById("apple"))];
  breakfast.note = "快速理解早餐选择的影响";

  const lunch = createEmptyMeal("12:30");
  lunch.foods = [createFoodEntry(findFoodById("white-rice")), createFoodEntry(findFoodById("grilled-chicken"))];

  return [breakfast, lunch];
})();

function describeMeal(meal) {
  if (!meal.foods.length) return "点击时间轴后在这里添加食物";
  const counts = new Map();
  for (const food of meal.foods) {
    counts.set(food.displayName, (counts.get(food.displayName) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => count > 1 ? `${name} ×${count}` : name)
    .join(" + ");
}

function summarizeFood(food) {
  return `GI ${food.gi} · 碳水 ${food.carbsPer100g}g/100g`;
}

function xForTime(hours) {
  return CHART_LEFT + hours / 24 * CHART_INNER_WIDTH;
}

function yForValue(value, min, max) {
  const clamped = Math.min(Math.max(value, min), max);
  return CHART_TOP + CHART_INNER_HEIGHT - (clamped - min) / (max - min) * CHART_INNER_HEIGHT;
}

function roundDown(value, step) {
  return Math.floor(value / step) * step;
}

function roundUp(value, step) {
  return Math.ceil(value / step) * step;
}

function buildTicks(min, max, count = 6) {
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, index) => Number((min + step * index).toFixed(0)));
}

function buildRange(series, reference, floor, padding, step) {
  const values = series.map((point) => point.value);
  const minValue = Math.min(...values, reference, floor);
  const maxValue = Math.max(...values, reference);
  return {
    min: Math.max(floor, roundDown(minValue - padding, step)),
    max: roundUp(maxValue + padding, step)
  };
}

function buildPath(series, min, max) {
  return series.map((point, index) => {
    const x = xForTime(point.time);
    const y = yForValue(point.value, min, max);
    return `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
  }).join(" ");
}

function formatPeakLabel(title) {
  if (title.length <= 16) return title;
  const parts = title.split(" + ");
  if (parts.length >= 3) return `${parts[0]} + ${parts[1]} +${parts.length - 2}`;
  return `${title.slice(0, 14)}…`;
}

function buildPeakLabelLayouts(annotations, range) {
  const laneEnds = [];

  return [...annotations]
    .sort((left, right) => left.peakTime - right.peakTime)
    .map((annotation) => {
      let lane = 0;
      while (laneEnds[lane] !== undefined && annotation.peakTime - laneEnds[lane] < 1.6) {
        lane += 1;
      }
      laneEnds[lane] = annotation.peakTime;

      const label = formatPeakLabel(annotation.title);
      const width = Math.min(Math.max(label.length * 12 + 20, 84), 176);
      const anchorX = xForTime(annotation.peakTime);
      const x = Math.min(
        Math.max(anchorX - width / 2, CHART_LEFT + 8),
        CHART_LEFT + CHART_INNER_WIDTH - width - 8
      );
      const curveY = yForValue(annotation.contributionPeakValue, range.min, range.max);
      const lineTargetY = yForValue(annotation.peakValue, range.min, range.max);
      const preferredY = curveY - 42 - lane * 30;
      const y = preferredY < CHART_TOP + 10 ? curveY + 16 + lane * 24 : preferredY;

      return {
        ...annotation,
        label,
        width,
        x,
        y,
        anchorX,
        curveY,
        lineTargetY
      };
    });
}

function App() {
  const [meals, setMeals] = useState(seededMeals);
  const [activeMealId, setActiveMealId] = useState(seededMeals[seededMeals.length - 1].id);
  const [chartMode, setChartMode] = useState("compare");
  const [searchInput, setSearchInput] = useState("");

  const deferredSearch = useDeferredValue(searchInput);
  const activeMeal = meals.find((meal) => meal.id === activeMealId) || meals[0];
  const suggestions = useMemo(() => searchFoods(deferredSearch), [deferredSearch]);
  const simulation = useMemo(() => simulateDay(meals), [meals]);

  const glucoseRange = useMemo(
    () => buildRange(simulation.glucoseSeries, GLUCOSE_REFERENCE, 60, 10, 10),
    [simulation.glucoseSeries]
  );
  const insulinRange = useMemo(
    () => buildRange(simulation.insulinSeries, INSULIN_REFERENCE, 0, 4, 5),
    [simulation.insulinSeries]
  );
  const glucoseTicks = useMemo(() => buildTicks(glucoseRange.min, glucoseRange.max), [glucoseRange]);
  const insulinTicks = useMemo(() => buildTicks(insulinRange.min, insulinRange.max), [insulinRange]);
  const glucosePath = useMemo(
    () => buildPath(simulation.glucoseSeries, glucoseRange.min, glucoseRange.max),
    [glucoseRange.max, glucoseRange.min, simulation.glucoseSeries]
  );
  const insulinPath = useMemo(
    () => buildPath(simulation.insulinSeries, insulinRange.min, insulinRange.max),
    [insulinRange.max, insulinRange.min, simulation.insulinSeries]
  );
  const peakLabelLayouts = useMemo(
    () => buildPeakLabelLayouts(simulation.annotations, glucoseRange),
    [glucoseRange, simulation.annotations]
  );
  const visibleFoods = useMemo(() => FOOD_LIBRARY.slice(0, 6), []);

  function updateMeal(mealId, patch) {
    startTransition(() => {
      setMeals((current) => current.map((meal) => meal.id === mealId ? { ...meal, ...patch } : meal));
    });
  }

  function addMealAt(time) {
    const meal = createEmptyMeal(toTimeLabel(time));
    startTransition(() => {
      setMeals((current) => [...current, meal].sort((a, b) => parseTimeToHours(a.time) - parseTimeToHours(b.time)));
      setActiveMealId(meal.id);
    });
  }

  function removeMeal(mealId) {
    startTransition(() => {
      setMeals((current) => {
        const nextMeals = current.filter((meal) => meal.id !== mealId);
        if (activeMealId === mealId) {
          setActiveMealId(nextMeals[0]?.id || "");
        }
        return nextMeals;
      });
    });
  }

  function addFoodToMeal(mealId, food) {
    const entry = createFoodEntry(food);
    startTransition(() => {
      setMeals((current) => current.map((meal) => meal.id === mealId ? { ...meal, foods: [...meal.foods, entry] } : meal));
      setSearchInput("");
    });
  }

  function updateFood(mealId, index, patch) {
    startTransition(() => {
      setMeals((current) => current.map((meal) => {
        if (meal.id !== mealId) return meal;
        return {
          ...meal,
          foods: meal.foods.map((food, foodIndex) => foodIndex === index ? { ...food, ...patch } : food)
        };
      }));
    });
  }

  function removeFood(mealId, index) {
    startTransition(() => {
      setMeals((current) => current.map((meal) => {
        if (meal.id !== mealId) return meal;
        return { ...meal, foods: meal.foods.filter((_, foodIndex) => foodIndex !== index) };
      }));
    });
  }

  function handleTimelineClick(event) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const scale = CHART_WIDTH / bounds.width;
    const svgX = (event.clientX - bounds.left) * scale;
    const relativeX = svgX - CHART_LEFT;
    if (relativeX < 0 || relativeX > CHART_INNER_WIDTH) return;
    const hours = relativeX / CHART_INNER_WIDTH * 24;
    addMealAt(hours);
  }

  const activeSummary = simulation.summary.find((item) => item.mealId === activeMeal?.id);

  return (
    <div className="shell">
      <div className="ambient ambient-blue" />
      <div className="ambient ambient-violet" />
      <div className="ambient ambient-white" />
      <aside className="sidebar">
        <div className="brand-card">
          <div className="brand-mark">GI</div>
          <div>
            <div className="brand-meta">
              <p className="eyebrow">Health Education Demo</p>
              <span className="version-pill">{APP_VERSION}</span>
            </div>
            <h1>食物摄入升糖动态小助手</h1>
            <p className="lede">点击时间轴添加餐点，再补录食物与份量，观察 24 小时内的血糖趋势和胰岛素估算响应。</p>
          </div>
        </div>

        <section className="panel panel-accent">
          <div className="panel-header">
            <div>
              <p className="label">当前编辑餐点</p>
              <h2>{activeMeal ? activeMeal.time : "暂无餐点"}</h2>
            </div>
            <button className="ghost-button" type="button" onClick={() => addMealAt(9)}>
              + 新增餐点
            </button>
          </div>

          {activeMeal ? (
            <>
              <label className="field">
                <span>进食时间</span>
                <input
                  type="time"
                  value={activeMeal.time}
                  onChange={(event) => updateMeal(activeMeal.id, { time: event.target.value })}
                />
              </label>
              <label className="field">
                <span>备注</span>
                <input
                  type="text"
                  value={activeMeal.note}
                  placeholder="例如：午饭后容易犯困"
                  onChange={(event) => updateMeal(activeMeal.id, { note: event.target.value })}
                />
              </label>

              <div className="search-block">
                <div className="field">
                  <span>添加食物</span>
                  <input
                    type="text"
                    value={searchInput}
                    placeholder="搜索米饭、奶茶、苹果..."
                    onChange={(event) => setSearchInput(event.target.value)}
                  />
                </div>
                <div className="food-suggestions">
                  {(suggestions.length ? suggestions : visibleFoods).map((food) => (
                    <button key={food.id} className="food-chip" type="button" onClick={() => addFoodToMeal(activeMeal.id, food)}>
                      <strong>{food.name}</strong>
                      <span>{summarizeFood(food)}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="meal-foods">
                {activeMeal.foods.length ? activeMeal.foods.map((foodEntry, index) => {
                  const source = findFoodById(foodEntry.foodId);
                  if (!source) return null;
                  return (
                    <div key={`${foodEntry.foodId}-${index}`} className="meal-food-card">
                      <div>
                        <strong>{foodEntry.displayName}</strong>
                        <span>{source.category} · 默认 {source.defaultLabel}</span>
                      </div>
                      <div className="portion-row">
                        <input
                          type="number"
                          min="0.25"
                          step="0.25"
                          value={foodEntry.portionValue}
                          onChange={(event) => updateFood(activeMeal.id, index, { portionValue: event.target.value })}
                        />
                        <select
                          value={foodEntry.portionUnit}
                          onChange={(event) => updateFood(activeMeal.id, index, { portionUnit: event.target.value })}
                        >
                          {PORTION_UNITS.map((unit) => (
                            <option key={unit} value={unit}>{unit}</option>
                          ))}
                        </select>
                        <button className="mini-button" type="button" onClick={() => removeFood(activeMeal.id, index)}>
                          删除
                        </button>
                      </div>
                    </div>
                  );
                }) : (
                  <div className="empty-card">先从右侧推荐或搜索结果中添加食物。</div>
                )}
              </div>

              <div className="meal-summary">
                <p className="label">当前餐点摘要</p>
                <strong>{activeSummary?.title || describeMeal(activeMeal)}</strong>
                {activeSummary ? (
                  <span>GL {activeSummary.glycemicLoad} · 可利用碳水 {activeSummary.availableCarbs}g · 组合 GI {activeSummary.gi}</span>
                ) : (
                  <span>添加食物后显示该餐的教育性估算指标。</span>
                )}
              </div>
            </>
          ) : (
            <div className="empty-card">点击中间时间轴创建第一餐。</div>
          )}
        </section>

        <section className="panel compact-panel">
          <div className="panel-header">
            <div>
              <p className="label">已添加餐点</p>
              <h3>全天记录</h3>
            </div>
          </div>
          <div className="meal-list">
            {meals.map((meal) => (
              <div key={meal.id} className={meal.id === activeMealId ? "meal-row active" : "meal-row"}>
                <button className="meal-row-main" type="button" onClick={() => setActiveMealId(meal.id)}>
                  <div>
                    <strong>{meal.time}</strong>
                    <span>{describeMeal(meal)}</span>
                  </div>
                </button>
                <button className="danger-link" type="button" onClick={() => removeMeal(meal.id)}>
                  删除
                </button>
              </div>
            ))}
          </div>
        </section>
      </aside>

      <main className="workspace">
        <section className="announcement-bar">
          <div className="announcement-copy">
            <p className="eyebrow">24 小时趋势图</p>
            <h2>先在时间轴上点一个时间，再看曲线如何被一餐一餐推高或拉平。</h2>
          </div>
          <div className="mode-switch">
            {[
              ["glucose", "血糖"],
              ["insulin", "胰岛素"],
              ["compare", "双曲线"]
            ].map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={chartMode === mode ? "mode-button active" : "mode-button"}
                onClick={() => setChartMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        <section className="chart-card">
          <div className="warning-stack">
            {simulation.warnings.length ? simulation.warnings.map((warning) => (
              <article key={warning.type} className="warning-card">
                <strong>黄色提醒</strong>
                <p>{warning.message}</p>
              </article>
            )) : (
              <article className="warning-card muted">
                <strong>当前状态</strong>
                <p>尚未触发行为提醒。可以尝试添加晚间进食或高负荷组合餐，观察提醒如何出现。</p>
              </article>
            )}
          </div>

          <div className="chart-shell">
            <div className="chart-caption">
              <span>点击图中任意时间点新增餐点</span>
              <span>{chartMode === "compare" ? "左轴为血糖趋势，右轴为胰岛素估算值；峰值标签表示单餐贡献" : "血糖以相对趋势表达，胰岛素为教育性估算值"}</span>
            </div>

            <svg
              className="chart"
              viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
              role="img"
              aria-label="24 小时餐后趋势图"
              onClick={handleTimelineClick}
            >
              <rect x="0" y="0" width={CHART_WIDTH} height={CHART_HEIGHT} rx="24" fill="transparent" />

              {Array.from({ length: 9 }, (_, index) => {
                const hours = index * 3;
                const x = xForTime(hours);
                return (
                  <g key={hours}>
                    <line x1={x} x2={x} y1={CHART_TOP} y2={CHART_TOP + CHART_INNER_HEIGHT} className="grid-line" />
                    <text x={x} y={CHART_TOP + CHART_INNER_HEIGHT + 28} textAnchor="middle" className="axis-label">
                      {hours === 24 ? "24:00" : `${hours}:00`}
                    </text>
                  </g>
                );
              })}

              {glucoseTicks.map((value) => (
                <g key={value}>
                  <line
                    x1={CHART_LEFT}
                    x2={CHART_LEFT + CHART_INNER_WIDTH}
                    y1={yForValue(value, glucoseRange.min, glucoseRange.max)}
                    y2={yForValue(value, glucoseRange.min, glucoseRange.max)}
                    className="grid-line horizontal"
                  />
                  <text x={CHART_LEFT - 14} y={yForValue(value, glucoseRange.min, glucoseRange.max) + 4} textAnchor="end" className="axis-label">
                    {value}
                  </text>
                  {(chartMode === "insulin" || chartMode === "compare") && (
                    <text
                      x={CHART_LEFT + CHART_INNER_WIDTH + 14}
                      y={yForValue(value, glucoseRange.min, glucoseRange.max) + 4}
                      textAnchor="start"
                      className="axis-label axis-label-right"
                    >
                      {insulinTicks[glucoseTicks.indexOf(value)] ?? ""}
                    </text>
                  )}
                </g>
              ))}

              <line
                x1={CHART_LEFT}
                x2={CHART_LEFT + CHART_INNER_WIDTH}
                y1={yForValue(GLUCOSE_REFERENCE, glucoseRange.min, glucoseRange.max)}
                y2={yForValue(GLUCOSE_REFERENCE, glucoseRange.min, glucoseRange.max)}
                className="reference-line glucose"
              />
              <line
                x1={CHART_LEFT}
                x2={CHART_LEFT + CHART_INNER_WIDTH}
                y1={yForValue(INSULIN_REFERENCE, insulinRange.min, insulinRange.max)}
                y2={yForValue(INSULIN_REFERENCE, insulinRange.min, insulinRange.max)}
                className="reference-line insulin"
              />

              {(chartMode === "glucose" || chartMode === "compare") && (
                <path d={glucosePath} className="curve glucose" />
              )}
              {(chartMode === "insulin" || chartMode === "compare") && (
                <path d={insulinPath} className="curve insulin" />
              )}

              {(chartMode === "glucose" || chartMode === "compare") && peakLabelLayouts.map((annotation) => (
                <g key={`annotation-${annotation.id}`} className="peak-annotation">
                  <path
                    d={`M ${annotation.anchorX.toFixed(2)} ${annotation.lineTargetY.toFixed(2)} L ${(annotation.x + annotation.width / 2).toFixed(2)} ${(annotation.y + 24).toFixed(2)}`}
                    className="peak-annotation-line"
                  />
                  <rect
                    x={annotation.x}
                    y={annotation.y}
                    width={annotation.width}
                    height="24"
                    rx="12"
                    className="peak-annotation-pill"
                  />
                  <text
                    x={annotation.x + annotation.width / 2}
                    y={annotation.y + 16}
                    textAnchor="middle"
                    className="peak-annotation-text"
                  >
                    {annotation.label}
                  </text>
                  <title>{annotation.title}</title>
                </g>
              ))}

              {meals.map((meal) => {
                const marker = simulation.markers.find((item) => item.id === meal.id);
                const time = parseTimeToHours(meal.time);
                const title = marker
                  ? `${marker.title} · GL ${marker.glycemicLoad} · 可利用碳水 ${marker.availableCarbs}g`
                  : "待添加食物";

                return (
                  <g
                    key={meal.id}
                    transform={`translate(${xForTime(time)}, ${CHART_TOP + CHART_INNER_HEIGHT + 2})`}
                    className="marker-group"
                    onClick={(event) => {
                      event.stopPropagation();
                      setActiveMealId(meal.id);
                    }}
                  >
                  <line y1="-12" y2="-112" className="marker-stem" />
                  <circle r="7" className={meal.id === activeMealId ? "marker-dot active" : "marker-dot"} />
                  <rect x="-34" y="16" width="68" height="28" rx="14" className="marker-pill" />
                  <text y="35" textAnchor="middle" className="marker-label">{meal.time}</text>
                  <title>{title}</title>
                  </g>
                );
              })}

              <text x="18" y="24" className="axis-title">
                {chartMode === "insulin" ? "胰岛素 (µU/mL)" : "血糖趋势"}
              </text>
              {(chartMode === "insulin" || chartMode === "compare") && (
                <text x={CHART_LEFT + CHART_INNER_WIDTH + 12} y="24" textAnchor="end" className="axis-title axis-title-right">
                  胰岛素 (µU/mL)
                </text>
              )}
              <text x={CHART_LEFT + CHART_INNER_WIDTH - 6} y={CHART_TOP + CHART_INNER_HEIGHT + 54} textAnchor="end" className="axis-title">
                时间 (24h)
              </text>
            </svg>

            <div className="legend">
              <span><i className="swatch swatch-glucose" /> 血糖趋势（相对指数）</span>
              <span><i className="swatch swatch-insulin" /> 胰岛素估算值（µU/mL）</span>
              <span><i className="swatch swatch-reference" /> 参考线 / 建议范围上界</span>
            </div>
          </div>
        </section>

        <section className="insight-grid">
          <article className="insight-card">
            <p className="label">你现在看到的是什么</p>
            <h3>这不是化验单，而是餐后趋势的教育性可视化。</h3>
            <p>曲线主要受可利用碳水、GI/GL、餐食结构和进食时间共同影响。更多纤维、蛋白质和脂肪通常会让峰值更缓、回落更慢；同一天多餐之间还会出现累积叠加。</p>
          </article>

          <article className="insight-card">
            <p className="label">如何玩这个 Demo</p>
            <h3>先点时间，再选食物。</h3>
            <p>试着对比“白米饭 + 奶茶”和“燕麦 + 苹果 + 酸奶”，再把其中一餐拖到 21:00 后，观察黄色提醒和全天叠加变化。</p>
          </article>

          <article className="insight-card">
            <p className="label">固定声明</p>
            <h3>仅用于健康教育与饮食理解。</h3>
            <p>该工具不构成医疗建议、诊断依据或个体级真实预测。如需针对个人血糖管理做判断，请结合医生建议与正规检测数据。</p>
          </article>
        </section>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
