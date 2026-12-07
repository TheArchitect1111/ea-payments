export function buildContentReport(tenant, source, items) {
  return {
    source,
    tenant,
    sourceCount: items.length,
    sourceKeys: items.map(({ key }) => key).sort(),
  };
}
