import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const owner='11111111-1111-4111-8111-111111111111',staff='22222222-2222-4222-8222-222222222222',project='33333333-3333-4333-8333-333333333333',other='44444444-4444-4444-8444-444444444444';
async function database(){
 const db=new PGlite();
 await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE SCHEMA private;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('app.user',true),'')::uuid$$;
 CREATE FUNCTION public.is_director(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
 CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT $1='${owner}'::uuid AND $2='owner'$$;
 CREATE FUNCTION private.user_can_access_project(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT $2='${project}'::uuid AND $1 IN ('${owner}'::uuid,'${staff}'::uuid)$$;
 CREATE FUNCTION private.director_can_read_project(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
 CREATE TABLE public.companies(id uuid PRIMARY KEY,owner_user_id uuid); CREATE TABLE public.projects(id uuid PRIMARY KEY,company_id uuid REFERENCES companies(id),wall_marks jsonb);
 CREATE TABLE public.construction_photos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid REFERENCES projects(id) ON DELETE CASCADE,taken_at timestamptz DEFAULT now());
 GRANT USAGE ON SCHEMA public,auth,private TO authenticated; GRANT SELECT,UPDATE ON public.projects TO authenticated; GRANT SELECT ON public.companies TO authenticated; GRANT SELECT,INSERT,UPDATE,DELETE ON public.construction_photos TO authenticated;
 ALTER TABLE construction_photos ENABLE ROW LEVEL SECURITY; CREATE POLICY base_photos ON construction_photos FOR ALL TO authenticated USING(true) WITH CHECK(true);
 CREATE TABLE public.floors(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid,floor_number integer);
 CREATE TABLE public.project_stages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid,name text,sort_order integer DEFAULT 0);
 CREATE TABLE public.expenses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid,amount numeric,category text,description text,expense_date date,created_by uuid,employee_name text,floor_id uuid);
 CREATE TABLE public.warehouse_receipts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid,receipt_date date,name text,unit text,quantity numeric,unit_price numeric,supplier_fio text,payment_status text,check_number text,docs_source text,created_by uuid);
 CREATE TABLE public.warehouse_issues(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid,project_id uuid,issue_date date,name text,unit text,quantity numeric,unit_price numeric,created_by uuid);
 CREATE TABLE public.cash_operations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid,register_id uuid,shift_id uuid,direction text,source text,source_id uuid,amount numeric,currency text,operation_date date,counterparty text,note text,created_by uuid);
 CREATE FUNCTION public.cash_pick_register(uuid,uuid,text) RETURNS uuid LANGUAGE sql AS $$SELECT '55555555-5555-4555-8555-555555555555'::uuid$$;
 CREATE FUNCTION public.cash_current_shift(uuid) RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;
 GRANT SELECT ON public.expenses,public.warehouse_receipts,public.warehouse_issues,public.cash_operations TO authenticated;
 INSERT INTO companies VALUES('${owner}','${owner}'); INSERT INTO projects VALUES('${project}','${owner}','{}'),('${other}','${owner}','{}');`);
 const sql=await readFile(new URL('../../scripts/vps-construction-block-sync.sql',import.meta.url),'utf8');
 await db.exec(sql);await db.exec(sql);
 await db.exec(`SET ROLE authenticated; SELECT set_config('app.user','${owner}',false);`);
 return db;
}
it('VPS sync is repeatable and locks every writer on a finished level',async()=>{
 const db=await database();try{
 await db.exec(`INSERT INTO construction_elements(project_id,element_key,level,kind,label,status,concrete) VALUES('${project}','0:m1',0,'columns','К-1','done',4); INSERT INTO construction_rates(project_id,level,labour_rate) VALUES('${project}',0,150); INSERT INTO construction_deliveries(project_id,level,material,quantity) VALUES('${project}',0,'concrete',5); INSERT INTO construction_photos(project_id,element_key) VALUES('${project}','0:m1'); INSERT INTO construction_levels VALUES('${project}',0,'Мағозаҳо',true);`);
 for(const sql of [
 `UPDATE construction_elements SET concrete=9 WHERE project_id='${project}'`,
 `UPDATE construction_rates SET labour_rate=200 WHERE project_id='${project}'`,
 `UPDATE construction_deliveries SET level=1 WHERE project_id='${project}'`,
 `INSERT INTO construction_payouts(project_id,level,amount) VALUES('${project}',0,200)`,
 `UPDATE projects SET wall_marks='{}' WHERE id='${project}'`,
 `DELETE FROM construction_photos WHERE project_id='${project}'`,
 ])await assert.rejects(db.exec(sql),/Ошёна барои таҳрир баста аст/);
 await db.exec(`UPDATE construction_levels SET locked=false WHERE project_id='${project}'; UPDATE construction_elements SET status='work' WHERE project_id='${project}';`);
 const marks=await db.query<{wall_marks:Record<string,string>}>(`SELECT wall_marks FROM projects WHERE id='${project}'`);assert.deepEqual(marks.rows[0]?.wall_marks,{});
 }finally{await db.close();}
});
it('engineering reads inherit project access and staff cannot read finance or edit elements',async()=>{
 const db=await database();try{
 await db.exec(`INSERT INTO construction_elements(project_id,element_key,level,kind,label) VALUES('${project}','0:m1',0,'columns','К-1'),('${other}','0:m1',0,'columns','К-2'); INSERT INTO construction_rates(project_id,level,labour_rate) VALUES('${project}',0,150); SELECT set_config('app.user','${staff}',false);`);
 const rows=await db.query<{label:string}>('SELECT label FROM construction_elements');assert.deepEqual(rows.rows,[{label:'К-1'}]);
 const money=await db.query('SELECT * FROM construction_rates');assert.equal(money.rows.length,0);
 await assert.rejects(db.exec(`INSERT INTO construction_elements(project_id,element_key,level,kind,label) VALUES('${project}','0:m2',0,'columns','К-2')`),/row-level security/);
 const changed=await db.query(`UPDATE construction_elements SET label='BAD' WHERE project_id='${project}' RETURNING label`);assert.equal(changed.rows.length,0);
 }finally{await db.close();}
});
it('a permitted project deletion still cascades through locked-level records',async()=>{
 const db=await database();try{
 await db.exec(`INSERT INTO construction_elements(project_id,element_key,level,kind,label) VALUES('${project}','0:m1',0,'columns','К-1'); INSERT INTO construction_photos(project_id,element_key) VALUES('${project}','0:m1'); INSERT INTO construction_levels VALUES('${project}',0,'Мағозаҳо',true); RESET ROLE; DELETE FROM projects WHERE id='${project}';`);
 assert.equal((await db.query('SELECT * FROM construction_elements')).rows.length,0);assert.equal((await db.query('SELECT * FROM construction_photos')).rows.length,0);
 }finally{await db.close();}
});

const count=async(db:PGlite,table:string)=>Number((await db.query<{n:number}>(`SELECT count(*)::int n FROM ${table}`)).rows[0]?.n);
it('a posted delivery is one warehouse receipt and one issue to the block, corrected and removed with it',async()=>{
 const db=await database();try{
 await db.exec(`INSERT INTO construction_deliveries(project_id,level,material,quantity) VALUES('${project}',0,'rebar',2)`);
 assert.equal(await count(db,'warehouse_receipts'),0);
 await db.exec(`INSERT INTO construction_deliveries(project_id,level,material,quantity,unit_price,post_to_warehouse,document) VALUES('${project}',0,'concrete',5,700,true,'N-1')`);
 await db.exec(`UPDATE construction_deliveries SET note='x' WHERE post_to_warehouse`);
 assert.equal(await count(db,'warehouse_receipts'),1);assert.equal(await count(db,'warehouse_issues'),1);
 await db.exec(`UPDATE construction_deliveries SET quantity=6 WHERE post_to_warehouse`);
 const receipt=await db.query<{quantity:string;unit_price:string;name:string;unit:string;check_number:string}>('SELECT quantity,unit_price,name,unit,check_number FROM warehouse_receipts');
 assert.equal(receipt.rows.length,1);assert.equal(Number(receipt.rows[0]?.quantity),6);assert.equal(Number(receipt.rows[0]?.unit_price),700);assert.equal(receipt.rows[0]?.name,'Бетон');assert.equal(receipt.rows[0]?.check_number,'N-1');
 const issue=await db.query<{quantity:string;project_id:string}>('SELECT quantity,project_id FROM warehouse_issues');
 assert.equal(issue.rows.length,1);assert.equal(Number(issue.rows[0]?.quantity),6);assert.equal(issue.rows[0]?.project_id,project);
 await db.exec(`DELETE FROM construction_deliveries WHERE post_to_warehouse`);
 assert.equal(await count(db,'warehouse_receipts'),0);assert.equal(await count(db,'warehouse_issues'),0);
 }finally{await db.close();}
});
it('a posted floor payout is one block expense and one cash operation, and a caller cannot point it at another expense',async()=>{
 const db=await database();try{
 await db.exec(`RESET ROLE; INSERT INTO expenses(id,project_id,amount,category) VALUES('66666666-6666-4666-8666-666666666666','${other}',999,'other'); SET ROLE authenticated;`);
 await db.exec(`INSERT INTO construction_rates(project_id,level,labour_rate,brigade) VALUES('${project}',0,150,'Бригада 1'); INSERT INTO construction_payouts(project_id,level,amount,expense_id) VALUES('${project}',0,50,'66666666-6666-4666-8666-666666666666'); DELETE FROM construction_payouts;`);
 assert.equal(await count(db,'expenses'),1);
 await db.exec(`INSERT INTO construction_payouts(project_id,level,amount,post_to_cash) VALUES('${project}',0,200,true)`);
 const spent=await db.query<{amount:string;category:string;employee_name:string}>(`SELECT amount,category,employee_name FROM expenses WHERE project_id='${project}'`);
 assert.equal(spent.rows.length,1);assert.equal(Number(spent.rows[0]?.amount),200);assert.equal(spent.rows[0]?.category,'masters');assert.equal(spent.rows[0]?.employee_name,'Бригада 1');
 const cash=await db.query<{amount:string;direction:string;source:string}>('SELECT amount,direction,source FROM cash_operations');
 assert.equal(cash.rows.length,1);assert.equal(Number(cash.rows[0]?.amount),200);assert.equal(cash.rows[0]?.direction,'out');assert.equal(cash.rows[0]?.source,'construction_payout');
 await db.exec(`DELETE FROM construction_payouts`);
 assert.equal(await count(db,'expenses'),1);assert.equal(await count(db,'cash_operations'),0);
 }finally{await db.close();}
});
