import{c as e,d as t,i as n,l as r,n as i,o as a,s as o,u as s}from"./overview-data-DHyB_hoD.js";var c=`    <section class="capture-section" aria-labelledby="capture-title">
      <div class="section-top">
        <div>
          <p class="eyebrow">WebKit captures · synthetic sky</p>
          <h2 id="capture-title">The same compact source</h2>
        </div>
        <div class="capture-top-right"><span class="mode-badge"><span aria-hidden="true"></span> Matched pixel crops</span></div>
      </div>

      <div class="capture-layout">
        <div class="shot-pair" id="shot-pair">
          <figure class="shot before">
            <figcaption><span class="build-dot"></span> Before <code id="shot-before-rev"></code></figcaption>
            <div class="shot-viewport"><img id="shot-before" alt=""><span class="shot-reticle" aria-hidden="true"></span></div>
          </figure>
          <figure class="shot after">
            <figcaption><span class="build-dot"></span> With fix <code id="shot-after-rev"></code></figcaption>
            <div class="shot-viewport"><img id="shot-after" alt=""><span class="shot-reticle" aria-hidden="true"></span></div>
          </figure>
        </div>

        <div class="case-panel">
          <div class="case-head"><p class="eyebrow">Location</p><a id="case-link" class="permalink" href="./" aria-label="Link to this capture">Permalink <span aria-hidden="true">↗</span></a></div>
          <div class="case-list" id="cases" role="group" aria-label="Capture location"></div>
          <div class="case-detail" id="case-detail" aria-live="polite">
            <div class="capture-metric" id="capture-metric" hidden><strong id="centroid-metric"></strong><span>Centroid offset in device pixels</span></div>
            <strong id="case-location"></strong>
            <p id="case-description">Loading matched Aladin Lite screenshots…</p>
          </div>
        </div>
      </div>
    </section>

    <section class="analysis-section" id="inspect" aria-labelledby="maps-title">
      <div class="section-top">
        <div>
          <p class="eyebrow">Mesh measurement</p>
          <h2 id="maps-title">Direction error across the sky</h2>
        </div>
        <p id="projection-status" class="projection-status" aria-live="polite"></p>
      </div>
      <div class="projection-tabs" role="group" aria-label="Projection" id="projections"></div>
      <div class="map-toolbar">
        <p id="map-hint">Pick a point on either map to inspect the same location in both builds.</p>
        <div id="map-modes" role="group" aria-label="Map layer" class="segmented">
          <button type="button" data-layer="error" aria-pressed="true">Error</button>
          <button type="button" data-layer="difference" aria-pressed="false">Difference</button>
          <button type="button" data-layer="reversals" aria-pressed="false">Reversals</button>
          <button type="button" data-layer="coverage" aria-pressed="false" hidden>Coverage</button>
        </div>
      </div>
      <div id="maps" class="map-pair" aria-busy="true">
        <figure class="map before">
          <figcaption><span class="build-dot"></span><span id="map-title-before">Before</span><strong id="rms-before">—</strong><small id="metric-before">RMS error</small></figcaption>
          <div class="map-stage"><canvas id="map-before" tabindex="0" aria-label="Before direction error map" aria-describedby="map-hint keyboard-hint"></canvas><div class="map-overlay" data-map="before" aria-hidden="true"></div></div>
        </figure>
        <figure class="map after">
          <figcaption><span class="build-dot"></span><span id="map-title-after">With fix</span><strong id="rms-after">—</strong><small id="metric-after">RMS error</small></figcaption>
          <div class="map-stage"><canvas id="map-after" tabindex="0" aria-label="With fix direction error map" aria-describedby="map-hint keyboard-hint"></canvas><div class="map-overlay" data-map="after" aria-hidden="true"></div></div>
        </figure>
      </div>
      <p id="keyboard-hint" class="visually-hidden">Use the arrow keys to move. Hold Shift to move in larger steps.</p>
      <p class="load-status" id="map-load" role="status">Loading the recorded meshes…</p>

      <div class="map-note-row">
        <div class="legend">
          <div class="legend-top"><span id="legend-title">Angular separation</span><span id="legend-unit">Degrees · shared scale</span></div>
          <div class="legend-ramp" id="legend-ramp"></div>
          <div class="legend-labels" id="legend-labels" aria-hidden="true"></div>
        </div>
        <dl class="map-stats">
          <div><dt>Improved</dt><dd id="stat-improved">—</dd></div>
          <div><dt>Higher error</dt><dd id="stat-worse">—</dd></div>
          <div><dt>Unchanged</dt><dd id="stat-unchanged">—</dd></div>
        </dl>
      </div>
      <p id="coverage-note" class="fineprint"></p>

      <section class="rim-profile" id="rim-profile" aria-labelledby="profile-title" hidden>
        <div class="section-top">
          <h3 id="profile-title">Unwrapped rim</h3>
          <p class="fineprint">The outer 6% of the projected radius, from the edge at the top inward.</p>
        </div>
        <div class="rim-layout">
          <div class="rim-labels" id="rim-labels" aria-hidden="true"><span>Right</span><span>South</span><span>Left</span><span>North</span><span>Right</span></div>
          <div class="rim-band before">
            <span id="rim-before-label"><i class="build-dot"></i> Before</span>
            <div class="rim-canvas"><canvas id="profile-before" tabindex="0" aria-label="Before unwrapped rim"></canvas><i class="rim-marker" hidden></i></div>
          </div>
          <div class="rim-band after" id="rim-after-band">
            <span><i class="build-dot"></i> With fix</span>
            <div class="rim-canvas"><canvas id="profile-after" tabindex="0" aria-label="With fix unwrapped rim"></canvas><i class="rim-marker" hidden></i></div>
          </div>
        </div>
        <div class="fineprint polar-summary" id="polar-summary" hidden></div>
      </section>

      <section class="local-section" aria-labelledby="local-title">
        <div class="section-top">
          <div><p class="eyebrow">Local inspection</p><h3 id="local-title">Inspect the selected point</h3></div>
          <div class="segmented" id="zoom-levels" role="group" aria-label="Local inspection magnification">
            <button type="button" data-zoom="4" aria-pressed="false">4×</button>
            <button type="button" data-zoom="12" aria-pressed="true">12×</button>
            <button type="button" data-zoom="32" aria-pressed="false">32×</button>
          </div>
        </div>
        <div class="local-layout">
          <div class="local-data">
            <p id="point-coordinates">Select a point on the maps.</p>
            <dl class="point-values" id="point-values" aria-live="polite">
              <div><dt>Before</dt><dd id="point-before">—</dd></div>
              <div><dt>With fix</dt><dd id="point-after">—</dd></div>
              <div><dt>Change</dt><dd id="point-delta">—</dd></div>
            </dl>
            <p class="fineprint" id="pattern-note">A simulated Gaussian source rendered from the sampled sky directions. The three crops share the same center, size and contrast.</p>
            <p class="fineprint" id="point-context"></p>
          </div>
          <div class="pattern-grid" id="patterns">
            <figure><figcaption>Ideal</figcaption><canvas id="pattern-ideal" aria-label="Ideal simulated source"></canvas></figure>
            <figure><figcaption>Before</figcaption><canvas id="pattern-before" aria-label="Before simulated source"></canvas></figure>
            <figure><figcaption>With fix</figcaption><canvas id="pattern-after" aria-label="With fix simulated source"></canvas></figure>
          </div>
        </div>
      </section>
    </section>
`,l=.94,u=.9995,d=.25;function f(e){return(e%1+1)%1}var p=class{section;#e;#t=l;#n;#r;#i;#a;constructor(e,t){this.section=e,this.#r=e.querySelector(`#profile-before`),this.#i=e.querySelector(`#profile-after`),this.#a=[...e.querySelectorAll(`.rim-marker`)];let n=(e,n)=>{if(!this.#e)return;let[r,i]=this.#e.clipAt(f(e+d),Math.max(0,Math.min(1,n)));t({x:r,y:i})};for(let e of[this.#r,this.#i])e.addEventListener(`pointerdown`,t=>{if(t.button!==0)return;e.setPointerCapture(t.pointerId);let r=e.getBoundingClientRect();n((t.clientX-r.left)/r.width,(t.clientY-r.top)/r.height)}),e.addEventListener(`pointermove`,t=>{if(!e.hasPointerCapture(t.pointerId))return;let r=e.getBoundingClientRect();n((t.clientX-r.left)/r.width,(t.clientY-r.top)/r.height)}),e.addEventListener(`keydown`,e=>{let t={ArrowLeft:[-.008,0],ArrowRight:[.008,0],ArrowUp:[0,-.035],ArrowDown:[0,.035]}[e.key];if(!t)return;e.preventDefault();let r=this.#a[0],i=r.hidden?.25:parseFloat(r.style.left)/100,a=r.hidden?.5:parseFloat(r.style.top)/100;n(i+t[0],a+t[1])})}show(e,t,n,r){let i=t===`coverage`,a=i?u:l;if(this.#n!==e||a!==this.#t){this.#n=e,this.#t=a,this.#e=s(e,{minRadius:a}),this.section.classList.toggle(`coverage`,i);let t=i?`0.05%`:`6%`;this.section.querySelector(`.section-top .fineprint`).textContent=`The outer ${t} of the projected radius, from the edge at the top inward.`}let o=this.#e,c=[[this.#r,t],[this.#i,n]];this.section.hidden=!1,this.section.querySelector(`#rim-after-band`).hidden=n===void 0,this.section.querySelector(`#rim-before-label`).lastChild.textContent=t===`difference`?` Change`:t===`coverage`?` Coverage`:` Before`,this.#r.setAttribute(`aria-label`,t===`difference`?`Signed change across the unwrapped rim`:t===`coverage`?`Coverage across the unwrapped rim`:`Before unwrapped rim`);for(let[e,t]of c){if(!t)continue;let n=o.raster.paint(t,{maxDegrees:r});e.width=n.width,e.height=n.height;let i=e.getContext(`2d`),a=Math.round(n.width*d);i?.putImageData(n,-a,0),i?.putImageData(n,n.width-a,0)}}point(e){let t=Math.hypot(e.x,e.y),n=f(Math.atan2(e.x,e.y)/(Math.PI*2)-d),r=(1-t)/(1-this.#t);for(let e of this.#a)e.hidden=r<0||r>1,e.style.left=`${n*100}%`,e.style.top=`${r*100}%`}},ee={AIT:1,TAN:.09,STG:.045,MER:1.8,SIN:7,ZEA:14,MOL:3.6};function m(e){let t=document.getElementById(e);if(!t)throw Error(`Missing page element ${e}`);return t}function h(e){return n.some(t=>e===t)}function g(e,t){return e===`error`||e===`difference`||e===`reversals`||t&&e===`coverage`}function _(e){let t=e.get(`x`),n=e.get(`y`);if(t===null||n===null||t===``||n===``)return;let r={x:Number(t),y:Number(n)};if(Math.abs(r.x)<=1&&Math.abs(r.y)<=1)return r}function v(e,t){for(let n of e)n.setAttribute(`aria-pressed`,String(t(n)))}function y(e){return Number.isFinite(e)?e===0?`0°`:Math.abs(e)<.001?`${e.toPrecision(2)}°`:`${e.toFixed(Math.abs(e)<.1?3:2)}°`:`—`}function b(e,t){return`${e<0?`−`:`+`}${Math.abs(e).toFixed(t)}`}function x(s){let{folder:l,compareGeometry:u}=s,d=m(`viewer`);d.innerHTML=c,u&&(d.prepend(m(`projections`)),d.querySelector(`[data-layer="coverage"]`).hidden=!1);for(let e of[`before`,`after`])m(`shot-${e}-rev`).textContent=s.revisions[e].slice(0,7);let f=new URLSearchParams(location.search),x=m(`maps`),S=m(`map-load`),C=m(`map-before`),w=m(`map-after`),T=m(`rim-profile`),E=new p(T,e=>{$(e),K()}),te=m(`map-modes`).querySelectorAll(`button`),D=m(`zoom-levels`).querySelectorAll(`button`),O=m(`cases`),k=m(`projections`),A=new Map,j=new Map,M=f.get(`projection`),N=f.get(`view`),ne=f.get(`case`)??s.defaultCase,re=s.cases.find(e=>e.id===ne),P=_(f),F=h(M)?M:re?.projection??`AIT`,I=g(N,u)?N:oe(ne),L=[],R,z=P??{x:0,y:0},B=12,V,H,U=0,W=0;function G(e){let t=new URL(location.pathname,location.origin);return e?t.searchParams.set(`case`,e.id):(R&&R.id!==s.defaultCase&&t.searchParams.set(`case`,R.id),t.searchParams.set(`projection`,F),t.searchParams.set(`view`,I),t.searchParams.set(`x`,z.x.toFixed(7)),t.searchParams.set(`y`,z.y.toFixed(7))),t}function K(e){history.replaceState(null,``,G(e))}function ie(e,t){let n=m(`shot-${e}`);n.alt=`${t.title} synthetic source ${e===`before`?`before the fix`:`with the fix`}`,n.src=new URL(t[e],l).href}function ae(e){R=e,ie(`before`,e),ie(`after`,e),v(O.querySelectorAll(`button`),t=>t.dataset.case===e.id);let t=m(`case-link`);t.href=G(e).href,m(`case-location`).textContent=`α ${e.longitude.toFixed(2)}°   δ ${b(e.latitude,2)}°`,m(`case-description`).textContent=s.description(e);for(let t of document.querySelectorAll(`.shot-viewport`))t.style.setProperty(`--capture-x`,String((e.center[0]-e.width/2)/e.width)),t.style.setProperty(`--capture-y`,String((e.center[1]-e.height/2)/e.height));let n=e.pixelMetrics.before.centroidErrorDevicePx,r=e.pixelMetrics.after.centroidErrorDevicePx,i=m(`capture-metric`),a=m(`centroid-metric`);if(e.pixelMetrics.pixelsIdentical)a.textContent=`Identical pixels`,i.querySelector(`span`).textContent=u?`Control projection`:`Interior control`,i.hidden=!1;else if(n!==null&&r!==null){let t=e.id===`rim-north-west`;a.textContent=t?`Source recovered`:`${n.toFixed(1)} → ${r.toFixed(1)} px`,i.querySelector(`span`).textContent=t?`Same input, clearly visible with the fix`:`Centroid offset in device pixels`,i.hidden=!1}else i.hidden=!0}function oe(e){return!u&&e?.startsWith(`polar-`)?`difference`:`error`}function se(e){ae(e),z={x:e.x,y:e.y},I=oe(e.id),K(e),F!==e.projection||!V?Z(e.projection):(Y(),Q())}function ce(e,t){if(L=s.cases.filter(t=>!u||t.projection===e),O.replaceChildren(),d.querySelector(`.capture-section`).hidden=u&&!L.length,R=void 0,!L.length){m(`case-description`).textContent=`The matched browser captures could not be loaded.`;return}for(let e of L){let t=document.createElement(`button`);t.type=`button`,t.dataset.case=e.id,t.textContent=s.label(e),t.addEventListener(`click`,()=>se(e)),O.append(t)}let n=t&&L.includes(t)?t:L[0];ae(n),n.projection===e&&(z={x:n.x,y:n.y})}function q(e,t,n,r=1){e.width=t.width,e.height=t.height,e.getContext(`2d`)?.putImageData(t.paint(n,{maxDegrees:r}),0,0)}function le(e){return`linear-gradient(90deg, ${Array.from({length:21},(t,n)=>`rgb(${e(n/20).slice(0,3).map(Math.round).join(` `)}) ${n*5}%`).join(`, `)})`}function J(e,t,n,r){m(`legend-title`).textContent=e,m(`legend-unit`).textContent=t,m(`legend-ramp`).style.background=n,m(`legend-labels`).replaceChildren(...r.map(e=>{let t=document.createElement(`span`);return t.textContent=e,t}))}function Y(){v(te,e=>e.dataset.layer===I);let e=I===`difference`||I===`coverage`;if(m(`map-title-before`).textContent=I===`difference`?`With fix − before`:I===`coverage`?`Coverage change`:`Before`,m(`map-hint`).textContent=I===`coverage`?`Each color marks whether a mesh covers a point inside the projection.`:I===`difference`?F===`AIT`&&!u?`Orange marks higher error with the fix, including near the poles.`:`Orange marks higher error with the fix.`:I===`reversals`?`Coral triangles reverse the local orientation of the sky.`:`Select or drag on either map to inspect both builds. East is left.`,w.parentElement.parentElement.hidden=e,x.classList.toggle(`one-map`,e),C.setAttribute(`aria-label`,e?I===`coverage`?`Coverage change`:`Signed change in angular error`:`Before ${I} map`),w.setAttribute(`aria-label`,`With fix ${I} map`),!H||!V)return;let{before:n,after:r,improved:i,worse:s,unchanged:c,covered:l,domain:d,gained:f,lost:p}=H.stats,h=e=>{if(!l)return`—`;let t=100*e/l;return t>0&&t<.01?`<0.01%`:t<100&&t>99.99?`>99.99%`:`${Math.round(t*100)/100}%`};m(`stat-improved`).textContent=h(i),m(`stat-worse`).textContent=h(s),m(`stat-unchanged`).textContent=h(c);let g=I===`reversals`?`reversed triangles`:`RMS error`;m(`metric-before`).textContent=e?``:g,m(`metric-after`).textContent=g,m(`rms-before`).textContent=e?``:I===`reversals`?String(V.stats.beforeReversals):y(n.rms),m(`rms-after`).textContent=I===`reversals`?String(V.stats.afterReversals):y(r.rms);let _=new Intl.NumberFormat(`en`).format(l),b=`${H.width} × ${H.height} grid`;m(`coverage-note`).textContent=u?`${_} common samples · ${b} · ${f} gained · ${p} lost · ${d-l-f-p} missed by both`:`${_} sampled positions inside the recorded mesh · ${b}`,T.hidden=!t(F);let S=!T.hidden,D=F===`AIT`||F===`MOL`,O=m(`rim-labels`).children;if(O[1].textContent=D?`South`:`Bottom`,O[3].textContent=D?`North`:`Top`,I===`coverage`){for(let e of[`lost`,`gained`]){let t=H.examples[e];if(!t)continue;let n=document.createElement(`button`);n.type=`button`,n.className=`text-link`,n.textContent=`Inspect a ${e} sample`,n.addEventListener(`click`,()=>{$(t),K(),m(`point-values`).scrollIntoView({block:`center`})}),m(`coverage-note`).append(n)}q(C,H,`coverage`),S&&E.show(V,`coverage`,void 0,1),J(`Sample coverage`,``,`linear-gradient(90deg, #55dbe2 25%, #0f162b 25% 50%, #f97782 50% 75%, #ff9d59 75%)`,[`Gained`,`Both`,`Neither`,`Lost`])}else if(I===`difference`){let e=u?ee[F]:.6;q(C,H,`difference`,e),S&&E.show(V,`difference`,void 0,e),J(`Change in angular error`,`Degrees`,le(e=>a(2*e-1,1)),[`≤ −${e}°`,`0°`,`≥ +${e}°`])}else if(I===`reversals`)q(C,H,`before-reversals`),q(w,H,`after-reversals`),S&&E.show(V,`before-reversals`,`after-reversals`,1),J(`Triangle orientation`,``,`linear-gradient(90deg, #0f162b 50%, #f97782 50%)`,[`Forward`,`Reversed`]);else{let e=ee[F];q(C,H,`before`,e),q(w,H,`after`,e),S&&E.show(V,`before`,`after`,e);let t=Math.max(n.max,r.max)>e;J(`Angular separation`,`Degrees · shared scale`,le(e=>o(e,1)),[y(0),y(e/4),y(e/2),y(3*e/4),`${t?`≥ `:``}${y(e)}`])}}function X(e){e.getContext(`2d`)?.clearRect(0,0,e.width,e.height)}async function Z(t){F=t,s.onProjection(t);let n=++U;V=void 0,H=void 0,x.style.setProperty(`--map-ratio`,String(e(t))),x.setAttribute(`aria-busy`,`true`),v(k.querySelectorAll(`button`),e=>e.dataset.projection===t),m(`projection-status`).textContent=r[t],T.hidden=!0,S.textContent=`Loading the recorded meshes…`;for(let e of[`rms-before`,`rms-after`,`stat-improved`,`stat-worse`,`stat-unchanged`])m(e).textContent=`—`;m(`coverage-note`).textContent=``,m(`legend-ramp`).style.background=``,m(`legend-labels`).replaceChildren(),X(C),X(w),Y(),Q();try{let r=A.get(t);r||(r=s.load(t),A.set(t,r));let a=await r;if(n!==U)return;V=a,H=j.get(t),H||(H=V.rasterize(i,640,640/e(t)),j.set(t,H));let o=V.stats.changedTriangles;m(`projection-status`).textContent=u?`${V.stats.triangles.toLocaleString(`en`)} → ${V.stats.afterTriangles.toLocaleString(`en`)} triangles`:o?`${o.toLocaleString(`en`)} triangles changed`:`Recorded meshes identical`,S.textContent=``,Y(),Q()}catch{if(A.delete(t),n!==U)return;S.textContent=`The ${t} mesh could not be loaded. Select the projection to retry.`}finally{n===U&&x.setAttribute(`aria-busy`,`false`)}}function ue(e,t){let n=document.createElement(`span`);return n.className=t?`map-marker selection`:`map-marker`,n.style.left=`${(e.x+1)*50}%`,n.style.top=`${(1-e.y)*50}%`,n}function de(){let t=m(`pattern-ideal`),n=m(`pattern-before`),r=m(`pattern-after`),i=z,a=V;if(!a||!a.sample(i.x,i.y)){[t,n,r].forEach(X);return}let o=.42/B,s=o/e(F),c=a.rasterize({left:i.x-s,right:i.x+s,top:i.y+o,bottom:i.y-o},152,152),l={...i,sigmaDegrees:R?.sigmaDegrees??.16},u=[[t,`ideal-pattern`],[n,`before-pattern`],[r,`after-pattern`]];for(let[e,t]of u)e.width=c.width,e.height=c.height,e.getContext(`2d`)?.putImageData(c.paint(t,{pattern:l}),0,0);m(`pattern-note`).textContent=`Simulated source with a ${l.sigmaDegrees}° Gaussian width. All three views share the same center, field and contrast.`}function Q(){let e=V?.sample(z.x,z.y),n=e?.before,r=e?.after;m(`point-coordinates`).textContent=`Screen x ${b(z.x,5)}   y ${b(z.y,5)}`;for(let e of document.querySelectorAll(`.map-overlay`))e.replaceChildren(...L.filter(e=>e.projection===F).map(e=>ue(e,!1)),ue(z,!0));m(`point-before`).textContent=n?y(n.error):`—`,m(`point-after`).textContent=r?y(r.error):`—`;let i=n&&r?r.error-n.error:NaN,a=m(`point-delta`);a.textContent=n&&r?`${i>0?`+`:i<0?`−`:``}${y(Math.abs(i))}`:`—`,a.classList.toggle(`worse`,i>0),a.classList.toggle(`better`,i<0),m(`point-context`).textContent=V?e?!n&&!r?`Neither mesh covers this point.`:n?r?n.triangle.ratio<-1e-9&&r.triangle.ratio>=-1e-9?`The fix restores the triangle’s orientation.`:r.triangle.ratio<-1e-9?`The triangle has reversed orientation with the fix.`:``:`Only the original mesh covers this point.`:`Only the new mesh covers this point.`:`This point is outside the projection.`:``,t(F)&&V&&E.point(z),cancelAnimationFrame(W),W=requestAnimationFrame(de)}function fe(e){return Math.max(-1,Math.min(1,e))}function $(e){z={x:fe(e.x),y:fe(e.y)},Q()}function pe(e,t){let n=t.getBoundingClientRect(),r=2*(e.clientX-n.left)/n.width-1,i=1-2*(e.clientY-n.top)/n.height,a=e=>Math.hypot((e.x-r)*n.width,(e.y-i)*n.height),o=L.find(e=>e.projection===F&&a(e)<16);return o?{x:o.x,y:o.y}:{x:r,y:i}}for(let e of[C,w])e.addEventListener(`pointerdown`,t=>{t.button===0&&(e.setPointerCapture(t.pointerId),$(pe(t,e)))}),e.addEventListener(`pointermove`,t=>{e.hasPointerCapture(t.pointerId)&&$(pe(t,e))}),e.addEventListener(`pointerup`,t=>{e.hasPointerCapture(t.pointerId)&&K()}),e.addEventListener(`keydown`,e=>{let t=e.shiftKey?.05:.008,n={ArrowLeft:{x:-t,y:0},ArrowRight:{x:t,y:0},ArrowUp:{x:0,y:t},ArrowDown:{x:0,y:-t}}[e.key];n&&(e.preventDefault(),$({x:z.x+n.x,y:z.y+n.y}),K())});let me=u?[`AIT`,`MOL`,`SIN`,`ZEA`,`MER`,`TAN`,`STG`]:[`AIT`,...n.filter(e=>e!==`AIT`)];for(let e of me){let t=document.createElement(`button`),n=document.createElement(`strong`),i=document.createElement(`span`);n.textContent=e,i.textContent=r[e],t.type=`button`,t.dataset.projection=e,t.setAttribute(`aria-label`,`${e} ${r[e]}`),t.append(n,i),t.addEventListener(`click`,()=>{e!==F&&(z=e===R?.projection?{x:R.x,y:R.y}:{x:0,y:0},u&&ce(e),I=`error`),Z(e),K()}),k.append(t)}for(let e of te)e.addEventListener(`click`,()=>{let t=e.dataset.layer??null;g(t,u)&&(I=t,Y(),Q(),K())});for(let e of D)e.addEventListener(`click`,()=>{B=Number(e.dataset.zoom),v(D,e=>Number(e.dataset.zoom)===B),Q()});return ce(F,re),P&&(z=P),Z(F).then(()=>{location.hash===`#inspect`&&m(`inspect`).scrollIntoView()})}export{x as t};