// Relatório independente da tela: recebe o mesmo resultado já filtrado do Dashboard.
export function buildArrivalReportPdf({performance, unscheduled, from, to, supplierName='Todos os fornecedores'}, PdfCtor, mode='general'){
  if(!['general','executive'].includes(mode))throw new Error('Formato de PDF inválido.');
  const pdf=new PdfCtor({orientation:'landscape',unit:'mm',format:'a4',compress:true});
  const W=297,H=210,L=18,R=18,B=192,usable=W-L-R;
  const navy=[11,31,64],blue=[43,127,255],muted=[94,113,142],line=[222,232,245],pale=[244,248,255],red=[191,54,59],green=[20,131,88],amber=[157,91,0];
  const totals=performance.totals||{},days=performance.days||[],slots=performance.slots||[];
  const delays=[...(performance.top_suppliers||[])].sort((a,b)=>Number(b.late_minutes||0)-Number(a.late_minutes||0)||Number(b.late||0)-Number(a.late||0)||String(a.supplier_name).localeCompare(String(b.supplier_name),'pt-BR'));
  const noShows=performance.top_no_show||[],walkins=unscheduled.top_suppliers||[];
  const n=value=>Number(value||0);
  const num=value=>new Intl.NumberFormat('pt-BR').format(n(value));
  const decimal=value=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(n(value));
  const day=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value))?String(value).split('-').reverse().join('/'):String(value||'-');
  const percent=(part,total)=>total?decimal(part/total*100)+'%':'-';
  const duration=value=>{const minutes=Math.round(n(value));return minutes?'-'+(minutes>=60?Math.floor(minutes/60)+'h '+String(minutes%60).padStart(2,'0')+'min':minutes+' min'):'-'};
  const rgb=color=>pdf.setTextColor(...color);
  const txt=(value,x,y,size=10,color=navy,weight='normal',align='left')=>{pdf.setFont('helvetica',weight);pdf.setFontSize(size);rgb(color);pdf.text(String(value),x,y,{align})};
  const fill=color=>pdf.setFillColor(...color);
  const stroke=color=>pdf.setDrawColor(...color);
  let y=0,page=0,section='';
  function newPage(title,eyebrow='RELATÓRIO DE RECEBIMENTO'){
    if(page)pdf.addPage();page++;
    fill(navy);pdf.rect(0,0,W,37,'F');
    fill(blue);pdf.rect(0,0,5,37,'F');
    txt(eyebrow,L,11,8,[177,203,242],'bold');
    txt(title,L,25,title.length>34?16:20,[255,255,255],'bold');
    txt('PERÍODO  '+day(from)+'  A  '+day(to),W-R,13,9,[255,255,255],'bold','right');
    pdf.setFont('helvetica','normal');pdf.setFontSize(8);pdf.setTextColor(205,222,246);
    const supplierLines=pdf.splitTextToSize('FORNECEDOR  '+String(supplierName).toLocaleUpperCase('pt-BR'),100);
    pdf.text(supplierLines.slice(0,2),W-R,22,{align:'right'});
    y=46;section=title.replace(/(?: \(continuação\))+$/,'');
  }
  function ensure(height){if(y+height>B)newPage(section+' (continuação)')}
  function heading(title,subtitle=''){
    ensure(19);
    txt(title,L,y+1,12,navy,'bold');
    if(subtitle)txt(subtitle,L,y+7,8,muted);
    y+=subtitle?16:12;
  }
  function metric(x,top,width,label,value,tone=navy,detail=''){
    fill(pale);stroke(line);pdf.roundedRect(x,top,width,34,2,2,'FD');
    txt(label,x+5,top+9,8,muted,'bold');
    txt(value,x+5,top+22,17,tone,'bold');
    if(detail)txt(detail,x+5,top+29,7,muted);
  }
  function table(headers,rows,widths,{empty='Nenhum registro no período.',align=[]}={}){
    const xPositions=[L];for(const width of widths)xPositions.push(xPositions.at(-1)+width);
    const drawHeader=()=>{
      fill([232,240,252]);pdf.rect(L,y,usable,10,'F');
      headers.forEach((header,i)=>txt(header,xPositions[i]+3,y+6.5,7.1,navy,'bold'));
      y+=10;
    };
    ensure(14);drawHeader();
    if(!rows.length){txt(empty,L+3,y+9,9,muted);y+=17;return}
    rows.forEach((row,index)=>{
      pdf.setFont('helvetica','normal');pdf.setFontSize(8.3);
      const wrapped=row.map((value,i)=>pdf.splitTextToSize(String(value??'-'),widths[i]-6));
      const height=Math.max(11,Math.max(...wrapped.map(lines=>lines.length))*4.2+5);
      if(y+height>B){newPage(section+' (continuação)');drawHeader()}
      if(index%2===1){fill([249,251,255]);pdf.rect(L,y,usable,height,'F')}
      wrapped.forEach((lines,i)=>{
        pdf.setFont('helvetica',i===0?'bold':'normal');pdf.setFontSize(8.3);
        rgb(String(row[i]).startsWith('-')&&i>0?red:navy);
        const x=align[i]==='right'?xPositions[i+1]-3:xPositions[i]+3;
        pdf.text(lines,x,y+5.5,{align:align[i]==='right'?'right':'left'});
      });
      stroke(line);pdf.setLineWidth(.2);pdf.line(L,y+height,L+usable,y+height);
      y+=height;
    });
    y+=6;
  }

  const scheduled=n(totals.scheduled),recorded=n(totals.recorded),early=n(totals.early),onTime=n(totals.on_time),late=n(totals.late),noShow=n(totals.no_show);
  const punctuality=percent(early+onTime,recorded),latePercent=percent(late,recorded);
  const totalCars=n(unscheduled.scheduled)+n(unscheduled.unscheduled);
  newPage('Chegadas CD','PORTAL FLV  /  PAINEL EXECUTIVO');
  txt('Indicadores do período selecionado',L,y,11,navy,'bold');
  txt('Base: agendamentos e chegadas registrados no portal',W-R,y,8,muted,'normal','right');
  y+=8;
  const labels=[['Agendamentos',num(scheduled),'carros',navy],['Chegadas registradas',num(recorded),'carros',navy],['No horário ou antes',num(early+onTime),'chegadas',green],['Chegadas atrasadas',num(late),'chegadas',red],['No show',num(noShow),'ausências',amber]];
  const gap=3,width=(usable-gap*4)/5;
  labels.forEach((item,i)=>metric(L+i*(width+gap),y,width,item[0],item[1],item[3],item[2]));
  y+=43;
  txt('PONTUALIDADE DAS CHEGADAS REGISTRADAS',L,y,8,muted,'bold');y+=6;
  fill([232,239,250]);pdf.roundedRect(L,y,usable,10,2,2,'F');
  if(recorded){
    const onTimeWidth=usable*(early+onTime)/recorded,lateWidth=usable*late/recorded;
    if(onTimeWidth>0){fill(green);pdf.roundedRect(L,y,onTimeWidth,10,2,2,'F')}
    if(lateWidth>0){fill(red);pdf.rect(L+onTimeWidth,y,lateWidth,10,'F')}
  }
  y+=18;
  txt(punctuality+'  no horário ou antes',L,y,12,green,'bold');
  txt(latePercent+'  fora do horário',L+usable/2,y,12,red,'bold');
  y+=13;
  const info=[
    ['No horário',num(onTime)],['Adiantadas',num(early)],['Atrasadas',num(late)],
    ['No show até hoje',percent(noShow,n(totals.scheduled_to_date))],['Aguardando registro',num(totals.pending)],
    ['Agendamentos futuros',num(totals.upcoming)],['Atraso médio',duration(totals.average_late_minutes)],['Tempo total de atrasos',duration(totals.late_minutes)]
  ];
  const infoWidth=usable/4;
  info.forEach(([label,value],i)=>{
    const col=i%4,row=Math.floor(i/4),x=L+col*infoWidth,top=y+row*17;
    stroke(line);pdf.line(x,top,x,top+12);
    txt(label,x+4,top+4,7.5,muted);
    txt(value,x+4,top+11,11,label.toLocaleLowerCase('pt-BR').includes('atraso')?red:navy,'bold');
  });
  y+=42;
  txt('O percentual de pontualidade e atraso considera somente as chegadas registradas.',L,y,8,muted);
  txt('Veículos sem agendamento são apresentados separadamente e não entram no cálculo de atrasos.',L,y+6,8,muted);

  if(mode==='general'){
    newPage('Fornecedores e ocorrências');
    heading('Top 10 fornecedores com mais atrasos','Ordenados pelo maior tempo total de atraso.');
    table(['FORNECEDOR','DIAS COM ATRASO','CHEGADAS ATRASADAS','TEMPO PERDIDO','MÉDIA POR ATRASO'],
      delays.map(row=>[row.supplier_name,num(row.late_days),num(row.late),duration(row.late_minutes),duration(row.average_late_minutes)]),
      [99,34,42,43,43]);
    heading('Fornecedores com mais No show','Ausências registradas sobre os agendamentos até hoje.');
    table(['FORNECEDOR','NO SHOW','AGENDADOS ATÉ HOJE','PERCENTUAL'],
      noShows.map(row=>[row.supplier_name,num(row.no_show),num(row.scheduled_to_date),decimal(row.no_show_percent)+'%']),
      [125,36,58,42]);

    newPage('Chegadas por data e horário');
    heading('Chegadas por data','Comparativo diário dentro do filtro selecionado.');
    table(['DATA','AGENDADOS','CHEGADAS','ATRASOS','TEMPO PERDIDO','NO SHOW'],
      days.map(row=>[day(row.day),num(row.scheduled),num(row.recorded),num(row.late),duration(row.late_minutes),num(row.no_show)]),
      [55,40,40,38,50,38]);
    heading('Atrasos e No show por horário','Ocorrências consolidadas por faixa de agendamento.');
    table(['HORÁRIO','AGENDADOS','CHEGADAS','ATRASOS','NO SHOW','TEMPO PERDIDO'],
      slots.map(row=>[String(row.slot).slice(0,5),num(row.scheduled),num(row.recorded),num(row.late),num(row.no_show),duration(row.late_minutes)]),
      [43,43,43,42,42,48]);
  }

  newPage('Veículos fora da agenda');
  txt('Comparativo até hoje dentro do período selecionado',L,y,10,muted);y+=8;
  const walkinMetrics=[['Total de veículos',num(totalCars),navy],['Carros agendados',num(unscheduled.scheduled),navy],['Carros fora da agenda',num(unscheduled.unscheduled),amber],['% agendados',percent(unscheduled.scheduled,totalCars),navy],['% fora da agenda',percent(unscheduled.unscheduled,totalCars),amber]];
  walkinMetrics.forEach((item,i)=>metric(L+i*(width+gap),y,width,item[0],item[1],item[2]));y+=45;
  heading('Fornecedores com mais veículos fora da agenda','Relação entre chegadas sem agendamento e agendamentos por fornecedor.');
  table(['FORNECEDOR','SEM AGENDA','AGENDADOS','% SEM AGENDA'],
    walkins.map(row=>[row.supplier_name,num(row.unscheduled),num(row.scheduled),decimal(row.percent)+'%']),
    [131,43,43,44]);
  ensure(13);
  txt('Veículos sem agendamento não entram na medição de atrasos.',L,y+3,8,muted);

  const pages=pdf.internal.getNumberOfPages();
  for(let index=1;index<=pages;index++){
    pdf.setPage(index);
    stroke(line);pdf.setLineWidth(.3);pdf.line(L,199,W-R,199);
    txt('PORTAL FLV  |  CHEGADAS CD',L,204,7,muted,'bold');
    txt('Página '+index+' de '+pages,W-R,204,7,muted,'normal','right');
  }
  return pdf;
}
