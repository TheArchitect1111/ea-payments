-- Execute as postgres on AYF Sandbox after installing the Preview migrations.
-- The job invokes the synthetic store directly without a hosted HTTP secret.
begin;
create extension if not exists pg_cron;

do $$
begin
  if to_regprocedure('ea_factory_preview.maintain_delivery(text,text)') is null
      or to_regprocedure('ea_factory_preview.drain_delivery_maintenance()') is null then
    raise exception 'Install the Preview delivery and maintenance queue migrations before scheduling maintenance.';
  end if;
end;
$$;

select cron.schedule(
  'ea-factory-preview-delivery-maintenance',
  '* * * * *',
  'call ea_factory_preview.drain_delivery_maintenance()'
);
commit;
