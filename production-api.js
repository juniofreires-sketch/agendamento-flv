import { createClient } from '@supabase/supabase-js';

const supabase = createClient(__SUPABASE_URL__, __SUPABASE_PUBLISHABLE_KEY__, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
const vehicleTypes = ['3/4','BITREM','CARRETA 24','CARRETA 26','CARRETA 28','CARRETA 30','FIORINO','TOCO','TRUCK','VUC'];
const cargoTypes = ['Batida / Paletizada','Carga batida','Paletizada','Pallet sobreposto'];
const fail = error => {
  if (!error) return;
  const messages = {
    invalid_credentials: 'Email ou senha incorretos.',
    email_not_confirmed: 'Confirme o email recebido antes de entrar.',
    user_already_exists: 'Este email já está cadastrado.'
  };
  throw new Error(messages[error.code] || error.message || 'Não foi possível concluir a operação.');
};
const localParts = () => {
  const now = new Date();
  return {
    day: new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now),
    time: new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now)
  };
};
const bookingRow = row => ({
  ...row,
  day: row.day,
  slot: String(row.slot).slice(0,5),
  supplier_name: row.suppliers?.name || ''
});
const bookingSelect = 'id,supplier_id,user_id,day,slot,order_number,invoice_number,weight_kg,item_count,box_count,vehicle_type,cargo_type,status,created_at,cancelled_at,no_show_at,suppliers(name)';
async function profileFor(user){
  const {data,error}=await supabase.from('profiles')
    .select('id,name,email,role,status,supplier_id,requested_supplier_name,suppliers(name)')
    .eq('id',user.id).single();
  fail(error);
  if(!data) return null;
  return {
    id:data.id,name:data.name,email:data.email,role:data.role,status:data.status,
    supplier_id:data.supplier_id,supplier_name:data.suppliers?.name || data.requested_supplier_name || null
  };
}
async function signedInProfile(){
  const {data,error}=await supabase.auth.getUser();
  if(error || !data?.user) return null;
  return profileFor(data.user);
}
function endpointId(path){
  const m=/^\/api\/bookings\/(\d+)(?:\/cancel)?$/.exec(path);
  return m ? Number(m[1]) : null;
}
async function editableSupplierBooking(id){
  const profile=await signedInProfile();
  if(!profile||profile.status!=='active'||profile.role!=='supplier'||!profile.supplier_id)
    throw new Error('Apenas fornecedores podem editar seus agendamentos.');
  const {data,error}=await supabase.from('bookings').select('id,day,status,supplier_id').eq('id',id).maybeSingle();
  fail(error);
  if(!data||data.supplier_id!==profile.supplier_id||data.status!=='active'||data.day<=localParts().day)
    throw new Error('Somente agendamentos futuros do seu fornecedor podem ser editados.');
  return data;
}
export async function api(path,method='GET',body){
  const url=new URL(path,location.origin);
  const p=url.pathname;
  if(p==='/api/meta'&&method==='GET'){
    const [{data,error},{data:scheduling,error:schedulingError},settings]=await Promise.all([
      supabase.from('suppliers').select('id,name').is('archived_at',null).order('name').limit(1000),
      supabase.from('scheduling_settings').select('start_time,end_time,interval_minutes,vehicles_per_slot,daily_vehicle_limit').eq('id',1).single(),
      fetch(__SUPABASE_URL__+'/auth/v1/settings',{headers:{apikey:__SUPABASE_PUBLISHABLE_KEY__}})
        .then(response=>response.ok?response.json():null).catch(()=>null)
    ]);
    fail(error);
    fail(schedulingError);
    const now=localParts();
    return {suppliers:data||[],vehicleTypes,cargoTypes,scheduling:{...scheduling,start_time:String(scheduling.start_time).slice(0,5),end_time:String(scheduling.end_time).slice(0,5)},bootstrap:false,googleEnabled:settings?.external?.google===true,today:now.day,current_time:now.time};
  }
  if(p==='/api/me'&&method==='GET'){
    const user=await signedInProfile();
    if(user?.status==='pending'){
      await supabase.auth.signOut();
      return {user:null,pending:true};
    }
    return {user:user?.status==='active'?user:null};
  }
  if(p==='/api/auth/google'&&method==='POST'){
    const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin}});
    fail(error);
    return {ok:true};
  }
  if(p==='/api/register'&&method==='POST'){
    const email=String(body.email||'').trim().toLowerCase();
    if(email==='junior.matheus64@gmail.com')throw new Error('Este email já está reservado para a administração.');
    const supplierName=String(body.supplier_name||'').trim().replace(/\s+/g,' ');
    if(!body?.supplier_id && (supplierName.length<3 || supplierName.length>160))
      throw new Error('Selecione um fornecedor ou digite o nome da empresa.');
    const {data,error}=await supabase.auth.signUp({
      email,
      password:String(body.password||''),
      options:{data:{name:String(body.name||'').trim(),supplier_id:body.supplier_id?Number(body.supplier_id):null,supplier_name:body.supplier_id?null:supplierName}}
    });
    fail(error);
    if(data.session)await supabase.auth.signOut();
    return {message:'Cadastro recebido! Nossa equipe avaliará seus dados. Após a aprovação do administrador, você poderá acessar o portal.'};
  }
  if(p==='/api/login'&&method==='POST'){
    const {data,error}=await supabase.auth.signInWithPassword({
      email:String(body.email||'').trim().toLowerCase(),
      password:String(body.password||'')
    });
    fail(error);
    const user=await profileFor(data.user);
    if(user?.status!=='active'){
      await supabase.auth.signOut();
      throw new Error('Seu cadastro está aguardando aprovação do administrador.');
    }
    return {user};
  }
  if(p==='/api/dashboard'&&method==='GET'){
    const user=await signedInProfile();
    if(!user||user.status!=='active'||!['admin','commercial','cd'].includes(user.role))throw new Error('Sem permissão para acessar este painel.');
    const from=url.searchParams.get('from')||'0001-01-01',to=url.searchParams.get('to')||'9999-12-31';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw new Error('Período inválido.');
    const {data,error}=await supabase.rpc('commercial_dashboard',{p_from:from,p_to:to});
    fail(error);return data;
  }
  if(p==='/api/dashboard/daily-suppliers'&&method==='GET'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','commercial','cd'].includes(profile.role))throw new Error('Sem permiss\u00e3o para acessar este painel.');
    const from=url.searchParams.get('from')||'0001-01-01',to=url.searchParams.get('to')||'9999-12-31';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw new Error('Per\u00edodo inv\u00e1lido.');
    const {data,error}=await supabase.rpc('dashboard_daily_supplier_summary',{p_from:from,p_to:to});
    fail(error);
    const supplierId=profile.role==='admin'?Number(url.searchParams.get('supplier_id')||0):0;
    return (data||[]).filter(row=>!supplierId||Number(row.supplier_id)===supplierId);
  }
  if(p==='/api/dashboard/arrival-performance'&&method==='GET'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','commercial','cd'].includes(profile.role))throw new Error('Sem permissão para consultar o painel de chegadas.');
    const from=url.searchParams.get('from')||localParts().day,to=url.searchParams.get('to')||localParts().day;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw new Error('Período inválido.');
    const supplierId=Number(url.searchParams.get('supplier_id')||0);
    if(supplierId&&profile.role!=='admin')throw new Error('Apenas administradores podem filtrar por fornecedor.');
    const {data,error}=await supabase.rpc('arrival_performance_dashboard',{
      p_from:from,p_to:to,p_supplier_id:supplierId||null
    });fail(error);return data;
  }
  if(p==='/api/notifications'&&method==='GET'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','cd'].includes(profile.role))throw new Error('Sem permiss\u00e3o para acessar notifica\u00e7\u00f5es.');
    const day=localParts().day;
    const {data,error}=await supabase.rpc('arrival_performance_dashboard',{
      p_from:day,p_to:day,p_supplier_id:null
    });fail(error);
    const totals=data?.totals||{};
    const scheduled=Number(totals.scheduled||0),recorded=Number(totals.recorded||0);
    const arrival_completion=scheduled>0&&recorded>=scheduled?{id:'arrival-complete:'+day,day,scheduled,recorded}:null;
    let users=[];
    if(profile.role==='admin'){
      const {data:pending,error:pendingError}=await supabase.from('profiles')
        .select('id,name,email,created_at,requested_supplier_name,suppliers(name)')
        .eq('status','pending').eq('role','supplier').order('created_at');
      fail(pendingError);
      users=(pending||[]).map(row=>({...row,supplier_name:row.suppliers?.name||row.requested_supplier_name||''}));
    }
    return {users,arrival_completion};
  }
  if(p==='/api/dashboard/unscheduled-arrivals'&&method==='GET'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','commercial','cd'].includes(profile.role))throw new Error('Sem permissão para consultar veículos fora da agenda.');
    const from=url.searchParams.get('from')||localParts().day,to=url.searchParams.get('to')||localParts().day;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw new Error('Período inválido.');
    const supplierId=Number(url.searchParams.get('supplier_id')||0);
    if(supplierId&&profile.role!=='admin')throw new Error('Apenas administradores podem filtrar por fornecedor.');
    const {data,error}=await supabase.rpc('unscheduled_arrival_summary',{p_from:from,p_to:to,p_supplier_id:supplierId||null});
    fail(error);return data;
  }
  if(p==='/api/arrivals/unscheduled'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','cd'].includes(profile.role))throw new Error('Apenas CD e administradores podem registrar veículos fora da agenda.');
    if(method==='GET'){
      const day=url.searchParams.get('day')||localParts().day;
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('Informe uma data válida.');
      const {data,error}=await supabase.rpc('list_unscheduled_arrivals',{p_day:day});fail(error);
      return {arrivals:(data||[]).map(row=>({...row,arrival_time:String(row.arrival_time).slice(0,5)}))};
    }
    if(method==='POST'){
      const day=String(body?.day||''),arrivalTime=String(body?.arrival_time||''),supplierId=Number(body?.supplier_id||0);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!supplierId||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(arrivalTime))throw new Error('Informe fornecedor, data e horário de chegada válidos.');
      const {data,error}=await supabase.rpc('record_unscheduled_arrival',{p_supplier_id:supplierId,p_day:day,p_arrival_time:arrivalTime});
      fail(error);return {id:data};
    }
  }
  const deleteUnscheduled=/^\/api\/arrivals\/unscheduled\/(\d+)$/.exec(p);
  if(deleteUnscheduled&&method==='DELETE'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','cd'].includes(profile.role))throw new Error('Apenas CD e administradores podem excluir veículos fora da agenda.');
    const {error}=await supabase.rpc('delete_unscheduled_arrival',{p_id:Number(deleteUnscheduled[1])});fail(error);
    return {ok:true};
  }
  if(p==='/api/arrivals'&&method==='GET'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','cd'].includes(profile.role))throw new Error('Apenas CD e administradores podem consultar chegadas.');
    const day=url.searchParams.get('day')||localParts().day;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('Informe uma data válida.');
    const {data,error}=await supabase.rpc('cd_arrival_bookings_with_status',{p_day:day});fail(error);
    return {bookings:(data||[]).map(row=>({...row,slot:String(row.slot).slice(0,5),arrival_time:row.arrival_time?String(row.arrival_time).slice(0,5):null}))};
  }
  const arrivalNoShow=/^\/api\/arrivals\/(\d+)\/no-show$/.exec(p);
  const undoNoShow=/^\/api\/arrivals\/(\d+)\/undo-no-show$/.exec(p);
  if(undoNoShow&&method==='POST'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','cd'].includes(profile.role))throw new Error('Apenas CD e administradores podem estornar No show.');
    const {error}=await supabase.rpc('undo_cd_booking_no_show',{p_booking_id:Number(undoNoShow[1])});fail(error);
    return {ok:true};
  }
  if(arrivalNoShow&&method==='POST'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','cd'].includes(profile.role))throw new Error('Apenas CD e administradores podem marcar No show.');
    const {error}=await supabase.rpc('mark_cd_booking_no_show',{p_booking_id:Number(arrivalNoShow[1])});
    fail(error);return {ok:true};
  }
  const arrival=/^\/api\/arrivals\/(\d+)$/.exec(p);
  if(arrival&&method==='POST'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','cd'].includes(profile.role))throw new Error('Apenas CD e administradores podem registrar chegadas.');
    const arrivalTime=String(body?.arrival_time||'');
    if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(arrivalTime))throw new Error('Informe um horário de chegada válido.');
    const {error}=await supabase.rpc('record_booking_arrival',{p_booking_id:Number(arrival[1]),p_arrival_time:arrivalTime});
    fail(error);return {ok:true};
  }
  if(p==='/api/dashboard/delays'&&method==='GET'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','commercial','cd'].includes(profile.role))throw new Error('Sem permissão para consultar atrasos.');
    const from=url.searchParams.get('from')||localParts().day,to=url.searchParams.get('to')||localParts().day;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw new Error('Período inválido.');
    const {data,error}=await supabase.rpc('arrival_delay_summary',{p_from:from,p_to:to});fail(error);
    return {suppliers:data||[]};
  }
  const delayDetail=/^\/api\/dashboard\/delays\/(\d+)$/.exec(p);
  if(delayDetail&&method==='GET'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','commercial','cd'].includes(profile.role))throw new Error('Sem permissão para consultar atrasos.');
    const from=url.searchParams.get('from')||localParts().day,to=url.searchParams.get('to')||localParts().day;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw new Error('Período inválido.');
    const {data,error}=await supabase.rpc('arrival_delay_details',{p_from:from,p_to:to,p_supplier_id:Number(delayDetail[1])});fail(error);
    return {arrivals:(data||[]).map(row=>({...row,slot:String(row.slot).slice(0,5),arrival_time:String(row.arrival_time).slice(0,5)}))};
  }
  if(p==='/api/logout'&&method==='POST'){
    const {error}=await supabase.auth.signOut();fail(error);return {ok:true};
  }
  if(p==='/api/availability'&&method==='GET'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','supplier'].includes(profile.role))throw new Error('Este perfil não pode consultar horários de agendamento.');
    const day=url.searchParams.get('day')||'';
    const {data:blockedDay,error:blockedError}=await supabase.from('blocked_booking_days').select('day').eq('day',day).maybeSingle();
    fail(blockedError);
    if(blockedDay)return {slots:[],blocked:true};
    const {data,error}=await supabase.rpc('available_booking_slots',{p_day:day});
    fail(error);
    return {slots:(data||[]).map(row=>String(row.slot).slice(0,5)),blocked:false};
  }
  if(p==='/api/bookings'&&method==='GET'){
    const profile=await signedInProfile();
    if(!profile||!['admin','supplier'].includes(profile.role))throw new Error('Este perfil não tem acesso à lista de agendamentos.');
    const from=url.searchParams.get('from')||'0001-01-01';
    const to=url.searchParams.get('to')||'9999-12-31';
    let query=supabase.from('bookings').select(bookingSelect)
      .gte('day',from).lte('day',to)
      .order('day',{ascending:false}).order('slot',{ascending:false}).order('id',{ascending:false})
      .limit(2000);
    const supplier=url.searchParams.get('supplier_id');
    if(supplier)query=query.eq('supplier_id',Number(supplier));
    const {data,error}=await query;fail(error);
    return {bookings:(data||[]).map(bookingRow)};
  }
  if(p==='/api/bookings'&&method==='POST'){
    const profile=await signedInProfile();
    if(!profile||profile.status!=='active'||!['admin','supplier'].includes(profile.role))
      throw new Error('Este perfil não pode criar agendamentos.');
    if(profile.role==='supplier'&&!profile.supplier_id)
      throw new Error('Seu usuário está sem fornecedor vinculado. Peça ao administrador para corrigir o cadastro antes de agendar.');
    const payload={
      supplier_id:profile.role==='admin'?(body.supplier_id?Number(body.supplier_id):null):profile.supplier_id,
      day:body.day,
      slot:body.slot,
      order_number:body.order_number||null,
      invoice_number:body.invoice_number||null,
      weight_kg:Number(body.weight_kg),
      item_count:Number(body.item_count),
      box_count:body.box_count===''||body.box_count==null?0:Number(body.box_count),
      vehicle_type:body.vehicle_type,
      cargo_type:body.cargo_type
    };
    const {data,error}=await supabase.from('bookings').insert(payload).select(bookingSelect).single();
    fail(error);return {booking:bookingRow(data)};
  }
  const noShow=/^\/api\/bookings\/(\d+)\/no-show$/.exec(p);
  if(noShow&&method==='POST'){
    const profile=await signedInProfile();
    if(!profile||profile.role!=='admin'||profile.status!=='active')throw new Error('Apenas administradores podem marcar No show.');
    const {error}=await supabase.rpc('admin_mark_booking_no_show',{p_booking_id:Number(noShow[1])});
    fail(error);
    const {data,error:readError}=await supabase.from('bookings').select(bookingSelect).eq('id',Number(noShow[1])).single();
    fail(readError);return {booking:bookingRow(data)};
  }
  const id=endpointId(p);
  const editSlots=/^\/api\/bookings\/(\d+)\/edit-slots$/.exec(p);
  if(editSlots&&method==='GET'){
    await editableSupplierBooking(Number(editSlots[1]));
    const day=url.searchParams.get('day')||'';
    if(day<=localParts().day)throw new Error('Escolha uma data futura disponível para edição.');
    const {data,error}=await supabase.rpc('supplier_booking_edit_slots',{p_booking_id:Number(editSlots[1]),p_day:day});
    fail(error);return {slots:(data||[]).map(row=>String(row.slot).slice(0,5)),blocked:false};
  }
  if(id&&method==='PATCH'){
    await editableSupplierBooking(id);
    const {error}=await supabase.rpc('supplier_edit_booking',{
      p_booking_id:id,p_day:body.day,p_slot:body.slot,
      p_order_number:body.order_number||null,p_invoice_number:body.invoice_number||null,
      p_weight_kg:Number(body.weight_kg),p_item_count:Number(body.item_count),
      p_box_count:body.box_count===''||body.box_count==null?0:Number(body.box_count),
      p_vehicle_type:body.vehicle_type,p_cargo_type:body.cargo_type
    });
    fail(error);
    const {data,error:readError}=await supabase.from('bookings').select(bookingSelect).eq('id',id).single();
    fail(readError);return {booking:bookingRow(data)};
  }
  if(id && method==='GET' && !p.endsWith('/cancel')){
    const {data,error}=await supabase.from('bookings').select(bookingSelect).eq('id',id).single();
    fail(error);return {booking:bookingRow(data)};
  }
  if(id && method==='POST' && p.endsWith('/cancel')){
    const {data,error}=await supabase.from('bookings').update({status:'cancelled'}).eq('id',id).select(bookingSelect).single();
    fail(error);return {booking:bookingRow(data)};
  }
  if(p==='/api/admin/pending'&&method==='GET'){
    const {data,error}=await supabase.from('profiles')
      .select('id,name,email,created_at,requested_supplier_name,suppliers(name)')
      .eq('status','pending').eq('role','supplier').order('created_at');
    fail(error);
    return {users:(data||[]).map(row=>({...row,supplier_name:row.suppliers?.name||row.requested_supplier_name||''}))};
  }
  if(p==='/api/admin/users'&&method==='GET'){
    const {data,error}=await supabase.from('profiles')
      .select('id,name,email,role,status,supplier_id,created_at,requested_supplier_name,suppliers(name)')
      .order('created_at',{ascending:false}).limit(2000);
    fail(error);
    return {users:(data||[]).map(row=>({...row,supplier_name:row.suppliers?.name||row.requested_supplier_name||''}))};
  }
  const approve=/^\/api\/admin\/users\/([a-f0-9-]+)\/approve$/.exec(p);
  if(approve&&method==='POST'){
    const {error}=await supabase.rpc('admin_approve_user',{p_user_id:approve[1],p_role:body?.role||'supplier'});
    fail(error);
    return {ok:true};
  }
  if(p==='/api/admin/settings'&&method==='POST'){
    const {error}=await supabase.rpc('admin_update_scheduling_settings',{
      p_start_time:body.start_time,
      p_end_time:body.end_time,
      p_interval_minutes:Number(body.interval_minutes),
      p_vehicles_per_slot:Number(body.vehicles_per_slot),
      p_daily_vehicle_limit:Number(body.daily_vehicle_limit)
    });
    fail(error);
    const {data,error:readError}=await supabase.from('scheduling_settings').select('start_time,end_time,interval_minutes,vehicles_per_slot,daily_vehicle_limit').eq('id',1).single();
    fail(readError);
    return {scheduling:{...data,start_time:String(data.start_time).slice(0,5),end_time:String(data.end_time).slice(0,5)}};
  }
  if(p==='/api/admin/blocked-days'){
    const profile=await signedInProfile();
    if(!profile||profile.role!=='admin')throw new Error('Apenas administradores podem configurar dias bloqueados.');
    if(method==='POST'){
      const {error}=await supabase.rpc('admin_set_booking_day_block',{p_day:body?.day,p_blocked:body?.blocked});
      fail(error);
    }
    const {data,error}=await supabase.from('blocked_booking_days').select('day').order('day');
    fail(error);
    return {days:(data||[]).map(row=>row.day)};
  }
  const updateRole=/^\/api\/admin\/users\/([a-f0-9-]+)\/role$/.exec(p);
  if(updateRole&&method==='POST'){
    const {error}=await supabase.rpc('admin_update_user_role_with_supplier',{
      p_user_id:updateRole[1],p_role:body?.role,p_supplier_id:body?.supplier_id?Number(body.supplier_id):null,
      p_supplier_name:String(body?.supplier_name||'').trim()
    });
    fail(error);return {ok:true};
  }
  const remove=/^\/api\/admin\/users\/([a-f0-9-]+)\/delete$/.exec(p);
  if(remove&&method==='POST'){
    const {error}=await supabase.rpc('admin_delete_supplier_user',{p_user_id:remove[1]});
    fail(error);return {ok:true};
  }
  if(p==='/api/admin/suppliers'&&method==='POST'){
    const name=String(body.name||'').trim().replace(/\s+/g,' ');
    const {data,error}=await supabase.rpc('admin_create_supplier',{p_name:name});
    fail(error);return {supplier:data};
  }
  if(p==='/api/admin/manual-suppliers'&&method==='GET'){
    const profile=await signedInProfile();
    if(!profile||profile.role!=='admin')throw new Error('Apenas administradores podem consultar fornecedores criados manualmente.');
    const {data,error}=await supabase.from('suppliers').select('id,name,archived_at').not('created_by','is',null).is('archived_at',null).order('name');
    fail(error);return {suppliers:data||[]};
  }
  const archiveSupplier=/^\/api\/admin\/manual-suppliers\/(\d+)\/archive$/.exec(p);
  if(archiveSupplier&&method==='POST'){
    const {error}=await supabase.rpc('admin_archive_supplier',{p_supplier_id:Number(archiveSupplier[1])});
    fail(error);return {ok:true};
  }
  throw new Error('Operação não disponível.');
}
