import { readdir, stat, readFile } from 'node:fs/promises';
import path from 'node:path';

export async function openDatabase(data){
  if(process.env.DATABASE_URL){
    const {createPool}=await import('mysql2/promise');
    const url=new URL(process.env.DATABASE_URL);
    if(url.protocol!=='mysql:'||!url.pathname.slice(1))throw Error('Invalid DATABASE_URL');
    const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
    const tls=process.env.MYSQL_TLS_CA?{ca:await readFile(process.env.MYSQL_TLS_CA),rejectUnauthorized:true}:undefined;
    if(!tls&&(!local||process.env.NODE_ENV==='production'))throw Error('MySQL TLS CA required outside local development');
    const pool=createPool({ssl:tls,...(!tls&&local?{allowPublicKeyRetrieval:true}:{}),host:url.hostname,port:Number(url.port||3306),user:decodeURIComponent(url.username),password:decodeURIComponent(url.password),database:decodeURIComponent(url.pathname.slice(1)),charset:'utf8mb4',connectionLimit:10,queueLimit:100,waitForConnections:true,connectTimeout:10000});
    try{
      for(const ddl of `CREATE TABLE IF NOT EXISTS users(id CHAR(36) PRIMARY KEY, email VARCHAR(254) UNIQUE NOT NULL, password VARCHAR(200) NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(hash CHAR(64) PRIMARY KEY, user_id CHAR(36) NOT NULL, expires BIGINT NOT NULL, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, INDEX sessions_expires(expires));
CREATE TABLE IF NOT EXISTS projects(id CHAR(36) PRIMARY KEY, owner CHAR(36) NOT NULL, title VARCHAR(160) NOT NULL, client VARCHAR(160) NOT NULL, share_hash CHAR(64) UNIQUE, expires BIGINT NOT NULL DEFAULT 0, released TINYINT NOT NULL DEFAULT 0, created BIGINT NOT NULL, FOREIGN KEY (owner) REFERENCES users(id), INDEX projects_owner(owner,created));
CREATE TABLE IF NOT EXISTS files(id CHAR(36) PRIMARY KEY, project CHAR(36) NOT NULL, name VARCHAR(200) NOT NULL, pages INT NOT NULL, bytes BIGINT NOT NULL, stored_bytes BIGINT NOT NULL, FOREIGN KEY (project) REFERENCES projects(id) ON DELETE CASCADE, INDEX files_project(project));
CREATE TABLE IF NOT EXISTS feedback(id CHAR(36) PRIMARY KEY, file_id CHAR(36) NOT NULL, page INT NOT NULL, actor VARCHAR(10) NOT NULL, kind VARCHAR(12) NOT NULL, message VARCHAR(2000) NOT NULL, resolved TINYINT NOT NULL DEFAULT 0, created BIGINT NOT NULL, FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE, INDEX feedback_file(file_id,created,id));
CREATE TABLE IF NOT EXISTS activity(id CHAR(36) PRIMARY KEY, project_id CHAR(36) NOT NULL, kind VARCHAR(24) NOT NULL, file_name VARCHAR(200) NOT NULL, created BIGINT NOT NULL, unread TINYINT NOT NULL DEFAULT 0, FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE, INDEX activity_project(project_id,created,id));
CREATE TABLE IF NOT EXISTS portfolios(owner CHAR(36) PRIMARY KEY, slug VARCHAR(48) NOT NULL UNIQUE, draft MEDIUMTEXT NOT NULL, published MEDIUMTEXT NULL, updated BIGINT NOT NULL, FOREIGN KEY (owner) REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS portfolio_images(id CHAR(36) PRIMARY KEY, owner CHAR(36) NOT NULL, bytes BIGINT NOT NULL, created BIGINT NOT NULL, FOREIGN KEY (owner) REFERENCES users(id) ON DELETE CASCADE, INDEX portfolio_images_owner(owner));
CREATE TABLE IF NOT EXISTS portfolio_leads(id CHAR(36) PRIMARY KEY, owner CHAR(36) NOT NULL, name VARCHAR(120) NOT NULL, contact VARCHAR(254) NOT NULL, message VARCHAR(2000) NOT NULL, created BIGINT NOT NULL, FOREIGN KEY (owner) REFERENCES users(id) ON DELETE CASCADE, INDEX portfolio_leads_owner(owner,created));
CREATE TABLE IF NOT EXISTS crm_payments(id CHAR(36) PRIMARY KEY, deal_id CHAR(36) NOT NULL, amount_minor BIGINT NOT NULL, paid_on CHAR(10) NOT NULL, note VARCHAR(400) NOT NULL, FOREIGN KEY (deal_id) REFERENCES portfolio_leads(id) ON DELETE CASCADE, INDEX crm_payments_deal(deal_id,paid_on));
CREATE TABLE IF NOT EXISTS crm_expenses(id CHAR(36) PRIMARY KEY, owner CHAR(36) NOT NULL, currency CHAR(3) NOT NULL, amount_minor BIGINT NOT NULL, spent_on CHAR(10) NOT NULL, category VARCHAR(80) NOT NULL, note VARCHAR(400) NOT NULL, FOREIGN KEY (owner) REFERENCES users(id) ON DELETE CASCADE, INDEX crm_expenses_owner(owner,spent_on));
CREATE TABLE IF NOT EXISTS subscriptions(owner CHAR(36) PRIMARY KEY, plan VARCHAR(16) NOT NULL, expires BIGINT NOT NULL, FOREIGN KEY (owner) REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS plan_requests(owner CHAR(36) PRIMARY KEY, plan VARCHAR(16) NOT NULL, created BIGINT NOT NULL, FOREIGN KEY (owner) REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS subscription_events(id CHAR(36) PRIMARY KEY, owner CHAR(36) NOT NULL, plan VARCHAR(16) NOT NULL, expires BIGINT NOT NULL, created BIGINT NOT NULL, FOREIGN KEY (owner) REFERENCES users(id) ON DELETE CASCADE, INDEX subscription_events_owner(owner,created));
CREATE TABLE IF NOT EXISTS admins(owner CHAR(36) PRIMARY KEY, FOREIGN KEY (owner) REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS admin_audit(id CHAR(36) PRIMARY KEY, actor VARCHAR(254) NOT NULL, target VARCHAR(254) NOT NULL, action VARCHAR(32) NOT NULL, detail VARCHAR(400) NOT NULL, created BIGINT NOT NULL, INDEX admin_audit_created(created));
CREATE TABLE IF NOT EXISTS trials(owner CHAR(36) PRIMARY KEY, created BIGINT NOT NULL, FOREIGN KEY (owner) REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS promo_codes(id CHAR(36) PRIMARY KEY, digest CHAR(64) UNIQUE NOT NULL, label VARCHAR(100) NOT NULL, plan VARCHAR(16) NOT NULL, days INT NOT NULL, max_uses INT NOT NULL, expires BIGINT NOT NULL, disabled TINYINT NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS promo_uses(code_id CHAR(36) NOT NULL, owner CHAR(36) NOT NULL, created BIGINT NOT NULL, PRIMARY KEY(code_id,owner), FOREIGN KEY(code_id) REFERENCES promo_codes(id), FOREIGN KEY(owner) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS support_tickets(id CHAR(36) PRIMARY KEY, owner CHAR(36) NOT NULL, subject VARCHAR(160) NOT NULL, status VARCHAR(16) NOT NULL, created BIGINT NOT NULL, updated BIGINT NOT NULL, FOREIGN KEY(owner) REFERENCES users(id) ON DELETE CASCADE, INDEX support_owner(owner,updated), INDEX support_status(status,updated));
CREATE TABLE IF NOT EXISTS support_messages(id CHAR(36) PRIMARY KEY, ticket_id CHAR(36) NOT NULL, actor VARCHAR(16) NOT NULL, message TEXT NOT NULL, created BIGINT NOT NULL, FOREIGN KEY(ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE, INDEX support_messages_ticket(ticket_id,created));
CREATE TABLE IF NOT EXISTS account_tokens(owner CHAR(36) NOT NULL, kind VARCHAR(12) NOT NULL, digest CHAR(64) UNIQUE NOT NULL, expires BIGINT NOT NULL, PRIMARY KEY(owner,kind), FOREIGN KEY(owner) REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS market_profiles(owner CHAR(36) PRIMARY KEY, name VARCHAR(100) NOT NULL, specialty VARCHAR(32) NOT NULL, bio TEXT NOT NULL, rules_version VARCHAR(16) NOT NULL, accepted BIGINT NOT NULL, FOREIGN KEY(owner) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS market_orders(id CHAR(36) PRIMARY KEY, owner CHAR(36) NOT NULL, worker CHAR(36), title VARCHAR(160) NOT NULL, specialty VARCHAR(32) NOT NULL, task VARCHAR(32) NOT NULL, description TEXT NOT NULL, deadline CHAR(10) NOT NULL, currency CHAR(3) NOT NULL, budget BIGINT NOT NULL, images TEXT NOT NULL, status VARCHAR(16) NOT NULL, created BIGINT NOT NULL, FOREIGN KEY(owner) REFERENCES users(id), FOREIGN KEY(worker) REFERENCES users(id), INDEX market_orders_status(status,created), INDEX market_orders_owner(owner,created));
CREATE TABLE IF NOT EXISTS market_workspaces(order_id CHAR(36) PRIMARY KEY,project_id CHAR(36) UNIQUE,lead_id CHAR(36) UNIQUE,review_enabled TINYINT NOT NULL DEFAULT 0,FOREIGN KEY(order_id) REFERENCES market_orders(id),FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE SET NULL,FOREIGN KEY(lead_id) REFERENCES portfolio_leads(id) ON DELETE SET NULL);
CREATE TABLE IF NOT EXISTS market_order_plans(order_id CHAR(36) PRIMARY KEY,revision INT NOT NULL,stages TEXT NOT NULL,history MEDIUMTEXT NOT NULL,FOREIGN KEY(order_id) REFERENCES market_orders(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS market_document_drafts(order_id CHAR(36) NOT NULL,owner CHAR(36) NOT NULL,kind VARCHAR(16) NOT NULL,content MEDIUMTEXT NOT NULL,updated BIGINT NOT NULL,PRIMARY KEY(order_id,owner,kind),FOREIGN KEY(order_id) REFERENCES market_orders(id) ON DELETE CASCADE,FOREIGN KEY(owner) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS market_order_moderation(order_id CHAR(36) PRIMARY KEY, reason VARCHAR(400) NOT NULL, created BIGINT NOT NULL, FOREIGN KEY(order_id) REFERENCES market_orders(id));
CREATE TABLE IF NOT EXISTS market_offers(order_id CHAR(36) NOT NULL, worker CHAR(36) NOT NULL, message VARCHAR(2000) NOT NULL, created BIGINT NOT NULL, PRIMARY KEY(order_id,worker), FOREIGN KEY(order_id) REFERENCES market_orders(id), FOREIGN KEY(worker) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS market_reviews(order_id CHAR(36) NOT NULL, author CHAR(36) NOT NULL, target CHAR(36) NOT NULL, rating INT NOT NULL, message VARCHAR(2000) NOT NULL, created BIGINT NOT NULL, PRIMARY KEY(order_id,author), FOREIGN KEY(order_id) REFERENCES market_orders(id), FOREIGN KEY(author) REFERENCES users(id), FOREIGN KEY(target) REFERENCES users(id), INDEX market_reviews_target(target,created));
CREATE TABLE IF NOT EXISTS market_notices(id CHAR(36) PRIMARY KEY, owner CHAR(36) NOT NULL, order_id CHAR(36) NOT NULL, kind VARCHAR(32) NOT NULL, created BIGINT NOT NULL, seen TINYINT NOT NULL DEFAULT 0, FOREIGN KEY(owner) REFERENCES users(id), FOREIGN KEY(order_id) REFERENCES market_orders(id), INDEX market_notices_owner(owner,created));
CREATE TABLE IF NOT EXISTS account_blocks(owner CHAR(36) PRIMARY KEY, reason VARCHAR(400) NOT NULL, created BIGINT NOT NULL, FOREIGN KEY(owner) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS telegram_pairs(owner CHAR(36) PRIMARY KEY,digest CHAR(64) UNIQUE NOT NULL,expires BIGINT NOT NULL,lang VARCHAR(2) NOT NULL,FOREIGN KEY(owner) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS telegram_links(owner CHAR(36) PRIMARY KEY,chat_id VARCHAR(24) UNIQUE NOT NULL,created BIGINT NOT NULL,lang VARCHAR(2) NOT NULL,FOREIGN KEY(owner) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS telegram_sent(notice_id CHAR(36) PRIMARY KEY,created BIGINT NOT NULL,FOREIGN KEY(notice_id) REFERENCES market_notices(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS market_messages(id CHAR(36) PRIMARY KEY,order_id CHAR(36) NOT NULL,worker CHAR(36) NOT NULL,author CHAR(36) NOT NULL,message TEXT NOT NULL,created BIGINT NOT NULL,FOREIGN KEY(order_id) REFERENCES market_orders(id),FOREIGN KEY(worker) REFERENCES users(id),FOREIGN KEY(author) REFERENCES users(id),INDEX market_thread(order_id,worker,created,id));
CREATE TABLE IF NOT EXISTS market_message_reads(message_id CHAR(36) PRIMARY KEY, reader CHAR(36) NOT NULL, read_at BIGINT NOT NULL, FOREIGN KEY(message_id) REFERENCES market_messages(id) ON DELETE CASCADE, FOREIGN KEY(reader) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS market_chat_images(message_id CHAR(36) PRIMARY KEY, owner CHAR(36) NOT NULL, bytes BIGINT NOT NULL, FOREIGN KEY(message_id) REFERENCES market_messages(id) ON DELETE CASCADE, FOREIGN KEY(owner) REFERENCES users(id), INDEX market_chat_images_owner(owner));
CREATE TABLE IF NOT EXISTS market_reports(id CHAR(36) PRIMARY KEY,reporter CHAR(36) NOT NULL,kind VARCHAR(16) NOT NULL,target CHAR(36) NOT NULL,secondary_id CHAR(36) NOT NULL,reason VARCHAR(24) NOT NULL,detail VARCHAR(2000) NOT NULL,snapshot TEXT NOT NULL,status VARCHAR(16) NOT NULL,decision VARCHAR(400),created BIGINT NOT NULL,updated BIGINT NOT NULL,FOREIGN KEY(reporter) REFERENCES users(id),INDEX market_reports_status(status,created),INDEX market_reports_reporter(reporter,created));
CREATE TABLE IF NOT EXISTS market_profile_details(owner CHAR(36) PRIMARY KEY,headline VARCHAR(160) NOT NULL,skills TEXT NOT NULL,languages TEXT NOT NULL,experience INT NOT NULL,rate BIGINT NOT NULL,currency CHAR(3) NOT NULL,availability VARCHAR(16) NOT NULL,avatar CHAR(36) NOT NULL,cover CHAR(36) NOT NULL,views BIGINT NOT NULL DEFAULT 0,FOREIGN KEY(owner) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS market_favorites(owner CHAR(36) NOT NULL,target CHAR(36) NOT NULL,created BIGINT NOT NULL,PRIMARY KEY(owner,target),FOREIGN KEY(owner) REFERENCES users(id),FOREIGN KEY(target) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS market_invitations(order_id CHAR(36) NOT NULL,worker CHAR(36) NOT NULL,status VARCHAR(16) NOT NULL,created BIGINT NOT NULL,PRIMARY KEY(order_id,worker),FOREIGN KEY(order_id) REFERENCES market_orders(id),FOREIGN KEY(worker) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS notification_prefs(owner CHAR(36) PRIMARY KEY, settings TEXT NOT NULL, since_at BIGINT NOT NULL, FOREIGN KEY(owner) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS notification_events(id CHAR(36) PRIMARY KEY,owner CHAR(36) NOT NULL,kind VARCHAR(24) NOT NULL,ref VARCHAR(80) NOT NULL,quantity INT NOT NULL DEFAULT 1,created BIGINT NOT NULL,seen TINYINT NOT NULL DEFAULT 0,telegram_done TINYINT NOT NULL DEFAULT 0,FOREIGN KEY(owner) REFERENCES users(id),UNIQUE KEY notification_dedupe(owner,kind,ref),INDEX notification_owner(owner,created),INDEX notification_delivery(telegram_done,created));`.split(';').filter(x=>x.trim()))await pool.query(ddl);
      for(const [table,column,definition] of [
        ['users','registered_at','BIGINT NULL'],['users','verified_at','BIGINT NULL'],['market_profiles','available','TINYINT NOT NULL DEFAULT 1'],
        ['projects','share_password','VARCHAR(200) NULL'],
        ['projects','view_count','BIGINT NOT NULL DEFAULT 0'],
        ['projects','last_view','BIGINT NOT NULL DEFAULT 0'],
        ['files','version_group','CHAR(36) NULL'],
        ['files','version_no','INT NOT NULL DEFAULT 1'],
        ['feedback','pin_x','INT NULL'],['feedback','pin_y','INT NULL'],
        ['portfolio_leads','stage',"VARCHAR(16) NOT NULL DEFAULT 'new'"],
        ['portfolio_leads','deal_title',"VARCHAR(160) NOT NULL DEFAULT ''"],
        ['portfolio_leads','currency',"CHAR(3) NOT NULL DEFAULT 'RUB'"],
        ['portfolio_leads','amount_minor','BIGINT NOT NULL DEFAULT 0'],
        ['portfolio_leads','paid_minor','BIGINT NOT NULL DEFAULT 0'],
        ['portfolio_leads','deadline',"VARCHAR(10) NOT NULL DEFAULT ''"],
        ['portfolio_leads','notes','TEXT NULL'],
        ['portfolio_leads','project_id','CHAR(36) NULL'],
        ['portfolio_leads','source',"VARCHAR(12) NOT NULL DEFAULT 'portfolio'"],
        ['market_offers','price','BIGINT NULL'],['market_offers','deadline','CHAR(10) NULL'],
        ['sessions','public_id','CHAR(36) NULL'],['sessions','device','VARCHAR(100) NULL'],['sessions','issued_at','BIGINT NULL'],['sessions','last_seen','BIGINT NULL'],
        ['users','preferred_role','VARCHAR(16) NULL'],['users','offer_templates','TEXT NULL'],
        ['users','service_packages','TEXT NULL'],['market_offers','package_snapshot','TEXT NULL'],
        ['market_messages','reply_to','CHAR(36) NULL'],['market_messages','edited_at','BIGINT NULL'],['market_messages','deleted_at','BIGINT NULL'],['market_messages','pinned_at','BIGINT NULL'],['market_profiles','legal_status',"VARCHAR(16) NOT NULL DEFAULT 'unknown'"],['market_orders','legal_requirement',"VARCHAR(16) NOT NULL DEFAULT 'any'"]
      ]){
        const [cols]=await pool.query('SHOW COLUMNS FROM '+table+' LIKE ?',[column]);
        if(!cols.length)await pool.query('ALTER TABLE '+table+' ADD COLUMN '+column+' '+definition);
      }
    }catch(e){await pool.end();throw e;}
    const all=async(s,...a)=>(await pool.execute(s,a))[0];
    const transaction=async(statements)=>{const c=await pool.getConnection();try{await c.beginTransaction();for(const [sql,...args] of statements)await c.execute(sql,args);await c.commit();}catch(e){await c.rollback();throw e;}finally{c.release();}};
    return {all,query:async(s,...a)=>(await all(s,...a))[0],run:all,transaction,close:()=>pool.end()};
  }
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(path.join(data,'viewly.sqlite'));
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, client TEXT NOT NULL, share_hash TEXT UNIQUE, expires INTEGER NOT NULL DEFAULT 0, released INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, name TEXT NOT NULL, pages INTEGER NOT NULL, bytes INTEGER NOT NULL, stored_bytes INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS projects_owner ON projects(owner);
CREATE INDEX IF NOT EXISTS files_project ON files(project);
CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY, file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE, page INTEGER NOT NULL, actor TEXT NOT NULL, kind TEXT NOT NULL, message TEXT NOT NULL, resolved INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS feedback_file ON feedback(file_id,created,id);
CREATE TABLE IF NOT EXISTS activity(id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, kind TEXT NOT NULL, file_name TEXT NOT NULL, created INTEGER NOT NULL, unread INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS activity_project ON activity(project_id,created,id);
CREATE TABLE IF NOT EXISTS portfolios(owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, slug TEXT NOT NULL UNIQUE, draft TEXT NOT NULL, published TEXT, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS portfolio_images(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, bytes INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS portfolio_images_owner ON portfolio_images(owner);
CREATE TABLE IF NOT EXISTS portfolio_leads(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, contact TEXT NOT NULL, message TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS portfolio_leads_owner ON portfolio_leads(owner,created);
CREATE TABLE IF NOT EXISTS crm_payments(id TEXT PRIMARY KEY, deal_id TEXT NOT NULL REFERENCES portfolio_leads(id) ON DELETE CASCADE, amount_minor INTEGER NOT NULL, paid_on TEXT NOT NULL, note TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS crm_payments_deal ON crm_payments(deal_id,paid_on);
CREATE TABLE IF NOT EXISTS crm_expenses(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, currency TEXT NOT NULL, amount_minor INTEGER NOT NULL, spent_on TEXT NOT NULL, category TEXT NOT NULL, note TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS crm_expenses_owner ON crm_expenses(owner,spent_on);
CREATE TABLE IF NOT EXISTS subscriptions(owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, plan TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS plan_requests(owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, plan TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS subscription_events(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, plan TEXT NOT NULL, expires INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS subscription_events_owner ON subscription_events(owner,created);
CREATE TABLE IF NOT EXISTS admins(owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS admin_audit(id TEXT PRIMARY KEY, actor TEXT NOT NULL, target TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS admin_audit_created ON admin_audit(created);
CREATE TABLE IF NOT EXISTS trials(owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS promo_codes(id TEXT PRIMARY KEY,digest TEXT UNIQUE NOT NULL,label TEXT NOT NULL,plan TEXT NOT NULL,days INTEGER NOT NULL,max_uses INTEGER NOT NULL,expires INTEGER NOT NULL,disabled INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS promo_uses(code_id TEXT NOT NULL REFERENCES promo_codes(id),owner TEXT NOT NULL REFERENCES users(id),created INTEGER NOT NULL,PRIMARY KEY(code_id,owner));
CREATE TABLE IF NOT EXISTS support_tickets(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,subject TEXT NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS support_owner ON support_tickets(owner,updated);
CREATE INDEX IF NOT EXISTS support_status ON support_tickets(status,updated);
CREATE TABLE IF NOT EXISTS support_messages(id TEXT PRIMARY KEY,ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,actor TEXT NOT NULL,message TEXT NOT NULL,created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS support_messages_ticket ON support_messages(ticket_id,created);
CREATE TABLE IF NOT EXISTS account_tokens(owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL,digest TEXT UNIQUE NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(owner,kind));
CREATE TABLE IF NOT EXISTS market_profiles(owner TEXT PRIMARY KEY REFERENCES users(id),name TEXT NOT NULL,specialty TEXT NOT NULL,bio TEXT NOT NULL,rules_version TEXT NOT NULL,accepted INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS market_orders(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id),worker TEXT REFERENCES users(id),title TEXT NOT NULL,specialty TEXT NOT NULL,task TEXT NOT NULL,description TEXT NOT NULL,deadline TEXT NOT NULL,currency TEXT NOT NULL,budget INTEGER NOT NULL,images TEXT NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS market_workspaces(order_id TEXT PRIMARY KEY REFERENCES market_orders(id),project_id TEXT UNIQUE REFERENCES projects(id) ON DELETE SET NULL,lead_id TEXT UNIQUE REFERENCES portfolio_leads(id) ON DELETE SET NULL,review_enabled INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS market_order_plans(order_id TEXT PRIMARY KEY REFERENCES market_orders(id) ON DELETE CASCADE,revision INTEGER NOT NULL,stages TEXT NOT NULL,history TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS market_document_drafts(order_id TEXT NOT NULL REFERENCES market_orders(id) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL,content TEXT NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(order_id,owner,kind));
CREATE TABLE IF NOT EXISTS market_order_moderation(order_id TEXT PRIMARY KEY REFERENCES market_orders(id),reason TEXT NOT NULL,created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS market_orders_status ON market_orders(status,created);
CREATE INDEX IF NOT EXISTS market_orders_owner ON market_orders(owner,created);
CREATE TABLE IF NOT EXISTS market_offers(order_id TEXT NOT NULL REFERENCES market_orders(id),worker TEXT NOT NULL REFERENCES users(id),message TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(order_id,worker));
CREATE TABLE IF NOT EXISTS market_reviews(order_id TEXT NOT NULL REFERENCES market_orders(id),author TEXT NOT NULL REFERENCES users(id),target TEXT NOT NULL REFERENCES users(id),rating INTEGER NOT NULL,message TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(order_id,author));
CREATE INDEX IF NOT EXISTS market_reviews_target ON market_reviews(target,created);
CREATE TABLE IF NOT EXISTS market_notices(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id),order_id TEXT NOT NULL REFERENCES market_orders(id),kind TEXT NOT NULL,created INTEGER NOT NULL,seen INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS market_notices_owner ON market_notices(owner,created);
CREATE TABLE IF NOT EXISTS account_blocks(owner TEXT PRIMARY KEY REFERENCES users(id),reason TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS telegram_pairs(owner TEXT PRIMARY KEY REFERENCES users(id),digest TEXT UNIQUE NOT NULL,expires INTEGER NOT NULL,lang TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS telegram_links(owner TEXT PRIMARY KEY REFERENCES users(id),chat_id TEXT UNIQUE NOT NULL,created INTEGER NOT NULL,lang TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS telegram_sent(notice_id TEXT PRIMARY KEY REFERENCES market_notices(id) ON DELETE CASCADE,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS market_messages(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES market_orders(id),worker TEXT NOT NULL REFERENCES users(id),author TEXT NOT NULL REFERENCES users(id),message TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS market_message_reads(message_id TEXT PRIMARY KEY REFERENCES market_messages(id) ON DELETE CASCADE, reader TEXT NOT NULL REFERENCES users(id), read_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS market_chat_images(message_id TEXT PRIMARY KEY REFERENCES market_messages(id) ON DELETE CASCADE, owner TEXT NOT NULL REFERENCES users(id), bytes INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS market_chat_images_owner ON market_chat_images(owner);
CREATE INDEX IF NOT EXISTS market_thread ON market_messages(order_id,worker,created,id);
CREATE TABLE IF NOT EXISTS market_reports(id TEXT PRIMARY KEY,reporter TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL,target TEXT NOT NULL,secondary_id TEXT NOT NULL,reason TEXT NOT NULL,detail TEXT NOT NULL,snapshot TEXT NOT NULL,status TEXT NOT NULL,decision TEXT,created INTEGER NOT NULL,updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS market_reports_status ON market_reports(status,created);
CREATE INDEX IF NOT EXISTS market_reports_reporter ON market_reports(reporter,created);
CREATE TABLE IF NOT EXISTS market_profile_details(owner TEXT PRIMARY KEY REFERENCES users(id),headline TEXT NOT NULL,skills TEXT NOT NULL,languages TEXT NOT NULL,experience INTEGER NOT NULL,rate INTEGER NOT NULL,currency TEXT NOT NULL,availability TEXT NOT NULL,avatar TEXT NOT NULL,cover TEXT NOT NULL,views INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS market_favorites(owner TEXT NOT NULL REFERENCES users(id),target TEXT NOT NULL REFERENCES users(id),created INTEGER NOT NULL,PRIMARY KEY(owner,target));
CREATE TABLE IF NOT EXISTS market_invitations(order_id TEXT NOT NULL REFERENCES market_orders(id),worker TEXT NOT NULL REFERENCES users(id),status TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(order_id,worker));
CREATE TABLE IF NOT EXISTS notification_prefs(owner TEXT PRIMARY KEY REFERENCES users(id),settings TEXT NOT NULL,since_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notification_events(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL,ref TEXT NOT NULL,quantity INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL,seen INTEGER NOT NULL DEFAULT 0,telegram_done INTEGER NOT NULL DEFAULT 0,UNIQUE(owner,kind,ref));
CREATE INDEX IF NOT EXISTS notification_owner ON notification_events(owner,created);
CREATE INDEX IF NOT EXISTS notification_delivery ON notification_events(telegram_done,created);`);
  if(!db.prepare('PRAGMA table_info(files)').all().some(c=>c.name==='stored_bytes'))db.exec('ALTER TABLE files ADD COLUMN stored_bytes INTEGER NOT NULL DEFAULT 0');
  for(const [table,column,definition] of [
    ['users','registered_at','INTEGER'],['users','verified_at','INTEGER'],['market_profiles','available','INTEGER NOT NULL DEFAULT 1'],
    ['projects','share_password','TEXT'],
    ['projects','view_count','INTEGER NOT NULL DEFAULT 0'],
    ['projects','last_view','INTEGER NOT NULL DEFAULT 0'],
    ['files','version_group','TEXT'],
    ['files','version_no','INTEGER NOT NULL DEFAULT 1'],
    ['feedback','pin_x','INTEGER'],['feedback','pin_y','INTEGER'],
    ['portfolio_leads','stage',"TEXT NOT NULL DEFAULT 'new'"],
    ['portfolio_leads','deal_title',"TEXT NOT NULL DEFAULT ''"],
    ['portfolio_leads','currency',"TEXT NOT NULL DEFAULT 'RUB'"],
    ['portfolio_leads','amount_minor','INTEGER NOT NULL DEFAULT 0'],
    ['portfolio_leads','paid_minor','INTEGER NOT NULL DEFAULT 0'],
    ['portfolio_leads','deadline',"TEXT NOT NULL DEFAULT ''"],
    ['portfolio_leads','notes','TEXT'],
    ['portfolio_leads','project_id','TEXT'],
    ['portfolio_leads','source',"TEXT NOT NULL DEFAULT 'portfolio'"],
    ['market_offers','price','INTEGER'],['market_offers','deadline','TEXT'],
    ['sessions','public_id','TEXT'],['sessions','device','TEXT'],['sessions','issued_at','INTEGER'],['sessions','last_seen','INTEGER'],
    ['users','preferred_role','TEXT'],['users','offer_templates','TEXT'],
    ['users','service_packages','TEXT'],['market_offers','package_snapshot','TEXT'],
    ['market_messages','reply_to','TEXT'],['market_messages','edited_at','INTEGER'],['market_messages','deleted_at','INTEGER'],['market_messages','pinned_at','INTEGER'],['market_profiles','legal_status',"TEXT NOT NULL DEFAULT 'unknown'"],['market_orders','legal_requirement',"TEXT NOT NULL DEFAULT 'any'"]
  ]){
    if(!db.prepare('PRAGMA table_info('+table+')').all().some(c=>c.name===column))db.exec('ALTER TABLE '+table+' ADD COLUMN '+column+' '+definition);
  }
  for(const f of db.prepare('SELECT id,bytes FROM files WHERE stored_bytes=0').all()){
    let size=0;try{for(const entry of await readdir(path.join(data,f.id)))size+=(await stat(path.join(data,f.id,entry))).size;}catch{size=f.bytes;}
    db.prepare('UPDATE files SET stored_bytes=? WHERE id=?').run(Math.max(f.bytes,size),f.id);
  }
  // The transaction callback must be synchronous for SQLite so unrelated HTTP requests cannot interleave.
  const transaction=async(statements)=>{db.exec('BEGIN IMMEDIATE');try{for(const [sql,...args] of statements)db.prepare(sql).run(...args);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}};
  return {query:async(s,...a)=>db.prepare(s).get(...a),all:async(s,...a)=>db.prepare(s).all(...a),run:async(s,...a)=>db.prepare(s).run(...a),transaction,close:async()=>db.close()};
}
