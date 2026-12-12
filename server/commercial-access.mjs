/** Contrato de leitura para uma política futura de acesso. Sem dependência de cobrança. */
export function resolveEntitlements({ owner, base, grants, at = new Date() }) {
  const features = new Set(base);
  for (const grant of grants) {
    if (grant.owner !== owner || grant.revoked || Date.parse(grant.starts) > +at || !Number.isFinite(Date.parse(grant.starts))) continue;
    const valid = grant.source === 'permanente' && grant.ends === null ||
      grant.source === 'periodico' && Date.parse(grant.ends) > +at;
    if (valid) for (const feature of grant.features) features.add(feature);
  }
  return [...features];
}
