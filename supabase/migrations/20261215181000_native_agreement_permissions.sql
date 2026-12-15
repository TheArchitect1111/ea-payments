-- Apply only to the dedicated isolated legal acceptance database.
-- The dedicated runtime login must be provisioned separately.
do $$
begin
    if not exists (
        select 1 from pg_roles
        where rolname = 'ea_legal_runtime'
          and not rolsuper
          and not rolbypassrls
          and not rolcreaterole
          and not rolcreatedb
    ) then
        raise exception 'Dedicated legal runtime role required';
    end if;
end;
$$;

grant usage on schema ea_legal to ea_legal_runtime;

grant select, insert on ea_legal.agreements
to ea_legal_runtime;

grant select on ea_legal.signature_receipts
to ea_legal_runtime;

create policy legal_runtime_read_agreements
on ea_legal.agreements for select
to ea_legal_runtime using (
        organization_id = current_setting('ea_legal.organization_id', true)
        and client_id = current_setting('ea_legal.client_id', true)
        and signer_subject = current_setting('ea_legal.subject', true)
        and lower(signer_email) = lower(current_setting('ea_legal.email', true))
    );

create policy legal_runtime_issue_agreements
on ea_legal.agreements for insert
to ea_legal_runtime with check (
        organization_id = current_setting('ea_legal.organization_id', true)
        and client_id = current_setting('ea_legal.client_id', true)
        and signer_subject = current_setting('ea_legal.subject', true)
        and lower(signer_email) = lower(current_setting('ea_legal.email', true))
    );

create policy legal_runtime_read_receipts
on ea_legal.signature_receipts for select
to ea_legal_runtime using (
        exists (
            select 1 from ea_legal.agreements a
            where a.id = agreement_id
        )
    );

-- Receipt inserts occur exclusively through the validated function.
alter function ea_legal.execute_agreement(
    uuid,text,text,text,text,text,text,boolean
) security definer;

grant execute on function ea_legal.execute_agreement(
    uuid,text,text,text,text,text,text,boolean
) to ea_legal_runtime;

revoke all on function ea_legal.prevent_mutation()
from public, anon, authenticated;
