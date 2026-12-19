create schema if not exists ea_legal;

create table if not exists ea_legal.agreements (
    id uuid primary key default gen_random_uuid(),
    organization_id text not null,
    client_id text not null,
    project_id text not null,
    signer_subject text not null,
    signer_email text not null,
    document_type text not null check (document_type in ('msa','sow')),
    document_version text not null,
    document_text text not null check (length(document_text) > 0),
    document_hash text not null check (document_hash ~ '^[a-f0-9]{64}$'),
    issued_by text not null,
    issued_at timestamptz not null default now()
);

create table if not exists ea_legal.signature_receipts (
    agreement_id uuid primary key references ea_legal.agreements(id),
    signer_subject text not null,
    signer_email text not null,
    signer_name text not null,
    document_hash text not null,
    consent_text text not null,
    signed_at timestamptz not null default now()
);

alter table ea_legal.agreements enable row level security;
alter table ea_legal.signature_receipts enable row level security;

revoke all on schema ea_legal from public, anon, authenticated;
revoke all on all tables in schema ea_legal from public, anon, authenticated;


create or replace function ea_legal.execute_agreement(
    p_agreement_id uuid,
    p_organization_id text,
    p_client_id text,
    p_signer_subject text,
    p_signer_email text,
    p_signer_name text,
    p_document_hash text,
    p_consent boolean
)
returns ea_legal.signature_receipts
language plpgsql
security invoker
set search_path = pg_catalog, ea_legal
as $$
declare
    a ea_legal.agreements%rowtype;
    r ea_legal.signature_receipts%rowtype;
begin

    if p_organization_id is distinct from current_setting('ea_legal.organization_id', true)
       or p_client_id is distinct from current_setting('ea_legal.client_id', true)
       or p_signer_subject is distinct from current_setting('ea_legal.subject', true)
       or lower(p_signer_email) is distinct from lower(current_setting('ea_legal.email', true)) then
        raise exception 'Agreement execution rejected';
    end if;

    select * into a
    from ea_legal.agreements
    where id = p_agreement_id
    for update;

    if not found then
        raise exception 'Agreement unavailable';
    end if;

    if a.organization_id is distinct from p_organization_id
       or a.client_id is distinct from p_client_id
       or a.signer_subject is distinct from p_signer_subject
       or lower(trim(a.signer_email)) is distinct from lower(trim(p_signer_email))
       or a.document_hash is distinct from p_document_hash
       or encode(sha256(convert_to(a.document_text, 'UTF8')), 'hex')
          is distinct from a.document_hash
       or p_consent is distinct from true
       or coalesce(length(trim(p_signer_name)), 0) < 2
       or length(p_signer_name) > 200 then
        raise exception 'Agreement execution rejected';
    end if;

    select * into r
    from ea_legal.signature_receipts
    where agreement_id = p_agreement_id;

    if found then
        return r;
    end if;

    insert into ea_legal.signature_receipts (
        agreement_id,
        signer_subject,
        signer_email,
        signer_name,
        document_hash,
        consent_text
    )
    values (
        a.id,
        a.signer_subject,
        a.signer_email,
        trim(p_signer_name),
        a.document_hash,
        'I have reviewed this agreement, consent to electronic signing, and confirm that I am authorized to execute it.'
    )
    returning * into r;

    return r;
end;
$$;

revoke all on function ea_legal.execute_agreement(
    uuid,text,text,text,text,text,text,boolean
) from public, anon, authenticated;

create or replace function ea_legal.prevent_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
    raise exception 'Agreement evidence is immutable';
end;
$$;

drop trigger if exists immutable_agreements
on ea_legal.agreements;

create trigger immutable_agreements
before update or delete on ea_legal.agreements
for each row execute function ea_legal.prevent_mutation();

drop trigger if exists immutable_signature_receipts
on ea_legal.signature_receipts;

create trigger immutable_signature_receipts
before update or delete on ea_legal.signature_receipts
for each row execute function ea_legal.prevent_mutation();
