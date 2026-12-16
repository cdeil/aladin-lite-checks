import {projectionNames, type ProjectionCode} from "../hips-rim/engine.ts";
import {startTiming} from "./timing.ts";
import data from "./recording.json";

const picker = document.querySelector<HTMLSelectElement>("#source")!;
const metric = document.querySelector<HTMLSelectElement>("#metric")!;
const panes = document.querySelector("#panes")!;
const rows = document.querySelector("#comparison")!;
const chart = document.querySelector<SVGSVGElement>("#profile")!;
const band = document.querySelector<HTMLInputElement>("#band")!;
const variants = ["Original", "Rim mesh", "Per pixel"];
const updateTiming = startTiming(variants);
const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });

for (const sample of data.samples) {
  picker.add(new Option(sample.code + " · " + sample.title, sample.id));
}

function show(link = false) {
  const sample = data.samples[picker.selectedIndex];
  if (link) history.replaceState(null, "", "#" + sample.id);
  panes.replaceChildren();
  const locator = document.getElementById("locator")!;
  const round = ["AIT", "MOL", "SIN", "ZEA"].includes(sample.code);
  const wide = sample.code === "AIT" || sample.code === "MOL";
  const dim = wide ? 42 : 21;
  const x = 48 + dim * sample.x;
  const y = 28 - 21 * sample.y;
  locator.style.visibility = sample.id.endsWith("-rotated") ? "hidden" : "visible";
  const box = locator.querySelector("rect")!;
  box.setAttribute("x", String(48 - dim));
  box.setAttribute("width", String(2 * dim));
  box.setAttribute("rx", String(round ? dim : 0));
  box.setAttribute("ry", String(round ? 21 : 0));
  const pin = locator.querySelector("circle")!;
  pin.setAttribute("cx", String(x));
  pin.setAttribute("cy", String(y));
  document.querySelector("#position")!.textContent =
    "ICRS " +
    sample.longitude.toFixed(2) +
    "°, " +
    sample.latitude.toFixed(2) +
    "° · σ " +
    sample.sigma +
    "°";
  const { stats, w, h, valid } = data.projections.find((p) => p.code === sample.code)!;
  const name = projectionNames[sample.code as ProjectionCode];
  document.querySelector("#scope")!.textContent =
    name + " · Original → per pixel at " + w + " × " + h + " · " +
    numbers.format(valid) + " valid pixel centres in the full, unrotated map.";
  const pair = [stats[0], stats[2]];
  document.querySelector("#angle")!.textContent = pair
    .map((s) => numbers.format(s.rms * 3600))
    .join(" → ");
  document.querySelector("#memory")!.textContent = pair
    .map((s) => numbers.format(s.bytes))
    .join(" → ");
  document.querySelector("#missing")!.textContent = pair
    .map((s) => numbers.format(s.missing))
    .join(" → ");
  const hints: Record<string, string> = {
    "rim-north-east": "The original streak covers nearly four times as many bright pixels as the per-pixel image.",
    "rim-north-west": "The original source is barely visible. A small centroid offset can hide a loss of signal.",
    "control": "This spot is inside the rim band, at a normalized radius of 0.9734.",
    "rim-north-east-rotated": "The northeast spot is now near the centre, with 36° rotation and a 162° field of view.",
    "tan-edge": "All three views stretch the spot. The gnomonic projection itself elongates off-axis sources.",
  };
  document.querySelector("#spot")!.textContent = hints[sample.id] ?? "";
  for (const [k, shot] of sample.shots.entries()) {
    const pane = document.createElement("figure");
    const caption = document.createElement("figcaption");
    caption.textContent = variants[k];
    const crop = document.createElement("div");
    crop.className = "crop";
    const img = document.createElement("img");
    img.src = "data:image/png;base64," + shot.png;
    img.alt = sample.code + " " + sample.title + " rendered with " + variants[k];
    img.width = img.height = shot.size;
    const field = ["ZEA", "TAN"].includes(sample.code) ? shot.size : Math.min(48, shot.size);
    img.style.width = (100 * shot.size) / field + "%";
    img.style.height = "auto";
    img.style.left = 50 - (100 * shot.expected[0]) / field + "%";
    img.style.top = 50 - (100 * shot.expected[1]) / field + "%";
    const marker = document.createElement("span");
    marker.setAttribute("aria-hidden", "true");
    crop.append(img, marker);
    const offset = document.createElement("strong");
    const d = shot.metrics.centroidErrorDevicePx;
    offset.textContent = d === null ? "No signal" : d.toFixed(3) + " px";
    const bright = document.createElement("small");
    bright.textContent = shot.metrics.halfMaximumPixels + " bright px";
    pane.append(caption, crop, offset, bright);
    panes.append(pane);
  }
  compare();
  profile();
  updateTiming(sample.code);
}

function profile() {
  const code = data.samples[picker.selectedIndex].code;
  const { stats } = data.projections.find((p) => p.code === code)!;
  document.querySelector("#radial")!.textContent = code + " · Error from centre to rim";
  const w = Math.max(260, Math.round(chart.clientWidth));
  const axis = 52,
    end = w - 12,
    top = 13,
    bottom = 205;
  const x = (t: number) => axis + t * (end - axis);
  const y = (log: number) => top + ((5 - log) / 8) * (bottom - top);
  chart.setAttribute("viewBox", "0 0 " + w + " 236");
  chart.replaceChildren();
  function add(tag: string, attrs: Record<string, number | string>, text?: string) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    if (text) node.textContent = text;
    chart.append(node);
  }
  add("rect", { x: x(0.94), y: top, width: end - x(0.94), height: bottom - top, fill: "#243844" });
  for (let log = -3; log <= 5; log++) {
    add("line", { x1: axis, x2: end, y1: y(log), y2: y(log), stroke: "#314354" });
    add(
      "text",
      { x: axis - 7, y: y(log) + 4, "text-anchor": "end" },
      (10 ** log).toFixed(Math.max(0, -log)),
    );
  }
  for (const [t, text] of [
    [0, "Centre"],
    [0.5, "50%"],
    [1, "Rim"],
  ] as const) {
    add(
      "text",
      { x: x(t), y: 227, "text-anchor": t === 0 ? "start" : t === 1 ? "end" : "middle" },
      text,
    );
  }
  const colors = ["#f0ad88", "#a9c8ff", "#99e9d8"];
  const i = band.valueAsNumber;
  const centre = x((i + 0.5) / stats[0].bins.length);
  const span = (2 * i) + "–" + (2 * i + 2) + "% of radius";
  document.querySelector("#span")!.textContent = span;
  const labels = document.querySelectorAll("#legend b");
  const readings = [];
  add("line", { x1: centre, x2: centre, y1: top, y2: bottom, stroke: "#78909f" });
  for (const [k, item] of stats.entries()) {
    const points = item.bins
      .map((d, i) => x((i + 0.5) / item.bins.length) + "," + y(Math.log10(d * 3600)))
      .join(" ");
    add("polyline", {
      points,
      fill: "none",
      "stroke-width": 2.2,
      stroke: colors[k],
      "stroke-dasharray": ["7 4", "2 3", "none"][k],
      "stroke-linejoin": "round",
    });
    const error = item.bins[i] * 3600;
    add("circle", { cx: centre, cy: y(Math.log10(error)), r: 4, fill: colors[k] });
    labels[k].textContent = numbers.format(error) + "″";
    readings.push(variants[k] + " " + numbers.format(error) + " arcsec");
  }
  band.setAttribute("aria-valuetext", span + ", " + readings.join(", "));
  chart.onclick = event => {
    const fraction = (event.clientX - chart.getBoundingClientRect().left - axis) / (end - axis);
    band.valueAsNumber = Math.floor(fraction * stats[0].bins.length);
    profile();
  };
}

function compare() {
  const selected = data.samples[picker.selectedIndex].code;
  const key = metric.value as
    | "fold"
    | "rms"
    | "peak"
    | "center"
    | "rim"
    | "bytes"
    | "missing"
    | "extra";
  const count = key === "fold" || key === "bytes" || key === "missing" || key === "extra";
  rows.replaceChildren();
  for (const { code, stats } of data.projections) {
    const row = document.createElement("tr");
    if (code === selected) row.className = "selected";
    const title = document.createElement("th");
    title.scope = "row";
    const link = document.createElement("button");
    link.textContent = code;
    link.setAttribute("aria-label", "Show " + code + " source");
    link.onclick = () => {
      picker.selectedIndex = data.samples.findIndex((sample) => sample.code === code);
      show(true);
      picker.focus({ preventScroll: true });
      picker.scrollIntoView({ block: "start" });
    };
    title.append(link);
    row.append(title);
    for (const point of stats) {
      const cell = document.createElement("td");
      const value = point[key];
      cell.textContent = numbers.format(count ? value : value * 3600);
      row.append(cell);
    }
    rows.append(row);
  }
  let note = "One ray per pixel centre at 3200 px wide. Errors use each method’s own covered, valid samples before texture lookup.";
  if (key === "rim" || key === "center") {
    note +=
      " The centre spans the inner half and the rim spans the outer 6% of the radius in normalized projection coordinates. MER, TAN and STG use the larger absolute coordinate.";
  }
  if (key === "bytes")
    note = "Bytes uploaded for vertex and index data. Texture memory stays the same.";
  if (key === "missing")
    note =
      "Valid pixel centres with no ray. AIT and MOL use 3200 × 1600 pixels. Others use 3200 × 3200.";
  if (key === "extra") note = "Pixel centres outside the mathematical domain that received a ray.";
  if (key === "fold")
    note =
      "Adjacent-pixel orientation disagreements at 3200 px wide. A single triple of neighbours can span several mesh triangles. See the ZEA example below.";
  document.querySelector("#meaning")!.textContent = note;
}

picker.onchange = () => show(true);
metric.onchange = compare;
band.oninput = profile;
for (const [id, delta] of [
  ["prev", -1],
  ["next", 1],
] as const) {
  document.getElementById(id)!.onclick = () => {
    picker.selectedIndex = (picker.selectedIndex + delta + picker.length) % picker.length;
    show(true);
  };
}

document.querySelector("#browsers")!.textContent =
  data.viewer.engine +
  " " +
  data.viewer.version +
  " rendered the screenshots and timing runs. " +
  data.directions.engine +
  " " +
  data.directions.version +
  " measured direction errors against an independent double-precision inverse.";
const links = [
  [
    "Original " + data.revisions.before.slice(0, 7),
    "https://github.com/cds-astro/aladin-lite/commit/" + data.revisions.before,
  ],
  [
    "Rim mesh " + data.revisions.after.slice(0, 7),
    "https://github.com/cdeil/aladin-lite/commit/" + data.revisions.after,
  ],
  ["Mesh comparison", "../projection-mesh/?case=polar-south"],
  ["Replay and patches", "https://github.com/cdeil/aladin-lite-checks/tree/main/tools/pixel-rays"],
];
for (const [label, url] of links) {
  const a = document.createElement("a");
  a.href = url;
  a.textContent = label;
  document.querySelector("#sources")!.append(a);
}
function fromLink() {
  const match = data.samples.findIndex((sample) => sample.id === window.location.hash.slice(1));
  if (match >= 0 || !location.hash) picker.selectedIndex = Math.max(0, match);
  show();
}
window.addEventListener("hashchange", fromLink);
fromLink();
new ResizeObserver(profile).observe(chart);
