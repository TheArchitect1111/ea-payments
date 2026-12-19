create unique index native_agreement_issuance_identity
on ea_legal.agreements (
    organization_id,
    client_id,
    project_id,
    signer_subject,
    document_type,
    document_version,
    document_hash
);
