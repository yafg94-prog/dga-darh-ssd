/* SSD: extraccion de todas las regiones en UN CSV.
   Ejecutar desde Sources > Snippets con contexto frmMain, estando en
   Consulta de Documentos, N Departamental, 2026, INFORME TECNICO,
   Origen vacio. No incluye nivel central.
   Verifica cada pagina y se detiene ante cualquier inconsistencia.
*/
(async () => {
  'use strict';
  const YEAR='2026', PAGE_SIZE=25, WAIT_MS=550, TIMEOUT_MS=45000, MAX_PAGES=10000;
  const filename='SSD_DGA_TODAS_LAS_REGIONES_INFORMES_TECNICOS_2026.csv';
  const form=[...document.forms].find(f=>f.name==='Frmingreso')||document.forms[0];
  if(!form)throw Error('No se encontro formulario. Selecciona frmMain en DevTools.');
  const base=new FormData(form),get=k=>String(base.get(k)||'').trim();
  if(get('cboano')!==YEAR||get('CboTipo_Dcto')!=='69'||get('RdbTipoOrigen')!=="documentos_op.dop_tipo_origen='D'")
    throw Error('Selecciona N Departamental, 2026 e INFORME TECNICO antes de ejecutar.');
  if(get('HTxtOrigen_Cod')||get('TxtOrigen_Des'))throw Error('Limpia Origen y su codigo interno antes de ejecutar.');
  const select=[...form.querySelectorAll('select')].find(s=>s.name==='CboRegion');
  if(!select)throw Error('No se encontro CboRegion.');
  const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
  const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
  const slug=s=>norm(s).replace(/[^A-Z0-9]+/g,'_').replace(/^_|_$/g,'');
  // Se utilizan los valores reales del selector SSD, sin asumir codigos numericos.
  const options=[...select.options].map(o=>({code:o.value,label:clean(o.textContent)}))
    .filter(o=>o.code.trim() && /REGION/i.test(norm(o.label)) &&
      !/EN BLANCO|FISCALIA|EXPROPIACION|NIVEL CENTRAL/i.test(norm(o.label)));
  const unique=new Map(options.map(o=>[o.code.trim(),o]));
  const regions=[...unique.values()];
  console.table(regions);
  if(regions.length!==16)throw Error('Se detectaron '+regions.length+' regiones, no 16. Revisar selector antes de continuar.');
  const url=new URL('formulario_consultapartes.asp',location.href);
  function parse(html){
    const doc=new DOMParser().parseFromString(html,'text/html');
    const text=clean(doc.body?.textContent);
    const pg=text.match(/P.gina\s+(\d+)\s+de\s+(\d+)/i);
    const total=text.match(/Total\s+Registros\s*:\s*(\d+)/i);
    if(!pg||!total)throw Error('No se reconocieron indicadores de paginacion.');
    const table=[...doc.querySelectorAll('table')].find(t=>{
      const s=norm(t.textContent);return s.includes('ORIGINADO')&&s.includes('ASUNTO')&&s.includes('F.DOC');
    });
    if(!table)throw Error('Tabla de informes no encontrada.');
    const rows=[...table.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('td')].map(td=>clean(td.textContent)))
      .filter(r=>r.length===17 && /^\d+$/.test(r[0]));
    return {page:+pg[1],pages:+pg[2],total:+total[1],rows};
  }
  async function request(region,page){
    const params=new URLSearchParams();for(const [k,v] of base.entries())params.append(k,v);
    params.set('CboRegion',region.code);
    params.set('HTxtOrigen_Cod','');params.set('TxtOrigen_Des','');
    params.set('whichpage',String(page));params.set('sqlQuery','');params.set('HTxtSeguro','1');
    const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),TIMEOUT_MS);
    try{
      const res=await fetch(url,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:params.toString(),signal:ctrl.signal});
      if(!res.ok)throw Error('HTTP '+res.status);
      return parse(await res.text());
    }finally{clearTimeout(timer);}
  }
  const dateOK=s=>{const m=String(s).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!m||m[3]!==YEAR)return false;const d=new Date(Date.UTC(+m[3],+m[2]-1,+m[1]));return d.getUTCFullYear()===2026&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[1];};
  const all=[],seen=new Set(),summary=[];
  for(let i=0;i<regions.length;i++){
    const region=regions[i];console.log('REGION',i+1,'/',regions.length,region.label,'codigo SSD:',region.code);
    const first=await request(region,1);
    if(first.page!==1||first.pages<1||first.pages>MAX_PAGES||first.total<0||first.pages!==Math.max(1,Math.ceil(first.total/PAGE_SIZE)))
      throw Error('Paginacion inicial inconsistente en '+region.label);
    let valid=0,outDate=0;
    for(let p=1;p<=first.pages;p++){
      const result=p===1?first:await request(region,p);
      if(result.page!==p||result.pages!==first.pages||result.total!==first.total)throw Error('Paginacion alterada: '+region.label+' pagina '+p);
      const expected=Math.max(0,Math.min(PAGE_SIZE,first.total-(p-1)*PAGE_SIZE));
      if(result.rows.length!==expected)throw Error('Filas esperadas '+expected+', obtenidas '+result.rows.length+' en '+region.label+' pagina '+p);
      for(const row of result.rows){
        if(norm(row[5])!=='INFORME TECNICO')throw Error('Tipo documental inesperado en '+region.label);
        const proc=clean(row[2]);if(!proc)throw Error('Proceso sin numero');
        const id=region.code.trim()+'|'+proc;if(seen.has(id))throw Error('Proceso repetido: '+id);seen.add(id);
        const status=dateOK(row[8])?'VALIDO_2026':'FUERA_FECHA_2026';
        if(status==='VALIDO_2026')valid++;else outDate++;
        all.push([...row,p,region.code.trim(),region.label,status]);
      }
      console.log(region.label,'pagina',p,'/',first.pages,'recuperados',result.rows.length);
      if(p<first.pages)await new Promise(r=>setTimeout(r,WAIT_MS));
    }
    summary.push({region:region.label,total:first.total,valid,outDate,pages:first.pages});
    console.log('REGION COMPLETADA:',region.label,'total',first.total,'validos',valid,'fuera de fecha',outDate);
    if(i<regions.length-1)await new Promise(r=>setTimeout(r,WAIT_MS));
  }
  const headers=['N°','Dig.','N° Proc.','F.Ingreso','N° OP','Tipo Doc.','N° Doc','N° Int','F.Doc','F.Despacho','Originado','Asunto','Acción','Referencia 1)','Referencia 2)','Destino','Funcionario','Pagina SSD','Codigo region SSD','Region SSD','Estado fecha'];
  const esc=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  const csv='\uFEFF'+[headers,...all].map(r=>r.map(esc).join(';')).join('\r\n');
  const objectUrl=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=objectUrl;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);
  console.table(summary);console.log('EXTRACCION NACIONAL REGIONAL COMPLETA. Archivo:',filename,'filas:',all.length,'regiones:',summary.length);
})().catch(e=>console.error('EXTRACCION DETENIDA. No se descarga archivo incompleto:',e.message));
