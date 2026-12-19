// The exclusion constraint arbitrates concurrent writers across server instances.
export async function reservation(query,actor,body){
 const {action,requestId,resource,start,end}=body;
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(requestId)||
    !/^[a-z0-9][a-z0-9-]{0,63}$/.test(resource)||typeof resource!=='string'||
    ![start,end].every(v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v)||
    Date.parse(end)<=Date.parse(start))return Response.json({error:'Invalid reservation'},{status:400});
 const args=[actor.organizationId,actor.subject,requestId,resource,start,end];
 const key='org=$1 and subject=$2 and request_id=$3 and resource=$4 and starts=$5 and ends=$6';
 const read=async()=> (await query(actor,'select request_id from ea_run6.reservations where '+key,args)).rows.length===1;
 const receipt=(status,outcome)=>Response.json({requestId,resource,start,end,outcome},{status});
 if(action==='read')return await read()?receipt(200,'reserved'):receipt(404,'absent');
 if(action==='cancel'){
  const result=await query(actor,'delete from ea_run6.reservations where '+key+' returning request_id',args);
  return result.rows.length?receipt(200,'cancelled'):receipt(404,'absent');
 }
 if(action!=='reserve')return receipt(400,'invalid');
 const inserted=await query(actor,'insert into ea_run6.reservations(org,subject,request_id,resource,starts,ends) values($1,$2,$3,$4,$5,$6) on conflict do nothing returning request_id',args);
 if(inserted.rows.length)return receipt(201,'reserved');
 return await read()?receipt(200,'replay'):receipt(409,'conflict');
}
