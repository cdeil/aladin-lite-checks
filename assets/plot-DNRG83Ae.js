var e={mirror:{projection:`TAN`,fov:1,mirrored:!0,roll:27},zero:{projection:`TAN`,fov:1,mirrored:!0,roll:0},control:{projection:`TAN`,fov:1,mirrored:!1,roll:27},tan:{projection:`TAN`,fov:110,mirrored:!1,roll:0},sin:{projection:`SIN`,fov:110,mirrored:!1,roll:0}};function t(e,t){let[n,r]=e[t];return Math.hypot(n-e.viewer[0],r-e.viewer[1])}function n(e){return e<.001?`<0.001`:e.toFixed(e<.1?3:1)}async function r(t){let n=await fetch(new URL(`measurements.json`,t));if(!n.ok)throw Error(`Could not read the PNG measurements`);let{version:r,width:i,height:a,center:o,cases:s}=await n.json();if(r!==`3.9.5`||i!==640||a!==420||o[0]!==125||o[1]!==-17)throw Error(`Unexpected viewer or field`);return Object.entries(e).map(([e,t])=>{let n=s.find(t=>t.id===e);if(!n||n.projection!==t.projection||n.fov!==t.fov||n.mirrored!==t.mirrored||n.roll!==t.roll||n.stars.length!==7||n.stars.some((e,t)=>e.id!==`ABCDEFG`[t]))throw Error(`Unexpected view`);for(let e of[n.header,n.correctedHeader])if(e.CTYPE1!==`RA---`+n.projection||e.CTYPE2!==`DEC--`+n.projection||![e.CDELT1,e.CDELT2,e.LONPOLE].every(Number.isFinite))throw Error(`Unexpected header`);for(let{viewer:e,png:t,exported:r,signOnly:o,corrected:s,sky:c}of n.stars)if(![e,t,r,o,s,c].every(e=>e.length===2&&e.every(Number.isFinite))||![e,t,r,o,s].every(([e,t])=>e>0&&e<i&&t>0&&t<a))throw Error(`Invalid marker`);return n})}var i={B:`right lower`,F:`below`,G:`left lower`};function a(e,n,r,a,o=!1){let s=[],c=[];for(let e of n.stars){let[l,u]=e.viewer,[d,f]=e[a],p=e===r,m=p?`selected`:`other`,h=l<e.exported[0]?`left`:`right`,g=n.id===`mirror`?i[e.id]:void 0,_=n.id===`mirror`&&e.id===`B`?`below`:l<d?`right`:`left`,v=t=>`<text class="${t}">${e.id}</text>`;s.push(`<line class="${m}" x1="${l}" y1="${u}" x2="${d}" y2="${f}"/>`),c.push(`<g class="${m}" data-star="${e.id}">
      <g class="target" transform="translate(${d} ${f})">
        <path d="M0 -10 L10 0 0 10 -10 0 Z"/>
        ${!o&&p&&t(e,a)>85?v(_):``}
        <circle class="hit" r="23"/>
      </g>
      <g class="source" transform="translate(${l} ${u})">
        ${p?`<circle class="halo" r="15"/>`:``}
        <circle class="star" r="5"/>
        ${o?``:v(g??h)}
        <circle class="hit" r="23"/>
      </g>
    </g>`)}e.innerHTML=`
    <path class="grid" d="M80 0V420 M160 0V420 M240 0V420 M320 0V420 M400 0V420 M480 0V420 M560 0V420
      M0 70H640 M0 140H640 M0 210H640 M0 280H640 M0 350H640"/>
    <path class="centre" d="M311 210h18 M320 201v18"/>
    ${o?``:`<g class="scale" transform="translate(22 394)">
      <path d="M0 -5V5 M0 0H100 M100 -5V5"/><text x="50" y="-13">100 px</text>
    </g>`}
    ${s.join(``)}
    ${c.join(``)}`}export{n as i,r as n,t as r,a as t};