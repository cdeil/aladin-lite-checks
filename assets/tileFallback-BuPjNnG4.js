import"./modulepreload-polyfill-P2Xu9kJm.js";/* empty css             *//* empty css            */import{n as e,t}from"./recording-C3TqvdGh.js";var n=new URL(`./captures/`,document.baseURI),r=document.getElementById(`builds`),i=document.getElementById(`views`),a=document.getElementById(`finding`),o={before:`Before #444`,after:`With #444`,develop:`Develop`};function s(e){if(e==null)return`No value`;let t=e.map(e=>Number(e.toFixed(2)));return`<span class="swatch" style="background:rgb(${t.slice(0,3).join(` `)})"></span>${t.join(` `)}`}async function c(){let{browser:c,revisions:l,cases:u}=await t(n);document.getElementById(`fact`).textContent=`${c.engine} ${c.version} · ${c.cssViewport.join(` × `)} · AIT`;function d(t){for(let e of i.querySelectorAll(`button`))e.setAttribute(`aria-pressed`,String(e.dataset.view===t.id));a.textContent=t.id===`wide`?`All three builds load the 12 base tiles and read blue at the center. Only #444 draws the colors across the sky.`:`At 5°, all three builds draw the same four regions. The center pixel and the probe agree.`,r.replaceChildren();for(let i of e){let e=t[i],a=document.createElement(`figure`);a.className=`shot `+i;let s=l[i];a.innerHTML=`
        <figcaption><span class="build-dot"></span>${o[i]}
          <a href="https://github.com/cds-astro/aladin-lite/commit/${s}"><code>${s.slice(0,7)}</code> ↗</a>
        </figcaption>
        <a class="full"><img width="${c.cssViewport[0]}" height="${c.cssViewport[1]}"></a>
        <dl>
          <div class="primary"><dt>Colored area</dt><dd>${e.filledPercent.toFixed(2)}%</dd></div>
        </dl>`;let u=a.querySelector(`img`);u.alt=`${o[i]}, ${t.fovDegrees}° field, ${e.cellsSeen} of 12 sky regions visible. Open full screenshot.`,u.src=new URL(e.image,n).href,a.querySelector(`.full`).href=u.src,r.append(a)}let u=(n,r)=>`<tr><th scope="row">${n}</th>${e.map(e=>`<td>${r(t[e])}</td>`).join(``)}</tr>`;document.getElementById(`readings`).innerHTML=`
      <thead><tr><th scope="col">Measurement</th>${e.map(e=>`<th scope="col">${o[e]}</th>`).join(``)}</tr></thead>
      <tbody>
        ${u(`Regions visible`,e=>`${e.cellsSeen} / 12`)}
        ${u(`Tiles loaded`,e=>e.tilesLoaded)}
        ${u(`Order-zero tiles`,e=>e.baseTilesLoaded)}
        ${u(`Allsky loaded / requested`,e=>`${e.allskyLoaded} / ${e.allskyRequests}`)}
        ${u(`Center RGB`,e=>s(e.centerPixel))}
        ${u(`Probe RGBA`,e=>s(e.probe))}
      </tbody>`}for(let e of u){let t=document.createElement(`button`);t.type=`button`,t.dataset.view=e.id,t.textContent=`${e.title} · ${e.fovDegrees}°`,t.addEventListener(`click`,()=>{d(e),history.replaceState(null,``,`?view=`+e.id)}),i.append(t)}let f=new URL(location.href).searchParams.get(`view`);d(u.find(e=>e.id===f)??u[0])}c().catch(()=>{a.textContent=`Could not load the measurements. Reload to try again.`});