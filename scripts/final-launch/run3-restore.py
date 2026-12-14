# Verify the existing restore utility against actual isolated sandbox data.
# Raw backup data stays on the disposable runner; only aggregate evidence is uploaded.
import hashlib,json,os,pathlib,sqlite3,subprocess,tempfile,shutil,sys,datetime
assert os.environ.get("GITHUB_ACTIONS")=="true"
assert os.environ.get("GITHUB_REPOSITORY")=="TheArchitect1111/ea-payments"
assert os.environ.get("GITHUB_REF")=="refs/heads/ea/run3-recovery-20261214"
assert os.environ.get("EA_CERTIFICATION_RUN_ENABLED")=="true"
assert os.environ.get("AIRTABLE_API_KEY")
base="appS4r4NJnH5rntzg"
out=pathlib.Path("artifacts/run3-recovery")
out.mkdir(parents=True,exist_ok=True)
proof={"scope":"actual isolated Airtable snapshot restored locally","source":os.environ.get("GITHUB_SHA"),"base":base,"productionMutated":False,"status":"BLOCKED"}
def save(): (out/"restore-proof.json").write_text(json.dumps(proof,indent=2))
save()
def q(s): return '"'+s.replace('"','""')+'"'
def scalar(v):
    if v is None:return None
    if isinstance(v,(list,dict)):return json.dumps(v,separators=(",",":"),ensure_ascii=False)
    if isinstance(v,bool):return "true" if v else "false"
    return str(v)
def run(args,env=None):
    return subprocess.run(args,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=180).returncode
try:
    with tempfile.TemporaryDirectory(prefix="ea-run3-recovery-") as d:
        root=pathlib.Path(d)
        data=root/"export"
        db=root/"restore.sqlite"
        e=os.environ.copy()
        for k in ["AIRTABLE_ACCESS_TOKEN","AIRTABLE_TOKEN","AIRTABLE_PAT","AIRTABLE_BASE_ID","AIRTABLE_PAYMENTS_BASE_ID"]:
            e.pop(k,None)
        e.update(EA_AIRTABLE_BASE_ID=base,EA_RECOVERY_EXPORT_DIR=str(data))
        assert run(["node","scripts/export-airtable-recovery.mjs"],e)==0,"isolated export failed"
        manifest=json.loads((data/"manifest.json").read_text())
        assert manifest["baseId"]==base and manifest["recordCount"]>0
        assert run([sys.executable,"scripts/restore-airtable-recovery.py",str(data),str(db)])==0,"restore failed"
        proof.update(tables=manifest["tableCount"],records=manifest["recordCount"],manifestSha256=hashlib.sha256((data/"manifest.json").read_bytes()).hexdigest())
        checked=0
        fields=0
        with sqlite3.connect(db) as conn:
            assert conn.execute("PRAGMA integrity_check").fetchone()==("ok",)
            for t in manifest["tables"]:
                payload=json.loads((data/t["file"]).read_text())
                ids=[f["id"] for f in payload["table"]["fields"]]
                table=q(t["id"])
                assert conn.execute("SELECT count(*) FROM "+table).fetchone()[0]==len(payload["records"])
                columns=",".join(q(c) for c in ["_created_time"]+ids)
                for row in payload["records"]:
                    actual=conn.execute("SELECT "+columns+" FROM "+table+" WHERE _record_id=?",(row["id"],)).fetchone()
                    expected=tuple([row.get("createdTime")]+[scalar(row.get("fields",{}).get(fid)) for fid in ids])
                    assert actual==expected,"restored field mismatch"
                    checked+=1;fields+=len(ids)
        assert checked==manifest["recordCount"]
        proof.update(integrity="ok",verifiedRecords=checked,verifiedFieldValues=fields)
        broken=root/"corrupt"
        shutil.copytree(data,broken)
        target=broken/manifest["tables"][0]["file"]
        target.write_bytes(target.read_bytes()+b" ")
        assert run([sys.executable,"scripts/restore-airtable-recovery.py",str(broken),str(root/"corrupt.sqlite")])!=0,"corrupt backup was accepted"
        proof["corruptBackupRejected"]=True
        proof["status"]="PASS"
        proof["verifiedAt"]=datetime.datetime.now(datetime.timezone.utc).isoformat()
        save()
    print(json.dumps(proof))
except Exception as ex:
    proof["reason"]=str(ex) if isinstance(ex,AssertionError) else type(ex).__name__
    save()
    print(json.dumps(proof))
    sys.exit(2)
