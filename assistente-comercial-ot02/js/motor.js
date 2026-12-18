/* Motor puro, sem acesso ao DOM ou à rede. */
(function(root){
"use strict";
const FRACTIONS=["seco","organico","vidro","rejeito"];
const BASE=["seco","organico","rejeito"];
const num = v => v === null || v === undefined || String(v).trim()==="" ? null : Number(v);
const valid = v => v!==null && Number.isFinite(v) && v>=0;
const pos = v => valid(v)&&v>0;
function intervalo(x,r){
  // Remove apenas ruído de ponto flutuante; não arredonda litros para faixas.
  const cmp=(a,b)=>Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b))?0:a<b?-1:1;
  return (r.min_exclusivo===undefined||cmp(x,r.min_exclusivo)>0) &&
         (r.max_exclusivo===undefined||cmp(x,r.max_exclusivo)<0) &&
         (r.max_inclusivo===undefined||cmp(x,r.max_inclusivo)<=0);
}
function equipamentos(r,s,k,v){
  if(!valid(v))return {tipo:"pendente",capacidades:[],texto:"Volume pendente"};
  if(v===0)return {tipo:"nenhum",capacidades:[],texto:"Sem volume informado para dimensionamento (0 L)"};
  const publica=s.vidroPublico==="Sim";
  const semPublica=s.vidroPublico==="Não";
  if(k==="vidro"&&v>2000&&!publica&&!semPublica){
    return {tipo:"pendente",capacidades:[],texto:"Confirme se existe coleta pública de vidro."};
  }
  const match=(r.conteineres[k]||[]).find(x=>intervalo(v,x)&&(!x.requer_coleta_publica||publica));
  if(match){
    let cs=match.capacidades_l.filter(c=>c!==match.capacidade_regional||match.regioes_permitidas.includes(s.regiao));
    if(k==="organico"&&s.organicoPublico==="Não"&&pos(num(s.capacidadeOrganicoContrato))){
      cs=[num(s.capacidadeOrganicoContrato)];
    }
    const escolha=num(s.capacidades?.[k]);
    const capacidade=cs.includes(escolha)?escolha:cs[0];
    const quantidade=Math.max(1,Math.ceil(v/capacidade-1e-12));
    return {tipo:"contentor",capacidades:cs,capacidade,quantidade,
      texto:quantidade+" × "+capacidade+" L",modelo:r.fracoes[k].modelo};
  }
  const especiais=(r.equipamentos_especiais[k]||[]).filter(e=>intervalo(v,e)&&(!e.requer_sem_coleta_publica||semPublica));
  if(especiais.length){
    const opcoes=especiais.flatMap(e=>e.capacidades.map(c=>({tipo:e.tipo,capacidade:c.capacidade_l,
      limite:c.limite_volume_l,compactacao:e.compactacao||null,estimativa:Math.ceil(v/c.limite_volume_l-1e-12)})));
    return {tipo:"especial",capacidades:[],opcoes,texto:especiais.map(x=>x.tipo).join(" / ")};
  }
  return {tipo:"pendente",capacidades:[],texto:"Faixa não definida explicitamente na Tabela 3; conferência técnica."};
}
function calcular(r,s){
  let alerts=[], require=(code,text)=>alerts.push({nivel:"pendencia",code,text}), info=(code,text)=>alerts.push({nivel:"info",code,text});
  let comps=[], area=0, base=0, daily={seco:0,organico:0,rejeito:0}, incomplete=false;
  for(let i=0;i<s.atividades.length;i++){
    const x=s.atividades[i], a=r.atividades.find(a=>a.id===x.id), A=num(x.area);
    if(!a||!pos(A)){require("ATIVIDADE_"+i,"Informe atividade e área útil positiva na linha "+(i+1)+".");incomplete=true;continue;}
    area+=A; 
    if(!a.K){require("METODO_"+i,a.nome+": "+(a.metodo==="OT01"?"exige cálculo por quartos/leitos conforme OT 01.":"exige cálculo do responsável técnico."));incomplete=true;comps.push({nome:a.nome,area:A,metodo:a.metodo});continue;}
    let b=a.n*A, d=Object.fromEntries(BASE.map(k=>[k,b*a.K[k]]));
    base+=b; for(const k of BASE)daily[k]+=d[k];
    comps.push({nome:a.nome,area:A,n:a.n,K:a.K,daily:d,metodo:"OT02"});
    if(a.saude)info("SAUDE_"+i,"A estimativa não inclui resíduos especiais ou de serviços de saúde.");
  }
  if(!s.atividades.length){require("ATIVIDADE","Informe ao menos uma atividade.");incomplete=true;}
  let resultados={};
  for(const k of FRACTIONS){
    const input=s.fracoes[k]||{}, freq=num(input.freq), f=valid(freq)?r.frequencias[k]?.[String(freq)]??null:null;
    let V=null, n=null, K=null, metodo="pendente";
    if(k==="vidro"){
      V=num(input.volume);
      if(!valid(V)){V=null;require("VIDRO_VOLUME","Informe o volume de vidro por recolhimento definido pelo responsável técnico (zero se comprovadamente não houver geração).");}
      else metodo="responsavel";
      if(V>0&&!pos(freq))require("VIDRO_FREQ","Confirme a frequência de vidro ou informe-a no memorial.");
      if(s.vidroObrigatorio==="Sim"&&V===0)require("VIDRO_OBRIGATORIO","O estabelecimento declarou comercialização de bebidas em vidro; confira a previsão de recipiente exclusivo (§ 5.3).");
    } else {
      if(!incomplete&&pos(area)&&pos(base)){n=base/area;K=daily[k]/base;}
      if(f!==null&&!incomplete){V=daily[k]*f;metodo="OT02";}
      else {
        const manual=num(input.volume);
        if(valid(manual)&&String(input.justificativa||"").trim()&&(incomplete||pos(freq))){
          V=manual;metodo="responsavel";
          // Coeficientes equivalentes de uma parte não descrevem volume manual.
          n=null;K=null;
          info("MANUAL_"+k,"Volume de "+r.fracoes[k].nome+" declarado pelo responsável; não foi calculado pela Tabela 1.");
        } else if(!incomplete){require("FREQ_"+k,"A frequência informada para "+r.fracoes[k].nome+" não possui fator explícito na Tabela 1. Informe cálculo e justificativa técnica.");}
        else if(!valid(manual)){require("MANUAL_"+k,"O volume de "+r.fracoes[k].nome+" depende da atividade especial ou dos dados faltantes.");}
      }
      if(!pos(freq))require("FREQ_AUSENTE_"+k,"Informe a frequência de "+r.fracoes[k].nome+".");
    }
    if(V!==null&&!valid(V)){V=null;metodo="pendente";require("VOLUME_INVALIDO_"+k,"O volume supera os limites numéricos do cálculo. Revise a entrada.");}
    const e=equipamentos(r,s,k,V);
    if(e.tipo==="especial")require("ESPECIAL_"+k,r.fracoes[k].nome+": "+e.texto+". Definir no memorial e submeter a análise; os campos de contentor ficam vazios.");
    if(V!==null&&e.tipo==="pendente")require("FAIXA_"+k,r.fracoes[k].nome+": "+e.texto);
    if(k==="organico"&&s.organicoPublico==="Não"){
      info("ORGANICO_PRIVADO",r.tratamento.organico_sem_rota);
      if(!String(s.empresaOrganico||"").trim())require("ORG_CONTRATO","Informe a empresa licenciada/contratação de orgânicos no memorial.");
    }
    resultados[k]={nome:r.fracoes[k].nome,freq,f,n,K,V,metodo,e,justificativa:input.justificativa||""};
  }
  if(!s.organicoPublico)require("ROTA_ORG","Confirme se a coleta pública de orgânicos atende o endereço.");
  if(!s.vidroPublico&&resultados.vidro.V>0)require("ROTA_VIDRO","Confirme a modalidade da coleta de vidro.");
  if(!s.frequenciaConfirmada)require("FREQ_CONFIRMACAO","Confirme as frequências do endereço antes de concluir.");
  const grandes=FRACTIONS.filter(k=>resultados[k].V!==null&&resultados[k].V>r.coleta_grandes_geradores.volume_por_fracao_maior_que_l);
  if(grandes.length&&!s.taxaConfirmada)require("TAXA","Há fração acima de 5.000 L: confirme a frequência aplicável conforme a taxa municipal.");
  if(grandes.length)info("TAXA_REGRA",r.coleta_grandes_geradores.taxa_3+" "+r.coleta_grandes_geradores.taxa_6);
  const todos=FRACTIONS.every(k=>resultados[k].V!==null);
  const total=todos?FRACTIONS.reduce((a,k)=>a+resultados[k].V,0):null;
  const recuo=total===null?null:total>r.acessibilidade.recuo_volume_total_maior_que_l;
  const testada=num(s.testada);
  const comprimento=pos(testada)?(r.depositos.testada_comprimento.find(x=>intervalo(testada,x))?.comprimento_m??null):null;
  if(recuo===true)info("RECUO","Prever recuo para a parada do caminhão coletor (§ 6.1); testadas insuficientes exigem avaliação caso a caso.");
  if(s.deposito==="Não")require("DEPOSITO","O depósito declarado não comporta todos os contentores; revisar projeto.");
  else if(!s.deposito)require("DEPOSITO","Confirme no projeto se os depósitos comportam todos os equipamentos previstos.");
  if(!pos(testada))require("TESTADA","Informe a testada para calcular o comprimento mínimo do depósito externo.");
  let docs=[...r.documentos_base];
  if(s.organicoPublico==="Não")docs.push(...r.documentos_coleta_privada);
  if(comps.length>1&&!incomplete)info("COMPOSTO","Índices equivalentes ponderados no PDF; o memorial apresenta cada componente.");
  if(!todos)require("TOTAL","O volume total e a necessidade de recuo só podem ser concluídos com todas as frações.");
  return {area,comps,resultados,total,recuo,comprimento,grandes,alerts,docs,incomplete};
}
function fmt(n, max=2, min=0) {
  return valid(n)?n.toLocaleString("pt-BR",{minimumFractionDigits:min,maximumFractionDigits:max,useGrouping:false}):"";
}
function mapaPDF(r,s,c){
  let out={...s.cadastro,finalidade_comercial:true,comercial_area_considerada_m2:c.area>0?fmt(c.area,2,2):"",
    comercial_organico_coleta_smma:s.organicoPublico||"",armazenamento_comporta_contentores:s.deposito||"",
    volume_total_residuos_l:fmt(c.total,2,2),necessidade_recuo_caminhao:c.recuo===null?"":c.recuo?"Sim":"Não"};
  for(const k of FRACTIONS){
    const x=c.resultados[k], p="comercial_"+k+"_";
    out[p+"frequencia_coleta"]=pos(x.freq)?String(x.freq)+"x":x.V===0?"0x":"";
    if(k!=="vidro"){
      out[p+"indice"]=fmt(x.n,6);
      out[p+"percentual"]=valid(x.K)?fmt(x.K*100,4):"";
    }
    out[p+"volume_calculado_l"]=fmt(x.V,2,2);
    out[p+"volume_contentor_l"]=x.e.tipo==="contentor"?fmt(x.e.capacidade,2):"";
    out[p+"quantidade_contentores"]=x.e.tipo==="contentor"?String(x.e.quantidade):x.e.tipo==="nenhum"?"0":"";
  }
  return out;
}
const api={FRACTIONS,calcular,mapaPDF,fmt,intervalo,equipamentos,valid,num};
if(typeof module==="object"&&module.exports)module.exports=api;else root.MotorOT02=api;
})(globalThis);
