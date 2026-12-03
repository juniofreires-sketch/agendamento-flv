import test from 'node:test';
import assert from 'node:assert/strict';
import { jsPDF } from 'jspdf';
import { buildArrivalReportPdf } from '../public/arrival-report.js';

test('PDF de Chegadas CD usa o filtro e mantém todas as linhas ao paginar',()=>{
  const report={
    from:'2026-12-03',to:'2026-12-31',supplierName:'FORNECEDOR FILTRADO',
    performance:{
      totals:{scheduled:45,recorded:30,early:5,on_time:10,late:15,no_show:2,scheduled_to_date:40,pending:8,upcoming:5,average_late_minutes:73},
      top_suppliers:Array.from({length:25},(_,i)=>({supplier_name:'ATRASO FORNECEDOR '+i,late_days:1,late:2,late_minutes:400-i,average_late_minutes:200-i})),
      top_no_show:[{supplier_name:'AUSÊNCIA TESTE',no_show:2,scheduled_to_date:10,no_show_percent:20}],
      days:[{day:'2026-12-03',scheduled:12,recorded:9,late:4,late_minutes:95,no_show:1}],
      slots:[{slot:'05:00',scheduled:12,recorded:9,late:4,late_minutes:95,no_show:1}]
    },
    unscheduled:{scheduled:40,unscheduled:3,top_suppliers:[{supplier_name:'FORA DA AGENDA TESTE',unscheduled:3,scheduled:4,percent:42.9}]}
  };
  const pdf=buildArrivalReportPdf(report,jsPDF);
  const drawn=pdf.internal.pages.flat().join('\n');
  assert.ok(pdf.internal.getNumberOfPages()>4);
  for(const text of ['03/12/2026','31/12/2026','FORNECEDOR FILTRADO','ATRASO FORNECEDOR 0','ATRASO FORNECEDOR 24','AUSÊNCIA TESTE','FORA DA AGENDA TESTE','05:00'])assert.ok(drawn.includes(text),text);
  assert.equal(drawn.includes('(continuação) (continuação)'),false);
  assert.equal(report.performance.top_suppliers[0].supplier_name,'ATRASO FORNECEDOR 0');
});
