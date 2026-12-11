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
