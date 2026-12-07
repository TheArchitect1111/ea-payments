'use client';

import type { CSSProperties } from 'react';
import principalStyles from '@/app/factory-preview/principal-assembly/principal.module.css';
import { Render } from '@measured/puck';
import { puckConfig } from '@/lib/experience-builder/puck-config';
import type { Data } from '@measured/puck';
import '@/lib/experience-builder/experience-builder.css';
import '@/app/components/experience/themes/amanda-editorial/amanda-editorial.css';
import '@/app/components/experience/themes/ea-immersive/ea-immersive.css';

function rootBrand(data: Data): { primary?: string; accent?: string; themeId?: string } {
  const props = (data.root as { props?: Record<string, unknown> } | undefined)?.props;
  const primary = typeof props?.primaryColor === 'string' ? props.primaryColor : undefined;
  const accent = typeof props?.accentColor === 'string' ? props.accentColor : undefined;
  const themeId = typeof props?.themeId === 'string' ? props.themeId : undefined;
  return { primary, accent, themeId };
}

function themeClassName(themeId?: string): string | undefined {
  if (themeId === 'amanda-editorial') return 'amanda-editorial-theme';
  if (themeId === 'premium-care-editorial') return 'premium-care-editorial-theme';
  if (themeId === 'ea-immersive') return 'ea-immersive-theme';
  return undefined;
}

export default function ExperiencePreview({
  title,
  data,
  footerLabel = 'Preview',
}: {
  title: string;
  data: Data;
  footerLabel?: string;
}) {
  const brand = rootBrand(data);
  const style: CSSProperties = {
    ...(brand.primary ? { ['--ea-navy' as string]: brand.primary } : {}),
    ...(brand.accent ? { ['--ea-gold' as string]: brand.accent } : {}),
  };

  const recipe=(data.root as {props?:Record<string,unknown>})?.props?.principalPresentation as {layout?:string;tone?:string;density?:string}|undefined;
  const surface=(
    <main style={style} className={themeClassName(brand.themeId)} id="top">
      <Render config={puckConfig} data={data} />
      <footer style={{ padding: '1rem', textAlign: 'center', fontSize: '0.8rem', color: '#667085' }}>
        {footerLabel} · {title}
      </footer>
    </main>
  );
  return recipe&&['split','centered','immersive'].includes(recipe.layout||'')&&['light','dark'].includes(recipe.tone||'')&&['compact','comfortable','spacious'].includes(recipe.density||'')?<div style={{containerType:'inline-size'}}><div className={principalStyles.websiteFrame} data-layout={recipe.layout} data-tone={recipe.tone} data-density={recipe.density}>{surface}</div></div>:surface;
}
