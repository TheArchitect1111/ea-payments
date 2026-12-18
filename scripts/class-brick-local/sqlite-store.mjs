// Synthetic development only. Never import from a hosted runtime or use real client data.
import { DatabaseSync } from 'node:sqlite';
export function openSyntheticClassStore(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS class_state (
      org TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL CHECK(revision>=0),
      body TEXT NOT NULL CHECK(json_valid(body) AND json_extract(body,'$.organizationId')=org
        AND json_extract(body,'$.portalSlug')=slug AND json_extract(body,'$.version')=1
        AND json_type(body,'$.courses')='array' AND json_type(body,'$.enrollments')='array'
        AND json_type(body,'$.orders')='array')) STRICT;`);
  const scope = t => {
    if (!/^recSynthetic[A-Za-z0-9]+$/.test(t?.organizationId ?? '') || !/^synthetic-[a-z0-9-]+$/.test(t?.portalSlug ?? '')) throw Error('Synthetic tenant required');
    return [t.organizationId,t.portalSlug];
  };
  const encode = (t,s) => {
    const [org,slug]=scope(t);
    if(s?.organizationId!==org||s?.portalSlug!==slug||s.version!==1||!['courses','enrollments','orders'].every(k=>Array.isArray(s[k])))throw Error('Invalid scoped state');
    const body=JSON.stringify(s);
    if(Buffer.byteLength(body)>1024*1024)throw Error('Synthetic state too large');
    return body;
  };
  return Object.freeze({
    provision(t){const [org,slug]=scope(t);const s={organizationId:org,portalSlug:slug,version:1,courses:[],enrollments:[],orders:[]};db.prepare('INSERT INTO class_state(org,slug,revision,body) VALUES(?,?,0,?)').run(org,slug,encode(t,s));},
    read(t){const row=db.prepare('SELECT revision,body FROM class_state WHERE org=? AND slug=?').get(...scope(t));return row?{revision:row.revision,state:JSON.parse(row.body)}:null;},
    compareAndSwap(t,revision,state){const [org,slug]=scope(t);if(!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER)throw Error('Invalid revision');return db.prepare('UPDATE class_state SET body=?,revision=revision+1 WHERE org=? AND slug=? AND revision=?').run(encode(t,state),org,slug,revision).changes===1;},
    backup(path){db.prepare('VACUUM INTO ?').run(path);},
    close(){db.close();}
  });
}
