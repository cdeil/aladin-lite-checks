import"./modulepreload-polyfill-P2Xu9kJm.js";/* empty css             *//* empty css            */import{n as e,t}from"./captures-BEofaKjL.js";import{n}from"./engine-C6DKw7A9.js";import{t as r}from"./viewer-CJHcXaI7.js";import{t as i}from"./overview-data-CNxryJzr.js";var a={"rim-north-east":`Rim streak`,"rim-north-west":`Faint source`,"rim-south-east":`Southeast rim`,"rim-south-west":`Southwest rim`,"polar-north":`North polar cap`,"polar-south":`South polar cap`,control:`Rim control`},o={"rim-north-east":`The rim streak returns to a compact source near its expected position.`,"rim-north-west":`The source is barely visible before the fix. Its red signal is more than 20 times stronger in the fixed crop.`,"rim-south-east":`The fix brings a displaced source back close to its expected position.`,"rim-south-west":`On the opposite rim, the displaced source also returns to its expected position.`,"polar-north":`The source centroid moves farther from its expected position. The difference map shows which areas gain and lose accuracy.`,"polar-south":`The source centroid also moves farther from its expected position in the south.`,control:`The two crops are pixel-identical at normalized radius 0.9734, in the outer 6% of the map.`},s=new URL(`./captures/`,document.baseURI),c=Object.keys(a),l=await e(s).catch(()=>[]);l.sort((e,t)=>c.indexOf(e.id)-c.indexOf(t.id)),r({folder:s,cases:l,defaultCase:t,compareGeometry:!1,revisions:{before:`7cf8b0f`,after:`25642c0`},load:e=>n.load(e,s.href),label:e=>a[e.id]??e.title,description:e=>o[e.id]??e.description,onProjection(e){let t=document.getElementById(`polar-summary`);t.hidden=e!==`AIT`,t.innerHTML=`Within 5° of either pole, RMS error fell while 40% of covered samples had higher error on the 3200 × 1600 grid. <a class="text-link" href="https://github.com/cdeil/aladin-lite-checks/blob/main/tools/capture/README.md#polar-cap-ray-errors">View both polar caps <span aria-hidden="true">↗</span></a>`}});var u={AIT:`Hammer–Aitoff`,TAN:`Gnomonic`,STG:`Stereographic`,MER:`Mercator`,SIN:`Orthographic`,ZEA:`Lambert equal-area`,MOL:`Mollweide`},d={rms:Math.max(...i.flatMap(e=>[e.before.rms,e.after.rms])),peak:Math.max(...i.flatMap(e=>[e.before.peak,e.after.peak])),reversals:Math.max(...i.flatMap(e=>[e.before.reversals,e.after.reversals]))};function f(e,t,n){let r=t!==n,i=t=>e===`reversals`?String(t):t.toFixed(3),a=r?`${i(t)} → ${i(n)}`:i(t),o=`<span class="overview-bar-before" style="--value:${100*t/d[e]}%"></span>`,s=`<span class="overview-bar-after" style="--value:${100*n/d[e]}%"></span>`;return`<td class="${e===`reversals`&&n>0?`overview-existing`:``}">
    <span class="overview-number">${a}</span>
    <div class="overview-bar ${r?`overview-bar-pair`:`overview-bar-same`}" aria-hidden="true">
      ${r?o:``}${s}
    </div>
  </td>`}var p=[...i].sort((e,t)=>Number(t.code===`AIT`)-Number(e.code===`AIT`)),m=document.createElement(`section`);m.className=`projection-overview`,m.id=`projection-overview`,m.setAttribute(`aria-labelledby`,`projection-overview-title`),m.innerHTML=`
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
        ${p.map(({code:e,before:t,after:n})=>`
          <tr class="${e===`AIT`?`overview-changed`:``}">
            <th scope="row">
              <button type="button" data-open-projection="${e}" aria-label="Inspect ${e} ${u[e]}">
                <strong>${e}</strong><span>${u[e]}</span><span class="overview-arrow" aria-hidden="true">↗</span>
              </button>
            </th>
            ${f(`rms`,t.rms,n.rms)}
            ${f(`peak`,t.peak,n.peak)}
            ${f(`reversals`,t.reversals,n.reversals)}
          </tr>`).join(``)}
      </tbody>
    </table>
  </div>
  <p class="fineprint overview-footnote">Only AIT changed. SIN, ZEA and MOL retain their existing reversals.
    Reversal counts cover the full mesh.</p>`,document.getElementById(`method`)?.before(m),m.addEventListener(`click`,e=>{if(!(e.target instanceof Element))return;let t=e.target.closest(`[data-open-projection]`)?.dataset.openProjection;if(!t)return;let n=document.querySelector(`#projections button[data-projection="${t}"]`);n&&(n.click(),n.focus({preventScroll:!0}),document.getElementById(`inspect`)?.scrollIntoView({block:`start`}))});