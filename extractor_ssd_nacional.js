/* SSD nacional 2026. Ejecutar en Chrome DevTools > Sources > Snippets,
   en el contexto frmMain, con N Departamental, 2026, INFORME TECNICO,
   Origen vacio y una region seleccionada. Repetir por region.
   No automatiza cambio de region: evita reutilizar estado ASP obsoleto.
*/
(async()=>{'use strict';
const YEAR='2026', PAGE_SIZE=25, WAIT=800, MAX=10000;
const form=[...document.forms].find(f=>f.name==='Frmingreso')||document.forms[0];
if(!form)throw Error('No se encontro formulario; selecciona frmMain');
const base=new FormData(form);
const val=k=>String(base.get(k)||'').trim();
if(val('cboano')!==YEAR||val('CboTipo_Dcto')!=='69')throw Error('Configura ano 2026 y tipo INFORME TECNICO');
if(val('RdbTipoOrigen')!=="documentos_op.dop_tipo_origen='D'")throw Error('Selecciona N Departamental');
if(val('HTxtOrigen_Cod')||val('TxtOrigen_Des'))throw Error('Limpia el origen y su codigo interno antes de ejecutar');
const sel=[...form.querySelectorAll('select')].find(x=>x.name==='CboRegion');
const code=val('CboRegion');if(!sel||!code)throw Error('Selecciona una region');
const label=sel.selectedOptions[0]?.textContent?.trim()||'';
const slug=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,'_').replace(/^_|_$/g,'');
const region=slug(label).replace(/^([IVX]+)_REGION_(DE_|DEL_)?/,'').replace(/^REGION_(DE_|DEL_)?/,'');
if(!region||/BLANCO|FISCALIA/.test(region))throw Error('Region invalida: '+label);
const url=new URL('formulario_consultapartes.asp',location.href);
const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
function parse(html){const doc=new DOMParser().parseFromString(html,'text/html');const text=clean(doc.body?.textContent);const pg=text.match(/P.gina\s+(\d+)\s+de\s+(\d+)/i),tot=text.match(/Total\s+Registros\s*:\s*(\d+)/i);if(!pg||!tot)throw Error('No se reconocio la paginacion');const table=[...doc.querySelectorAll('table')].find(t=>{const s=clean(t.textContent);return s.includes('Originado')&&s.includes('Asunto')&&s.includes('F.Doc');});if(!table)throw Error('Tabla de resultados no encontrada');const rows=[...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('td')].map(td=>clean(td.textContent))).filter(r=>r.length===17&&/^\d+$/.test(r[0]));return {page:+pg[1],pages:+pg[2],total:+tot[1],rows};}
async function fetchPage(n){const data=new URLSearchParams();for(const [k,v] of base.entries())data.append(k,v);data.set('HTxtOrigen_Cod','');data.set('TxtOrigen_Des','');data.set('whichpage',String(n));data.set('sqlQuery','');data.set('HTxtSeguro','1');const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),45000);try{const res=await fetch(url,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:data.toString(),signal:ctrl.signal});if(!res.ok)throw Error('HTTP '+res.status+' pagina '+n);return parse(await res.text());}finally{clearTimeout(timer);}}
const first=await fetchPage(1);if(first.page!==1||first.pages<1||first.pages>MAX||first.total<0||first.pages!==Math.max(1,Math.ceil(first.total/PAGE_SIZE)))throw Error('Paginacion inconsistente');
console.log('REGION:',label,'Codigo:',code,'Registros:',first.total,'Paginas:',first.pages);
const rows=[],ids=new Set();for(let p=1;p<=first.pages;p++){const x=p===1?first:await fetchPage(p);if(x.page!==p||x.pages!==first.pages||x.total!==first.total)throw Error('Cambio de resultados en pagina '+p);const expected=Math.min(PAGE_SIZE,first.total-(p-1)*PAGE_SIZE);if(x.rows.length!==expected)throw Error('Filas esperadas '+expected+', recibidas '+x.rows.length+' en pagina '+p);for(const row of x.rows){if(clean(row[5]).toUpperCase()!=='INFORME TECNICO')throw Error('Tipo documental incorrecto');if(ids.has(row[2]))throw Error('Proceso repetido '+row[2]);ids.add(row[2]);rows.push([...row,p,region]);}console.log('Pagina',p,'/',first.pages,'acumulado',rows.length);if(p<first.pages)await new Promise(r=>setTimeout(r,WAIT));}
if(rows.length!==first.total)throw Error('Total inconsistente');
const heads=['N°','Dig.','N° Proc.','F.Ingreso','N° OP','Tipo Doc.','N° Doc','N° Int','F.Doc','F.Despacho','Originado','Asunto','Acción','Referencia 1)','Referencia 2)','Destino','Funcionario','Pagina SSD','Region'];
function validDate(s){const m=String(s).match(/^(\d\d)\/(\d\d)\/(\d{4})$/);if(!m||m[3]!==YEAR)return false;const d=new Date(Date.UTC(+m[3],+m[2]-1,+m[1]));return d.getUTCFullYear()===+m[3]&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[1];}
function save(data,name){const esc=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};const csv='\uFEFF'+[heads,...data].map(r=>r.map(esc).join(';')).join('\r\n');const u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
const good=rows.filter(r=>validDate(r[8])),bad=rows.filter(r=>!validDate(r[8]));save(good,'SSD_'+region+'_TODOS_2026.csv');if(bad.length)save(bad,'SSD_'+region+'_EXCLUIDOS_FECHA_2026.csv');console.log('EXTRACCION COMPLETA',region,'validos',good.length,'fuera fecha',bad.length);
})().catch(e=>console.error('EXTRACCION DETENIDA:',e.message));
