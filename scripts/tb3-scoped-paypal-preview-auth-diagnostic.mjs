// TB3 scoped Preview OAuth credential verification. This script does not create orders or transactions.
// It logs status only; never reads, prints, stores or exposes credentials or bearer tokens.
const eligible = process.env.VERCEL_ENV === "preview" &&
  process.env.VERCEL_GIT_COMMIT_REF === "codex/tb3-preview-33dd372";
if (!eligible) {
  console.log("TB3_SCOPED_PAYPAL_DIAGNOSTIC " + JSON.stringify({status:"SKIPPED_WRONG_DEPLOYMENT_SCOPE"}));
} else {
  const id = process.env.TB3_PAYPAL_CLIENT_ID?.trim();
  const secret = process.env.TB3_PAYPAL_CLIENT_SECRET?.trim();
  if (!id || !secret) {
    console.log("TB3_SCOPED_PAYPAL_DIAGNOSTIC " + JSON.stringify({
      status:"MISSING_SCOPED_CREDENTIALS",clientIdPresent:!!id,clientSecretPresent:!!secret
    }));
  } else {
    for (const [mode, endpoint] of [
      ["sandbox","https://api-m.sandbox.paypal.com/v1/oauth2/token"],
      ["live","https://api-m.paypal.com/v1/oauth2/token"],
    ]) {
      let status="TRANSPORT_ERROR",httpStatus=0;
      try {
        const res=await fetch(endpoint,{
          method:"POST",
          headers:{
            Authorization:"Basic "+Buffer.from(id+":"+secret).toString("base64"),
            "Content-Type":"application/x-www-form-urlencoded",
            Accept:"application/json",
          },
          body:"grant_type=client_credentials",
          redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000),
        });
        httpStatus=res.status;
        status=res.ok?"AUTHENTICATED":res.status===401?"INVALID_CREDENTIALS":"PROVIDER_REJECTED";
        await res.body?.cancel().catch(()=>{});
      } catch {}
      console.log("TB3_SCOPED_PAYPAL_DIAGNOSTIC "+JSON.stringify({mode,status,httpStatus}));
    }
  }
}
