import { findFoodById } from "./foods.js";

export const DAY_HOURS = 24;
export const STEP_MINUTES = 5;
export const TOTAL_STEPS = DAY_HOURS * 60 / STEP_MINUTES;
export const GLUCOSE_BASELINE = 78;
export const GLUCOSE_REFERENCE = 110;
export const INSULIN_BASELINE = 7;
export const INSULIN_REFERENCE = 18;
export const WARNING_DURATION_HOURS = 2;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function formatMealTitle(foods) {
  const counts = new Map();
  for (const food of foods) {
    counts.set(food.displayName, (counts.get(food.displayName) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => count > 1 ? `${name} ×${count}` : name)
    .join(" + ");
}

export function padTime(value) {
  return String(value).padStart(2, "0");
}

export function toTimeLabel(decimalHours) {
  const normalized = ((decimalHours % 24) + 24) % 24;
  const hours = Math.floor(normalized);
  const minutes = Math.round((normalized - hours) * 60);
  const safeHours = minutes === 60 ? (hours + 1) % 24 : hours;
  const safeMinutes = minutes === 60 ? 0 : minutes;
  return `${padTime(safeHours)}:${padTime(safeMinutes)}`;
}

export function parseTimeToHours(value) {
  if (!value) return 8;
  const [hours = "0", minutes = "0"] = value.split(":");
  return Number(hours) + Number(minutes) / 60;
}

export function formatDuration(hours) {
  const wholeHours = Math.floor(hours);
  const minutes = Math.round((hours - wholeHours) * 60);
  if (wholeHours && minutes) return `${wholeHours} 小时 ${minutes} 分钟`;
  if (wholeHours) return `${wholeHours} 小时`;
  return `${minutes} 分钟`;
}

function normalizeKernel(rise, decay, shape) {
  let peak = 0;
  for (let minute = 0; minute <= 420; minute += STEP_MINUTES) {
    const x = minute / 60;
    const value = Math.pow(1 - Math.exp(-x / rise), shape) * Math.exp(-x / decay);
    if (value > peak) peak = value;
  }
  return peak || 1;
}

function responseKernel(hoursAfterMeal, rise, decay, shape, peak) {
  if (hoursAfterMeal <= 0) return 0;
  const raw = Math.pow(1 - Math.exp(-hoursAfterMeal / rise), shape) * Math.exp(-hoursAfterMeal / decay);
  return raw / peak;
}

function deriveFoodNutrition(foodEntry) {
  const source = findFoodById(foodEntry.foodId);
  if (!source) return null;

  const portionValue = Number(foodEntry.portionValue) || 1;
  const portionG = source.defaultPortionG * portionValue;
  const carbs = source.carbsPer100g * portionG / 100;
  const fiber = source.fiberPer100g * portionG / 100;
  const protein = source.proteinPer100g * portionG / 100;
  const fat = source.fatPer100g * portionG / 100;
  const availableCarbs = Math.max(carbs - fiber, 0);
  const glycemicLoad = source.gi * availableCarbs / 100;

  return {
    source,
    portionValue,
    portionG,
    carbs,
    fiber,
    protein,
    fat,
    availableCarbs,
    glycemicLoad
  };
}

function summarizeMeal(meal) {
  const foods = meal.foods.map(deriveFoodNutrition).filter(Boolean);
  const totals = foods.reduce((acc, item) => {
    acc.carbs += item.carbs;
    acc.fiber += item.fiber;
    acc.protein += item.protein;
    acc.fat += item.fat;
    acc.availableCarbs += item.availableCarbs;
    acc.glycemicLoad += item.glycemicLoad;
    acc.weightedGi += item.source.gi * item.availableCarbs;
    return acc;
  }, {
    carbs: 0,
    fiber: 0,
    protein: 0,
    fat: 0,
    availableCarbs: 0,
    glycemicLoad: 0,
    weightedGi: 0
  });

  const mealGi = totals.availableCarbs > 0 ? totals.weightedGi / totals.availableCarbs : 12;
  const macroSlowdown = 1 + totals.protein * 0.015 + totals.fat * 0.02 + totals.fiber * 0.025;
  const slowdownBias = clamp((macroSlowdown - 1) * 0.28, 0, 0.7);
  const glycemicLoadFactor = clamp(totals.glycemicLoad / 20, 0, 4);
  const carbVolumeFactor = clamp(totals.availableCarbs / 35, 0, 4);
  const glucoseAmplitude = 12 + totals.glycemicLoad * 1.55;
  const insulinAmplitude = 8 + totals.glycemicLoad * 0.58 + glucoseAmplitude * 0.12;
  const glucoseRiseHours = clamp(
    0.52 + (78 - mealGi) / 110 + slowdownBias + glycemicLoadFactor * 0.08,
    0.45,
    1.55
  );
  const glucoseDecayHours = clamp(
    1.55 + macroSlowdown * 0.48 + glycemicLoadFactor * 0.28 + carbVolumeFactor * 0.14,
    1.8,
    5.8
  );
  const insulinDelayHours = clamp(
    0.18 + totals.fat / 250 + totals.protein / 350 + glycemicLoadFactor * 0.025,
    0.12,
    0.68
  );
  const insulinDecayHours = clamp(glucoseDecayHours + 0.55 + glycemicLoadFactor * 0.08, 2.2, 6.5);
  const glucoseShape = 2;
  const insulinShape = 2.35;

  return {
    foods,
    totals,
    mealGi,
    glucoseAmplitude,
    insulinAmplitude,
    glucoseRiseHours,
    glucoseDecayHours,
    insulinDelayHours,
    insulinDecayHours,
    glucoseShape,
    insulinShape,
    glucosePeak: normalizeKernel(glucoseRiseHours, glucoseDecayHours, glucoseShape),
    insulinPeak: normalizeKernel(glucoseRiseHours * 0.9, insulinDecayHours, insulinShape)
  };
}

function timeBetweenLateHours(timeHours) {
  return timeHours >= 20 || timeHours < 7;
}

function computeExposure(series, reference) {
  let totalDuration = 0;
  let firstStart = null;

  for (const point of series) {
    if (point.value > reference) {
      totalDuration += STEP_MINUTES / 60;
      if (firstStart === null) firstStart = point.time;
    }
  }

  return { duration: totalDuration, startTime: firstStart };
}

export function createEmptyMeal(time = "08:00") {
  return {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    time,
    foods: [],
    note: ""
  };
}

export function createFoodEntry(food) {
  return {
    foodId: food.id,
    displayName: food.name,
    portionValue: 1,
    portionUnit: food.defaultLabel.split(" ").slice(1).join(" ") || "份"
  };
}

export function simulateDay(meals) {
  const steps = Array.from({ length: TOTAL_STEPS + 1 }, (_, index) => {
    const time = index * STEP_MINUTES / 60;
    return {
      time,
      glucose: GLUCOSE_BASELINE,
      insulin: INSULIN_BASELINE
    };
  });

  const mealSummaries = meals
    .filter((meal) => meal.foods.length > 0)
    .map((meal) => ({
      meal,
      timeHours: parseTimeToHours(meal.time),
      summary: summarizeMeal(meal)
    }));

  for (const meal of mealSummaries) {
    for (const point of steps) {
      const delta = point.time - meal.timeHours;
      if (delta < 0) continue;

      const glucoseResponse = responseKernel(
        delta,
        meal.summary.glucoseRiseHours,
        meal.summary.glucoseDecayHours,
        meal.summary.glucoseShape,
        meal.summary.glucosePeak
      );

      const insulinResponse = responseKernel(
        delta - meal.summary.insulinDelayHours,
        meal.summary.glucoseRiseHours * 0.9,
        meal.summary.insulinDecayHours,
        meal.summary.insulinShape,
        meal.summary.insulinPeak
      );

      point.glucose += meal.summary.glucoseAmplitude * glucoseResponse;
      point.insulin += meal.summary.insulinAmplitude * insulinResponse;
    }
  }

  const glucoseSeries = steps.map((point) => ({
    time: point.time,
    label: toTimeLabel(point.time),
    value: Number(point.glucose.toFixed(1))
  }));
  const insulinSeries = steps.map((point) => ({
    time: point.time,
    label: toTimeLabel(point.time),
    value: Number(point.insulin.toFixed(1))
  }));

  const markers = mealSummaries.map(({ meal, timeHours, summary }) => ({
    id: meal.id,
    time: timeHours,
    label: meal.time,
    title: formatMealTitle(meal.foods) || "未命名餐点",
    glycemicLoad: Number(summary.totals.glycemicLoad.toFixed(1)),
    availableCarbs: Number(summary.totals.availableCarbs.toFixed(1))
  }));

  const annotations = mealSummaries.map(({ meal, timeHours, summary }) => {
    let peakContribution = -Infinity;
    let peakTime = timeHours;

    for (const point of steps) {
      const delta = point.time - timeHours;
      if (delta < 0) continue;

      const glucoseResponse = responseKernel(
        delta,
        summary.glucoseRiseHours,
        summary.glucoseDecayHours,
        summary.glucoseShape,
        summary.glucosePeak
      );
      const contribution = summary.glucoseAmplitude * glucoseResponse;
      if (contribution > peakContribution) {
        peakContribution = contribution;
        peakTime = point.time;
      }
    }

    const nearestPoint = glucoseSeries.reduce((closest, point) => (
      Math.abs(point.time - peakTime) < Math.abs(closest.time - peakTime) ? point : closest
    ), glucoseSeries[0]);

    return {
      id: meal.id,
      peakTime,
      contributionPeakValue: Number((GLUCOSE_BASELINE + peakContribution).toFixed(1)),
      peakValue: nearestPoint.value,
      title: formatMealTitle(meal.foods) || "未命名餐点"
    };
  });

  const warnings = [];
  const lateMeals = mealSummaries.filter((meal) => timeBetweenLateHours(meal.timeHours));
  if (lateMeals.length) {
    warnings.push({
      type: "late_meal",
      message: `晚间进食提醒：${lateMeals.map((meal) => meal.meal.time).join("、")} 的餐点位于 20:00-07:00 区间，建议关注进食时机。`
    });
  }

  const glucoseExposure = computeExposure(glucoseSeries, GLUCOSE_REFERENCE);
  if (glucoseExposure.duration > WARNING_DURATION_HOURS) {
    warnings.push({
      type: "glucose_exposure",
      startTime: glucoseExposure.startTime ? toTimeLabel(glucoseExposure.startTime) : null,
      duration: Number(glucoseExposure.duration.toFixed(1)),
      message: `高负荷暴露偏长提醒：血糖趋势高于参考线约 ${formatDuration(glucoseExposure.duration)}，建议留意餐食结构与进食节奏。`
    });
  }

  const insulinExposure = computeExposure(insulinSeries, INSULIN_REFERENCE);
  if (insulinExposure.duration > WARNING_DURATION_HOURS) {
    warnings.push({
      type: "insulin_exposure",
      startTime: insulinExposure.startTime ? toTimeLabel(insulinExposure.startTime) : null,
      duration: Number(insulinExposure.duration.toFixed(1)),
      message: `建议关注：胰岛素估算响应高于参考线约 ${formatDuration(insulinExposure.duration)}，说明这一日的代谢负荷偏长。`
    });
  }

  return {
    glucoseSeries,
    insulinSeries,
    markers,
    annotations,
    warnings,
    summary: mealSummaries.map(({ meal, summary }) => ({
      mealId: meal.id,
      time: meal.time,
      foods: meal.foods.map((food) => food.displayName),
      title: formatMealTitle(meal.foods),
      glycemicLoad: Number(summary.totals.glycemicLoad.toFixed(1)),
      availableCarbs: Number(summary.totals.availableCarbs.toFixed(1)),
      gi: Number(summary.mealGi.toFixed(1))
    }))
  };
}
