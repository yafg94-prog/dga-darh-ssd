/* Consolida CSV SSD de 2026 sin red. Ejecutar en Chrome, contexto top.
   Seleccionar TODOS los CSV base, no los de revision ni candidatos.
   Incluye informes con referencias DARH, unidades equivalentes o codigos
   ND NR UA VPC VT VP VC DE PT VUC, independientemente del origen.
*/
(async()=>{'use strict';
const regions=['ARICA_Y_PARINACOTA','TARAPACA','ANTOFAGASTA','ATACAMA','COQUIMBO','VALPARAISO','METROPOLITANA','OHIGGINS','MAULE','NUBLE','BIOBIO','ARAUCANIA','LOS_RIOS','LOS_LAGOS','AYSEN','MAGALLANES'];
const aliases={proc:['N° Proc.','Nro Proceso'],fecha:['F.Doc'],tipo:['Tipo Doc.'],asunto:['Asunto'],origen:['Originado'],destino:['Destino'],region:['Region']};
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
const key=s=>norm(s).replace(/[^A-Z0-9]/g,'');
function get(o,k){const h=Object.keys(o).find(x=>aliases[k].some(a=>key(x)===key(a)));return h===undefined?'':o[h];}
function parse(s){s=s.replace(/^\uFEFF/,'');let out=[],row=[],v='',q=false;for(let i=0;i<s.length;i++){let c=s[i];if(c==='"'){if(q&&s[i+1]==='"'){v+='"';i++;}else q=!q;}else if(c===';'&&!q){row.push(v);v='';}else if((c==='\n'||c==='\r')&&!q){if(c==='\r'&&s[i+1]==='\n')i++;row.push(v);if(row.some(x=>x!==''))out.push(row);row=[];v='';}else v+=c;}if(q)throw Error('Comillas sin cerrar');if(v||row.length){row.push(v);out.push(row);}return out;}
const codes=/\b(?:VPC|VUC|ND|NR|UA|VT|VP|VC|DE|PT)\s*-\s*\d{4}\s*-\s*\d+\b/gi;
const darh=/\bDARH\b|ADMINISTRACION\s+(?:DE\s+)?RECURSOS\s+HIDRICOS|UNIDAD\s+DE\s+RECURSOS\s+HIDRICOS|AGENTES?\s+DE\s+EXPEDIENTES/;
const slug=s=>norm(s).replace(/[^A-Z0-9]+/g,'_').replace(/^_|_$/g,'');
const regionOfFile=n=>{const s=slug(n);if(s.includes('CENTRAL'))return 'CENTRAL';return regions.find(r=>s.includes(r))||'';};
const dateOK=s=>{const m=String(s).match(/^(\d\d)\/(\d\d)\/(\d{4})$/);if(!m||m[3]!=='2026')return false;const d=new Date(Date.UTC(+m[3],+m[2]-1,+m[1]));return d.getUTCFullYear()===2026&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[1];};
const esc=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
function save(name,heads,rows){const s='\uFEFF'+[heads,...rows].map(r=>r.map(esc).join(';')).join('\r\n');const u=URL.createObjectURL(new Blob([s],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
const input=document.createElement('input');input.type='file';input.accept='.csv';input.multiple=true;input.style.display='none';document.body.appendChild(input);
input.addEventListener('change',async()=>{try{const files=[...input.files];if(!files.length)return;const seen=new Set(),covered=new Map(),all=[];
for(const f of files){if(/CANDIDAT|POSIBLE|REVISION|EXCLUID|CLASIFICACION|NACIONAL/i.test(f.name))throw Error('Selecciona solo archivos base: '+f.name);const unit=regionOfFile(f.name);if(!unit)throw Error('No se reconoce unidad en '+f.name);if(covered.has(unit))throw Error('Hay dos archivos para '+unit);const rows=parse(await f.text());if(rows.length<1)throw Error('CSV vacio '+f.name);const heads=rows.shift();const dummy=Object.fromEntries(heads.map(h=>[h,'']));for(const k of ['proc','fecha','tipo','asunto','origen','destino'])if(!aliases[k].some(a=>heads.some(h=>key(h)===key(a))))throw Error('Falta '+k+' en '+f.name);
const counts={total:0,valid:0,included:0,review:0,excluded:0};covered.set(unit,counts);
for(const cells of rows){if(cells.length!==heads.length)throw Error('Columnas inconsistentes '+f.name);const r=Object.fromEntries(heads.map((h,i)=>[h,cells[i]]));const id=String(get(r,'proc')).trim();if(!id)throw Error('Proceso vacio '+f.name);const unique=unit+'|'+id;if(seen.has(unique))throw Error('Proceso duplicado '+unique);seen.add(unique);
const date=dateOK(get(r,'fecha')),type=norm(get(r,'tipo'))==='INFORME TECNICO';const origin=norm(get(r,'origen')),subject=norm(get(r,'asunto')),dest=norm(get(r,'destino'));const found=[...new Set((subject.match(codes)||[]).map(s=>s.replace(/\s+/g,'')))];const why=[];
if(darh.test(origin))why.push('ORIGEN_DARH');if(darh.test(subject))why.push('ASUNTO_DARH');if(darh.test(dest))why.push('DESTINO_DARH');if(found.length)why.push('CODIGO_EXPEDIENTE');
// El archivo central anterior ya estaba filtrado por DARH. Se conserva como fuente parcial, no como cobertura nacional verificada.
if(unit==='CENTRAL')why.push('FUENTE_CENTRAL_PRE_FILTRADA');
// Valparaiso anterior: archivo especifico DARH, NO equivalente a busqueda general.
if(unit==='VALPARAISO'&&/DARH_VALPARAISO/i.test(f.name))why.push('FUENTE_REGIONAL_PRE_FILTRADA');
const status=!date?'FUERA_FECHA':!type?'OTRO_TIPO':why.length?'INCLUIDO':'REVISION';counts.total++;if(date&&type){counts.valid++;if(why.length)counts.included++;else counts.review++;}else counts.excluded++;
all.push([unit,id,get(r,'fecha'),get(r,'tipo'),get(r,'origen'),get(r,'asunto'),get(r,'destino'),found.join(' | '),why.join(' | '),status,f.name]);
}}
const header=['Unidad','N° Proc.','F.Doc','Tipo Doc.','Originado','Asunto','Destino','Codigos','Motivos inclusion','Estado','Archivo fuente'];const included=all.filter(r=>r[9]==='INCLUIDO'),review=all.filter(r=>r[9]==='REVISION'),excluded=all.filter(r=>r[9]!=='INCLUIDO'&&r[9]!=='REVISION');
const summary=[...regions,'CENTRAL'].map(u=>{const c=covered.get(u);return [u,c?'CARGADA':'PENDIENTE',c?.total||0,c?.valid||0,c?.included||0,c?.review||0,c?.excluded||0];});console.table(summary.map(r=>({Unidad:r[0],Estado:r[1],Informes2026:r[3],Incluidos:r[4],Revision:r[5]})));
console.log('TOTAL INCLUIDOS (PARCIAL SI FALTAN UNIDADES):',included.length,'REVISION:',review.length,'UNIDADES:',covered.size,'de 17');
save('SSD_NACIONAL_DARH_AMPLIADO_2026.csv',header,included);await new Promise(r=>setTimeout(r,700));save('SSD_NACIONAL_REVISION_2026.csv',header,review);await new Promise(r=>setTimeout(r,700));save('SSD_NACIONAL_COBERTURA_2026.csv',['Unidad','Estado','Registros','Informes2026','Incluidos','Revision','FueraAlcance'],summary);if(excluded.length){await new Promise(r=>setTimeout(r,700));save('SSD_NACIONAL_EXCLUIDOS_2026.csv',header,excluded);}
if(covered.size!==17)console.warn('Cobertura incompleta: no publicar como total nacional');
}catch(e){console.error('CONSOLIDACION DETENIDA:',e.message);}finally{input.remove();}},{once:true});input.click();
})();
