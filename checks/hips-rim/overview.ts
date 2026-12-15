import data from "./overview-data.json";
import "./overview.css";

const names: Record<string, string> = {
  AIT: "Hammer–Aitoff", TAN: "Gnomonic", STG: "Stereographic", MER: "Mercator",
  SIN: "Orthographic", ZEA: "Lambert equal-area", MOL: "Mollweide",
};
type Metric = "rms" | "peak" | "reversals";
const maxima = {
  rms: Math.max(...data.flatMap(row => [row.before.rms, row.after.rms])),
  peak: Math.max(...data.flatMap(row => [row.before.peak, row.after.peak])),
  reversals: Math.max(...data.flatMap(row => [row.before.reversals, row.after.reversals])),
};

function metricCell(metric: Metric, before: number, after: number) {
  const changed = before !== after;
  const format = (value: number) => metric === "reversals" ? String(value) : value.toFixed(3);
  const label = changed ? `${format(before)} → ${format(after)}` : format(before);
  const beforeBar = `<span class="overview-bar-before" style="--value:${100 * before / maxima[metric]}%"></span>`;
  const afterBar = `<span class="overview-bar-after" style="--value:${100 * after / maxima[metric]}%"></span>`;
  return `<td class="${metric === "reversals" && after > 0 ? "overview-existing" : ""}">
    <span class="overview-number">${label}</span>
    <div class="overview-bar ${changed ? "overview-bar-pair" : "overview-bar-same"}" aria-hidden="true">
      ${changed ? beforeBar : ""}${afterBar}
    </div>
  </td>`;
}

const rows = [...data].sort((a, b) => Number(b.code === "AIT") - Number(a.code === "AIT"));
const section = document.createElement("section");
section.className = "projection-overview";
section.id = "projection-overview";
section.setAttribute("aria-labelledby", "projection-overview-title");
section.innerHTML = `
  <div class="section-top">
    <h2 id="projection-overview-title">Compare all seven projections</h2>
    <p class="fineprint">640 samples across each map</p>
  </div>
  <div class="overview-frame">
    <table>
      <thead>
        <tr><th scope="col">Projection</th><th scope="col">RMS error (°)</th>
          <th scope="col">Peak error (°)</th><th scope="col">Reversals</th></tr>
      </thead>
      <tbody>
        ${rows.map(({code, before, after}) => `
          <tr class="${code === "AIT" ? "overview-changed" : ""}">
            <th scope="row">
              <button type="button" data-open-projection="${code}" aria-label="Inspect ${code} ${names[code]}">
                <strong>${code}</strong><span>${names[code]}</span><span class="overview-arrow" aria-hidden="true">↗</span>
              </button>
            </th>
            ${metricCell("rms", before.rms, after.rms)}
            ${metricCell("peak", before.peak, after.peak)}
            ${metricCell("reversals", before.reversals, after.reversals)}
          </tr>`).join("")}
      </tbody>
    </table>
  </div>
  <p class="fineprint overview-footnote">Only AIT changed. SIN, ZEA and MOL retain their existing reversals.
    Reversal counts cover the full mesh.</p>`;

document.getElementById("method")?.before(section);
section.addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  const code = event.target.closest<HTMLButtonElement>("[data-open-projection]")?.dataset.openProjection;
  if (!code) return;
  const tab = document.querySelector<HTMLButtonElement>(`#projections button[data-projection="${code}"]`);
  if (!tab) return;
  tab.click();
  tab.focus({preventScroll: true});
  document.getElementById("inspect")?.scrollIntoView({block: "start"});
});
