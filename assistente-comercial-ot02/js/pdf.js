(function(root){
"use strict";
const M=MotorOT02,F=M.FRACTIONS;
const fmt=(v,d=2)=>M.valid(v)?v.toLocaleString("pt-BR",{maximumFractionDigits:d}):"—";
const l=v=>M.valid(v)?fmt(v)+" L":"—";
async function formulario(template,values){
  const doc=await PDFLib.PDFDocument.load(template.slice(0));
  const form=doc.getForm(),font=await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  if(form.getFields().length!==89)throw Error("O modelo não possui os 89 campos esperados.");
  // Canonical default appearance: pypdf may serialize slash as an octal escape.
  for(const field of form.getFields()) if(field instanceof PDFLib.PDFTextField || field instanceof PDFLib.PDFDropdown) field.acroField.setDefaultAppearance("0 0 0 rg /Helv 9 Tf");
  for(const [k,v] of Object.entries(values)){
    if(v===""||v===null||v===undefined)continue;
    const field=form.getField(k);
    if(field instanceof PDFLib.PDFTextField){
      const value=String(v);field.setText(value);
      const widget=field.acroField.getWidgets()[0];const rect=widget.getRectangle();
      const w=font.widthOfTextAtSize(value,1),h=font.heightAtSize(1);
      const size=Math.min(10,Math.max(4.5,(rect.width-5)/Math.max(w,0.001)),Math.max(4.5,(rect.height-3)/h));
      field.setFontSize(size);
    }else if(field instanceof PDFLib.PDFDropdown){field.select(String(v));}
    else if(field instanceof PDFLib.PDFCheckBox){if(v===true)field.check();else field.uncheck();}
    else throw Error("Tipo de campo inesperado: "+k);
  }
  form.updateFieldAppearances(font);
  return await doc.save({updateFieldAppearances:false,useObjectStreams:false});
}
function wrap(text,font,size,max){
  const result=[];for(const raw of String(text??"").split("\n")){
    let line="";
    for(const word of raw.split(/\s+/)){
      if(!word)continue;
      if(font.widthOfTextAtSize((line?line+" ":"")+word,size)<=max){line+=(line?" ":"")+word;continue;}
      if(line)result.push(line);
      line="";
      let rest=word;
      while(rest&&font.widthOfTextAtSize(rest,size)>max){let n=1;while(n<rest.length&&font.widthOfTextAtSize(rest.slice(0,n+1),size)<=max)n++;result.push(rest.slice(0,n));rest=rest.slice(n);}
      line=rest;
    }
    result.push(line);
  } return result;
}
async function memorial(R,state,calc){
  const doc=await PDFLib.PDFDocument.create(),font=await doc.embedFont(PDFLib.StandardFonts.Helvetica),bold=await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
  let page,y,number=0;const {rgb}=PDFLib,W=595.28,H=841.89,m=45;
  const ink=rgb(.10,.20,.25),muted=rgb(.28,.36,.41),blue=rgb(.07,.26,.36);
  function newPage(){page=doc.addPage([W,H]);number++;page.drawRectangle({x:0,y:H-9,width:W,height:9,color:rgb(.07,.44,.40)});page.drawText("VIABILIDADE DE COLETA  |  OT 02/2024",{x:m,y:H-33,size:9,font:bold,color:blue});page.drawText("Memorial de dimensionamento  •  Página "+number,{x:m,y:26,size:8,font,color:muted});y=H-57;}
  function paragraph(t,size=10,isBold=false,color=ink,space=5){
    let fo=isBold?bold:font;for(const line of wrap(t,fo,size,W-2*m)){if(y<60)newPage();page.drawText(line,{x:m,y,size,font:fo,color});y-=size+3;}y-=space;
  }
  function section(t){y-=4;if(y<85)newPage();paragraph(t,12,true,blue,3);}
  newPage();
  paragraph("Memorial de cálculo - empreendimento comercial",18,true,blue,8);
  paragraph("Documento auxiliar para conferência do responsável técnico. Fonte: OT SMMADS nº 02/2024, Tabelas 1 a 5.",10,false,muted);
  const c=state.cadastro;
  paragraph("Empreendimento: "+(c.cadastro_nome_empreendimento||"Não informado"),11,true);
  paragraph("Endereço: "+(c.cadastro_endereco||"Não informado")+"  |  Inscrição: "+(c.cadastro_inscricao_imobiliaria||"Não informada"));
  paragraph("Responsável: "+(c.cadastro_responsavel_pedido||"Não informado")+"   |   Data: "+(c.data||"Não informada"));
  section("Atividades e estimativa diária");
  paragraph("V = n × A × f × K. A = área útil, n = L/m²/dia, f = fator da frequência, K = fração. Área útil total: "+fmt(calc.area)+" m².");
  for(const a of calc.comps){
    paragraph(a.nome+" - "+fmt(a.area)+" m²",10,true);
    if(a.metodo==="OT02")paragraph("n = "+fmt(a.n,6)+" | secos: "+fmt(a.K.seco*100,4)+"% ("+fmt(a.daily.seco,4)+" L/dia); orgânicos: "+fmt(a.K.organico*100,4)+"% ("+fmt(a.daily.organico,4)+" L/dia); rejeitos: "+fmt(a.K.rejeito*100,4)+"% ("+fmt(a.daily.rejeito,4)+" L/dia).");
    else paragraph("Cálculo por OT 01 ou método do responsável; não calculado automaticamente.");
  }
  section("Volume por recolhimento e equipamentos");
  for(const k of F){
    let x=calc.resultados[k];
    paragraph(x.nome+" - "+l(x.V),11,true);
    if(x.metodo==="OT02")paragraph("Frequência "+x.freq+"x/semana  |  f = "+x.f+"  |  n eq. = "+fmt(x.n,6)+" | K eq. = "+fmt(x.K,6)+". Volume = "+fmt(x.n,6)+" × "+fmt(calc.area)+" × "+x.f+" × "+fmt(x.K,6)+" (coeficientes exibidos arredondados).");
    else paragraph("Frequência: "+(x.freq??"Não informada")+" | "+(x.metodo==="responsavel"?"Volume informado pelo responsável técnico.":"Volume pendente.")+(x.justificativa?" Justificativa: "+x.justificativa:""));
    paragraph("Equipamento: "+x.e.texto+". "+R.fracoes[k].acondicionamento+".");
    if(x.e.tipo==="especial")for(const e of x.e.opcoes)paragraph("• "+e.tipo+" "+fmt(e.capacidade)+" L; limite por caixa "+fmt(e.limite)+" L"+(e.compactacao?" ("+e.compactacao+")":"")+". Estimativa aritmética: "+e.estimativa+" unidade(s); validar escolha e operação.",9,false,muted,2);
  }
  section("Infraestrutura e coleta");
  paragraph("Soma dos volumes por recolhimento: "+l(calc.total)+". Não pressupõe coleta simultânea. Recuo: "+(calc.recuo===null?"Pendente":calc.recuo?"Necessário pela estimativa":"Não indicado pela estimativa")+".");
  paragraph("Testada: "+(state.testada?fmt(Number(state.testada))+" m":"Não informada")+". Comprimento mínimo do depósito externo: "+(calc.comprimento===null?"Pendente":fmt(calc.comprimento)+" m")+". Depósitos comportam contentores: "+(state.deposito||"Não conferido")+".");
  paragraph("Orgânicos na coleta pública: "+(state.organicoPublico||"Não conferido")+". Vidro na coleta pública: "+(state.vidroPublico||"Não conferido")+". Frequências confirmadas: "+(state.frequenciaConfirmada?"Sim":"Não")+".");
  if(state.empresaOrganico)paragraph("Contratação de orgânicos: "+state.empresaOrganico);
  if(state.observacoes)paragraph("Observações do responsável: "+state.observacoes);
  section("Documentação e conferência");
  for(const d of calc.docs)paragraph("• "+d,10,false,ink,3);
  for(const a of calc.alerts)paragraph((a.nivel==="pendencia"?"PENDÊNCIA: ":"NOTA: ")+a.text,9,false,a.nivel==="pendencia"?rgb(.50,.31,.11):muted,3);
  paragraph("Plantas, manobra, condições do depósito e adequação operacional devem ser conferidas conforme a OT. Sujeito a análise municipal.",9,false,muted);
  paragraph("Responsável técnico: __________________________________  Data: ____/____/________",10);
  return await doc.save({useObjectStreams:false});
}

root.PdfOT02={formulario,memorial};
})(globalThis);
