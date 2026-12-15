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
