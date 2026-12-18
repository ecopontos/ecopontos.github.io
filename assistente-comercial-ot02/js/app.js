(function(){
"use strict";
const $=id=>document.getElementById(id), M=MotorOT02, F=M.FRACTIONS;
const cadastroIds=["cadastro_endereco","cadastro_inscricao_imobiliaria","cadastro_empreendedor","cadastro_empreendedor_cpf_cnpj","cadastro_nome_empreendimento","cadastro_responsavel_pedido","cadastro_responsavel_cpf_cnpj","cadastro_email","uso_condominio_vertical","uso_condominio_horizontal","uso_area_total_construida_m2","uso_populacao_total_atendida"];
let R,template,calc,state,busy=false;
const val=id=>$(id).value.trim(), check=id=>$(id).checked;
const escape=s=>String(s??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
const fmt=(v,d=2)=>M.valid(v)?v.toLocaleString("pt-BR",{maximumFractionDigits:d}):"—";
const l=v=>M.valid(v)?fmt(v)+" L":"—";
const options=(arr,selected="")=>arr.map(o=>'<option value="'+escape(o.value)+'"'+(String(o.value)===String(selected)?' selected':'')+'>'+escape(o.label)+'</option>').join("");
const day=()=>{const n=new Date();return [n.getFullYear(),String(n.getMonth()+1).padStart(2,"0"),String(n.getDate()).padStart(2,"0")].join("-");};
function dateBR(s){return /^\d{4}-\d{2}-\d{2}$/.test(s)?s.split("-").reverse().join("/"):"";}
function addAtividade(id="",area=""){
  const row=document.createElement("div");row.className="activity";
  row.innerHTML='<label>Atividade econômica<select class="activity-id">'+options([{value:"",label:"Selecione a atividade"},...R.atividades.map(x=>({value:x.id,label:x.nome}))],id)+'</select></label><label>Área útil (m²)<input class="activity-area" type="number" step="any" min="0" placeholder="0" value="'+escape(area)+'"></label><button type="button" class="icon remove" aria-label="Remover atividade" title="Remover atividade">×</button>';
  row.querySelector(".remove").addEventListener("click",()=>{row.remove();if(!$("atividades").children.length)addAtividade();refresh();});
  $("atividades").appendChild(row);
}
function criarFracoes(){
  $("fracoes").innerHTML=F.map(k=>{
    const n=R.fracoes[k].nome;
    const frequencies=[{value:"",label:"Selecione"},...Array.from({length:7},(_,i)=>({value:i+1,label:(i+1)+"× por semana"}))];
    if(k==="vidro")frequencies.push({value:"0",label:"Sem geração/coleta"});
    return '<div class="fraction"><div class="fraction-top"><span class="dot '+k+'"></span>'+escape(n)+'</div><div class="fraction-inputs"><label>Frequência de coleta<select id="freq_'+k+'">'+options(frequencies)+'</select></label><label>Capacidade do contentor<select id="cap_'+k+'"><option value="">A calcular</option></select></label>'+
      '<div class="manual" id="manual_'+k+'" '+(k==="vidro"?"":"hidden")+'><label class="'+(k==="vidro"?"wide":"")+'">'+(k==="vidro"?"Volume de vidro por recolhimento (L) — informado pelo responsável":"Volume por recolhimento (L) — cálculo do responsável")+'<input type="number" min="0" step="any" id="vol_'+k+'" placeholder="0"></label>'+
      (k==="vidro"?'<span class="hint wide">A OT 02 não fornece coeficiente de vidro. Informe zero apenas se não houver geração.</span>':'<label>Justificativa técnica<textarea rows="2" maxlength="350" id="just_'+k+'" placeholder="Indicar cálculo, critério e referência"></textarea></label>')+'</div></div><div class="fraction-meta" id="meta_'+k+'">Aguardando informações</div></div>';
  }).join("");
}
function collect(){
  const cadastro={};for(const k of cadastroIds){let v=val(k);if($(k).type==="number"&&v!=="")v=M.fmt(Number(v),2);cadastro[k]=v;}
  let previsao=val("previsao");
  if(/^\d{4}-\d{2}$/.test(previsao)){let [a,m]=previsao.split("-");cadastro.previsao_entrega_mes=m;cadastro.previsao_entrega_ano=a;}
  cadastro.data=dateBR(val("data"));
  const atividades=[...$("atividades").children].map(el=>({id:el.querySelector(".activity-id").value,area:el.querySelector(".activity-area").value}));
  const fracoes={},capacidades={};
  for(const k of F){fracoes[k]={freq:val("freq_"+k),volume:val("vol_"+k),justificativa:$("just_"+k)?val("just_"+k):""};capacidades[k]=val("cap_"+k);}
  return {cadastro,atividades,fracoes,capacidades,regiao:val("regiao"),organicoPublico:val("organicoPublico"),
    vidroPublico:val("vidroPublico"),vidroObrigatorio:val("vidroObrigatorio"),empresaOrganico:val("empresaOrganico"),
    capacidadeOrganicoContrato:val("capacidadeOrganicoContrato"),testada:val("testada"),deposito:val("deposito"),
    frequenciaConfirmada:check("frequenciaConfirmada"),taxaConfirmada:check("taxaConfirmada"),observacoes:val("observacoes")};
}
function extraPendencias(c,s){
  const missing=k=>!s.cadastro[k]?.trim();
  const required={cadastro_nome_empreendimento:"nome do empreendimento",cadastro_endereco:"endereço",cadastro_inscricao_imobiliaria:"inscrição imobiliária",cadastro_empreendedor:"empreendedor",cadastro_empreendedor_cpf_cnpj:"CPF/CNPJ do empreendedor",cadastro_responsavel_pedido:"responsável pelo pedido",cadastro_responsavel_cpf_cnpj:"CPF/CNPJ do responsável",cadastro_email:"e-mail",data:"data do formulário",uso_condominio_vertical:"condomínio vertical",uso_condominio_horizontal:"condomínio horizontal",uso_area_total_construida_m2:"área total construída",uso_populacao_total_atendida:"população atendida"};
  let campos=Object.keys(required).filter(missing).map(k=>required[k]);
  const add=(code,text)=>c.alerts.unshift({nivel:"pendencia",code,text});
  if(campos.length)add("IDENTIFICACAO","Complete: "+campos.join(", ")+".");
  if(val("cadastro_email")&&!$("cadastro_email").validity.valid)add("EMAIL","Confira o formato do e-mail.");
  for(const id of ["cadastro_empreendedor_cpf_cnpj","cadastro_responsavel_cpf_cnpj"]){let v=val(id);if(v&&![11,14].includes(v.replace(/\D/g,"").length))add("DOC_"+id,"Confira o CPF/CNPJ informado.");}
  const total=M.num(val("uso_area_total_construida_m2"));
  if(M.valid(total)&&total<c.area)add("AREA","A área útil comercial considerada é superior à área total construída declarada.");
  if(!s.vidroObrigatorio)add("VIDRO_COMERCIO","Informe se há comercialização de bebidas engarrafadas em vidro.");
}
function refresh(){
  if(!R)return;
  state=collect();
  calc=M.calcular(R,state);extraPendencias(calc,state);
  $("area").textContent=calc.area?fmt(calc.area)+" m²":"—";
  const unsupported=calc.comps.filter(x=>x.metodo!=="OT02");
  $("atividadeNote").hidden=!unsupported.length;
  $("atividadeNote").textContent=unsupported.length?"Há atividade que remete à OT 01 ou exige avaliação técnica. Informe os volumes manualmente com justificativa. Não extrapolaremos a Tabela 2.":"";
  $("empresaWrap").hidden=state.organicoPublico!=="Não";$("capacidadeWrap").hidden=state.organicoPublico!=="Não";
  $("taxaWrap").hidden=!calc.grandes.length;
  $("total").textContent=l(calc.total);
  $("comprimento").textContent=calc.comprimento===null?"Informe a testada":fmt(calc.comprimento)+" m";
  $("recuo").textContent=calc.recuo===null?"Aguardando volumes":calc.recuo?"Necessário (> 2.400 L)":"Não sugerido (≤ 2.400 L)";
  for(const k of F){
    const x=calc.resultados[k], e=x.e;
    if(k!=="vidro"){
      const show=calc.incomplete||(state.fracoes[k].freq!==""&&x.f===null);
      $("manual_"+k).hidden=!show;
    }
    const cap=$("cap_"+k);
    const old=cap.value;
    if(e.tipo==="contentor"){
      cap.innerHTML=options(e.capacidades.map(v=>({value:v,label:fmt(v)+" L"})),e.capacidade);cap.disabled=e.capacidades.length===1;
    }else{cap.innerHTML='<option value="">'+(e.tipo==="especial"?"Equipamento especial":e.tipo==="nenhum"?"Não aplicável":"A calcular/conferir")+'</option>';cap.disabled=true;}
    let eq=e.texto;
    if(e.tipo==="especial")eq+=" — conferir no memorial";
    $("meta_"+k).textContent=x.metodo==="OT02"?"V = "+fmt(x.n,6)+" × "+fmt(calc.area)+" × "+x.f+" × "+fmt(x.K,6)+" = "+l(x.V)+" · "+eq:x.V!==null?l(x.V)+" · "+eq:"Aguardando volume";
  }
  // Recoleta as capacidades sugeridas que foram exibidas.
  state=collect();calc=M.calcular(R,state);extraPendencias(calc,state);
  $("resultados").innerHTML=F.map(k=>{
    const x=calc.resultados[k];
    let detail=x.metodo==="OT02"?"Índice "+fmt(x.n,6)+" · "+fmt(x.K*100,4)+"% · "+(x.freq??"—")+"×/sem":x.metodo==="responsavel"?"Volume do responsável técnico":"Aguardando dados";
    return '<div class="result"><div class="result-top"><span class="result-name"><span class="dot '+k+'"></span>'+escape(x.nome)+'</span><strong>'+escape(l(x.V))+'</strong></div><div class="result-details">'+escape(detail)+'<br><b>'+escape(x.e.texto)+'</b></div></div>';
  }).join("");
  const pend=calc.alerts.filter(x=>x.nivel==="pendencia");
  $("status").textContent=pend.length?"Conferência pendente":"Pronto para conferir";
  $("status").className="status "+(pend.length?"warn":"ok");
  $("qtdPendencias").textContent=pend.length?pend.length+" pendência"+(pend.length>1?"s":""):"Sem pendências";
  $("alertas").innerHTML=calc.alerts.length?calc.alerts.map(a=>'<div class="alert '+(a.nivel==="info"?"info":"")+'">'+escape(a.text)+'</div>').join(""):'<div class="alert ok">Nenhuma pendência detectada. A conferência técnica continua necessária.</div>';
  $("documentos").innerHTML=calc.docs.map(d=>"<li>"+escape(d)+"</li>").join("");
  $("exportar").disabled=busy;$("memorial").disabled=busy;
}
function safeFileName(s){let v=s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9_-]+/g,"_").replace(/^_+|_+$/g,"").slice(0,70);return v||"comercial";}
function download(bytes,name){
  const blob=new Blob([bytes],{type:"application/pdf"}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);
}
async function exportarPDF(){
  refresh();const pend=calc.alerts.filter(a=>a.nivel==="pendencia");
  if(pend.length&&!confirm("Há "+pend.length+" pendência(s). O formulário será um rascunho preenchível, com os campos não definidos em branco. Deseja gerar para conferência?")){$("downloadStatus").textContent="Exportação cancelada. Confira as pendências.";return;}
  const bytes=await PdfOT02.formulario(template,M.mapaPDF(R,state,calc));
  const nome=(pend.length?"RASCUNHO_":"Solicitacao_")+safeFileName(state.cadastro.cadastro_nome_empreendimento)+".pdf";
  download(bytes,nome);
  $("downloadStatus").textContent=pend.length?"Rascunho baixado. Confira as pendências e complete os campos antes de assinar.":"Formulário preenchível baixado. Confira, assine e protocole com os demais documentos.";
}
async function memorialPDF(){
  refresh();
  download(await PdfOT02.memorial(R,state,calc),"Memorial_OT02_"+safeFileName(state.cadastro.cadastro_nome_empreendimento)+".pdf");
  $("downloadStatus").textContent="Memorial baixado. Confira o conteúdo e anexe-o junto à documentação exigida.";
}
async function executar(fn){
  if(busy)return;busy=true;refresh();
  $("downloadStatus").textContent="Gerando PDF…";
  try{await fn();}catch(e){$("downloadStatus").textContent="Não foi possível gerar o PDF: "+e.message;alert("Falha ao gerar o PDF. Confira os dados e o modelo. "+e.message);}
  finally{busy=false;refresh();}
}
async function init(){
  try{
    if(window.RECURSOS_OT02){R=window.RECURSOS_OT02.rules;template=Uint8Array.from(atob(window.RECURSOS_OT02.pdf),c=>c.charCodeAt(0));}
    else {
      const [rr,rp]=await Promise.all([fetch("regras_ot02.json"),fetch("assets/modelo.pdf")]);
      if(!rr.ok||!rp.ok)throw Error("Não foi possível carregar as regras ou o modelo.");
      R=await rr.json();template=new Uint8Array(await rp.arrayBuffer());
    }
    if(!R.atividades||!R.frequencias||!R.conteineres||!R.documento_sha256)throw Error("JSON de regras incompatível.");
    if(!window.PDFLib)throw Error("Biblioteca PDF ausente.");
    $("versao").textContent="· v"+R.versao_motor;
    criarFracoes();addAtividade();$("data").value=day();
    $("dados").addEventListener("input",refresh);
    $("dados").addEventListener("change",e=>{if(e.target.id.startsWith("freq_")||["regiao","organicoPublico","vidroPublico","empresaOrganico"].includes(e.target.id)){$("frequenciaConfirmada").checked=false;$("taxaConfirmada").checked=false;}refresh();});
    $("dados").addEventListener("submit",e=>e.preventDefault());
    $("addAtividade").addEventListener("click",()=>{addAtividade();refresh();});
    $("limpar").addEventListener("click",()=>{if(confirm("Limpar todos os dados preenchidos?")){$("dados").reset();$("atividades").innerHTML="";addAtividade();criarFracoes();$("data").value=day();$("downloadStatus").textContent="O PDF mantém os campos editáveis do modelo original. Assine somente após conferir.";refresh();}});
    $("exportar").addEventListener("click",()=>executar(exportarPDF));$("memorial").addEventListener("click",()=>executar(memorialPDF));
    $("boot").hidden=true;$("workspace").hidden=false;refresh();
  }catch(e){$("boot").textContent="Não foi possível iniciar: "+e.message+" Abra o HTML autônomo ou hospede a pasta por HTTP."; $("boot").classList.add("alert");}
}
init();
})();
