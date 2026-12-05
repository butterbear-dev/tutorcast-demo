const DATA_URL = "forecast-data.json?v=20261205-firstday";
const SVG_NS = "http://www.w3.org/2000/svg";
const MODEL_STYLES = {
  GBR: ["#2367a5", null],
  RF: ["#168270", null],
  SARIMAX: ["#8854b0", null],
  DeadlineProfile: ["#c47019", "8 6"],
  ARIMA: ["#c34768", "9 4"],
  SARIMA: ["#687c19", "3 4"],
  ETS: ["#008497", "10 3 2 3"],
  Naive: ["#6a7583", "3 5"],
};

const elements = {
  course: document.querySelector("#course-select"),
  models: document.querySelector("#model-checkboxes"),
  legend: document.querySelector("#chart-legend"),
  emptySelection: document.querySelector("#empty-selection"),
  window: document.querySelector("#window-select"),
  previous: document.querySelector("#previous-window"),
  next: document.querySelector("#next-window"),
  copyLink: document.querySelector("#copy-link"),
  chart: document.querySelector("#chart"),
  chartTitle: document.querySelector("#chart-title"),
  chartSubtitle: document.querySelector("#chart-subtitle"),
  deadlineNote: document.querySelector("#deadline-note"),
  actualTotal: document.querySelector("#actual-total"),
  table: document.querySelector("#metrics-table"),
};

const state = {
  data: null,
  course: null,
  models: [],
  windowIndex: 0,
};

function number(value, digits = 1) {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

function meanAbsoluteError(actual, predicted) {
  return actual.reduce(
    (total, value, index) => total + Math.abs(value - predicted[index]),
    0,
  ) / actual.length;
}

function windowMetrics(actual, predicted) {
  const actualTotal = sum(actual);
  const forecastTotal = sum(predicted);
  const mae = meanAbsoluteError(actual, predicted);
  const rmse = Math.sqrt(actual.reduce(
    (total, value, index) => total + (value - predicted[index]) ** 2,
    0,
  ) / actual.length);
  return {
    forecastTotal,
    mae,
    rmse,
    wape: actualTotal === 0 ? null : 100 * mae * actual.length / actualTotal,
    totalError: Math.abs(forecastTotal - actualTotal),
  };
}

function seriesKey(label, color, dash) {
  const item = document.createElement("span");
  item.className = "series-key";
  const swatch = document.createElement("i");
  swatch.style.borderTop = `3px ${dash ? "dashed" : "solid"} ${color}`;
  swatch.setAttribute("aria-hidden", "true");
  item.append(swatch, document.createTextNode(label));
  return item;
}

function courseData() {
  return state.data.courses[state.course];
}

function selectedWindow() {
  return courseData().windows[state.windowIndex];
}

function createOption(value, label) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

function initialWindowIndex(course, requestedOrigin) {
  const windows = state.data.courses[course].windows;
  if (requestedOrigin !== null) {
    const requested = windows.findIndex(
      (window) => window.origin === Number(requestedOrigin),
    );
    if (requested >= 0) return requested;
  }

  const deadlines = new Set(state.data.courses[course].deadlines);
  const firstDeadlineWindow = windows.findIndex((window) =>
    window.days.some((day) => deadlines.has(day)),
  );
  return Math.max(0, firstDeadlineWindow);
}

function populateControls() {
  const params = new URLSearchParams(window.location.search);
  const courses = Object.keys(state.data.courses);
  const requestedCourse = params.get("course");
  const requestedModels = params.has("models")
    ? params.get("models").split(",")
    : params.has("model")
      ? [params.get("model")]
      : [state.data.recommendedModel, "DeadlineProfile", "Naive"];

  state.course = courses.includes(requestedCourse)
    ? requestedCourse
    : courses.includes("FFF_2014J")
      ? "FFF_2014J"
      : courses[0];
  state.models = state.data.models.filter((model) => requestedModels.includes(model));
  state.windowIndex = initialWindowIndex(state.course, params.get("origin"));

  courses.forEach((course) => {
    const item = state.data.courses[course];
    elements.course.append(
      createOption(course, `${item.module} · ${item.presentation}`),
    );
  });

  state.data.models.forEach((model) => {
    const label = document.createElement("label");
    label.className = "model-option";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = model;
    checkbox.checked = state.models.includes(model);
    label.append(checkbox, seriesKey(state.data.modelLabels[model], ...MODEL_STYLES[model]));
    elements.models.append(label);
  });

  elements.course.value = state.course;
  populateWindows();
}

function populateWindows() {
  const data = courseData();
  const deadlines = new Set(data.deadlines);
  elements.window.replaceChildren();

  data.windows.forEach((windowData, index) => {
    const first = windowData.days[0];
    const last = windowData.days.at(-1);
    const hasDeadline = windowData.days.some((day) => deadlines.has(day));
    const suffix = hasDeadline ? " · includes TMA deadline" : "";
    elements.window.append(
      createOption(String(index), `Days ${first}–${last}${suffix}`),
    );
  });

  state.windowIndex = Math.min(state.windowIndex, data.windows.length - 1);
  elements.window.value = String(state.windowIndex);
}

function updateUrl() {
  const params = new URLSearchParams();
  params.set("course", state.course);
  params.set("models", state.models.join(","));
  params.set("origin", String(selectedWindow().origin));
  window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
}

function svgElement(tag, attributes = {}, text = null) {
  const element = document.createElementNS(SVG_NS, tag);
  Object.entries(attributes).forEach(([key, value]) =>
    element.setAttribute(key, value),
  );
  if (text !== null) element.textContent = text;
  return element;
}

function linePath(values, x, y) {
  return values
    .map((value, index) => `${index === 0 ? "M" : "L"} ${x(index)} ${y(value)}`)
    .join(" ");
}

function renderSeries(svg, values, x, y, color, dash = null, label = "") {
  const path = svgElement("path", {
    d: linePath(values, x, y),
    fill: "none",
    stroke: color,
    "stroke-width": 3,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });
  if (dash) path.setAttribute("stroke-dasharray", dash);
  svg.append(path);

  values.forEach((value, index) => {
    const point = svgElement("circle", {
      cx: x(index),
      cy: y(value),
      r: 4.5,
      fill: "#ffffff",
      stroke: color,
      "stroke-width": 2.5,
      tabindex: 0,
      "aria-label": `${label}, day ${selectedWindow().days[index]}: ${number(value, 1)} submissions`,
    });
    point.append(
      svgElement(
        "title",
        {},
        `${label} · day ${selectedWindow().days[index]} · ${number(value, 1)}`,
      ),
    );
    svg.append(point);
  });
}

function renderChart() {
  const windowData = selectedWindow();
  const label = state.models.map((model) => state.data.modelLabels[model]).join(", ");
  const width = Math.max(
    240,
    Math.round(elements.chart.getBoundingClientRect().width),
  );
  const compact = width < 600;
  const height = compact ? 280 : 350;
  const margin = compact
    ? { top: 36, right: 12, bottom: 46, left: 44 }
    : { top: 24, right: 30, bottom: 52, left: 72 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const allValues = [
    ...windowData.actual,
    ...state.models.flatMap((model) => windowData.predictions[model]),
  ];
  const rawMax = Math.max(1, ...allValues);
  const yMax = Math.ceil((rawMax * 1.15) / 10) * 10 || 1;
  const x = (index) => margin.left + (plotWidth * index) / 6;
  const y = (value) => margin.top + plotHeight - (value / yMax) * plotHeight;

  const svg = svgElement("svg", {
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-labelledby": "svg-chart-title svg-chart-description",
  });
  svg.append(svgElement("title", { id: "svg-chart-title" }, label ? `${label} forecasts compared with actual submissions` : "Actual submissions"));
  svg.append(svgElement("desc", { id: "svg-chart-description" }, `Seven daily values from course day ${windowData.days[0]} through ${windowData.days.at(-1)}.`));

  for (let tick = 0; tick <= 4; tick += 1) {
    const value = (yMax * tick) / 4;
    const position = y(value);
    svg.append(
      svgElement("line", {
        x1: margin.left,
        x2: width - margin.right,
        y1: position,
        y2: position,
        stroke: "#dfe6ef",
        "stroke-width": 1,
      }),
    );
    svg.append(
      svgElement(
        "text",
        { x: margin.left - 14, y: position + 4, "text-anchor": "end" },
        number(value, 0),
      ),
    );
  }

  const deadlines = new Set(courseData().deadlines);
  windowData.days.forEach((day, index) => {
    if (deadlines.has(day)) {
      svg.append(
        svgElement("line", {
          x1: x(index),
          x2: x(index),
          y1: margin.top,
          y2: margin.top + plotHeight,
          stroke: "#a85151",
          "stroke-width": 1.5,
          "stroke-dasharray": "5 5",
        }),
      );
      svg.append(
        svgElement(
          "text",
          { x: x(index), y: margin.top + 15, "text-anchor": index === 0 ? "start" : index === 6 ? "end" : "middle", fill: "#a85151" },
          "TMA deadline",
        ),
      );
    }

    svg.append(
      svgElement(
        "text",
        { x: x(index), y: height - 20, "text-anchor": "middle" },
        compact ? `D${day}` : `Day ${day}`,
      ),
    );
  });

  state.models.forEach((model) => {
    renderSeries(svg, windowData.predictions[model], x, y,
      ...MODEL_STYLES[model], state.data.modelLabels[model]);
  });
  renderSeries(svg, windowData.actual, x, y, "#17243b", null, "Actual");

  elements.chart.replaceChildren(svg);
  elements.chart.setAttribute(
    "aria-label",
    `${label ? `${label} forecasts and actual` : "Actual"} submissions for ${state.course}, days ${windowData.days[0]} through ${windowData.days.at(-1)}.`,
  );

  const inWindow = courseData().deadlines.filter((day) => windowData.days.includes(day));
  elements.deadlineNote.textContent = inWindow.length
    ? `TMA deadline${inWindow.length > 1 ? "s" : ""} in this window: course day ${inWindow.join(", ")}.`
    : "No TMA deadline falls inside this seven-day window.";
}

function renderTable() {
  const windowData = selectedWindow();
  elements.table.replaceChildren();
  elements.emptySelection.hidden = state.models.length > 0;

  state.models.forEach((model) => {
    const metrics = windowMetrics(windowData.actual, windowData.predictions[model]);
    const row = document.createElement("tr");
    const header = document.createElement("th");
    header.scope = "row";
    header.append(seriesKey(state.data.modelLabels[model], ...MODEL_STYLES[model]));
    row.append(header);
    [
      number(metrics.forecastTotal, 2),
      number(metrics.mae, 2),
      number(metrics.rmse, 2),
      metrics.wape === null ? "—" : `${number(metrics.wape, 2)}%`,
      number(metrics.totalError, 2),
    ].forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    });
    elements.table.append(row);
  });
}

function render() {
  const windowData = selectedWindow();
  elements.chartTitle.textContent = `${state.course}: daily submissions`;
  elements.chartSubtitle.textContent = windowData.origin === -1
    ? "First week · course days 0–6."
    : `Forecast issued after course day ${windowData.origin}; covers days ${windowData.days[0]}–${windowData.days.at(-1)}.`;
  document.querySelector("#naive-note").hidden = !(windowData.naiveFirstDayException && state.models.includes("Naive"));
  elements.previous.disabled = state.windowIndex === 0;
  elements.next.disabled = state.windowIndex === courseData().windows.length - 1;
  elements.window.value = String(state.windowIndex);

  elements.actualTotal.textContent = number(sum(windowData.actual), 0);
  elements.legend.replaceChildren(seriesKey("Actual", "#17243b", null));
  state.models.forEach((model) => elements.legend.append(
    seriesKey(state.data.modelLabels[model], ...MODEL_STYLES[model]),
  ));
  renderChart();
  renderTable();
  updateUrl();
}

function bindEvents() {
  elements.course.addEventListener("change", () => {
    state.course = elements.course.value;
    state.windowIndex = initialWindowIndex(state.course, null);
    populateWindows();
    render();
  });

  elements.models.addEventListener("change", () => {
    state.models = Array.from(elements.models.querySelectorAll("input:checked"),
      (checkbox) => checkbox.value);
    render();
  });

  elements.window.addEventListener("change", () => {
    state.windowIndex = Number(elements.window.value);
    render();
  });

  elements.previous.addEventListener("click", () => {
    state.windowIndex = Math.max(0, state.windowIndex - 1);
    render();
  });

  elements.next.addEventListener("click", () => {
    state.windowIndex = Math.min(
      courseData().windows.length - 1,
      state.windowIndex + 1,
    );
    render();
  });

  elements.copyLink.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      elements.copyLink.textContent = "Link copied";
      elements.copyLink.classList.add("copied");
      window.setTimeout(() => {
        elements.copyLink.textContent = "Copy this view";
        elements.copyLink.classList.remove("copied");
      }, 1800);
    } catch {
      window.prompt("Copy this view URL:", window.location.href);
    }
  });
}

async function start() {
  try {
    const response = await fetch(DATA_URL);
    if (!response.ok) throw new Error(`Data request failed: ${response.status}`);
    state.data = await response.json();
    const mobileLayout = window.matchMedia("(max-width: 680px)");
    const modelPicker = document.querySelector(".model-picker");
    modelPicker.open = !mobileLayout.matches;
    mobileLayout.addEventListener("change", (event) => {
      modelPicker.open = !event.matches;
    });
    populateControls();
    bindEvents();
    render();
  } catch (error) {
    console.error(error);
    elements.chart.innerHTML =
      '<div class="error-message">Forecast data could not be loaded. Serve the docs folder with a local web server or open the deployed GitHub Pages URL.</div>';
    elements.chartSubtitle.textContent = "Data unavailable";
  }
}

start();

let resizeTimer;
window.addEventListener("resize", () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (state.data) renderChart();
  }, 120);
});
