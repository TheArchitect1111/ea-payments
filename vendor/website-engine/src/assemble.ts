import type { WebsiteAssembly, WebsitePageManifest } from './types';
import { getDefaultWebsiteRegistry, type WebsiteSectionRegistry } from './registry';

export function assembleWebsitePage(
  page: WebsitePageManifest,
  registry: WebsiteSectionRegistry = getDefaultWebsiteRegistry(),
): WebsiteAssembly {
  const missingSectionIds: string[] = [];
  const resolved = [...page.sections]
    .sort((a, b) => a.order - b.order)
    .filter((s) => s.enabled)
    .map((instance) => {
      const definition = registry.get(instance.sectionId);
      if (!definition) missingSectionIds.push(instance.sectionId);
      return { instance, definition };
    });

  const editPolicy: WebsiteAssembly['editPolicy'] = page.editPolicy ?? {
    mode: 'full-page', editableSectionIds: 'all',
    allowSectionCreate: true, allowSectionDelete: true, allowSectionReorder: true,
    allowSectionToggle: true, allowPageSettings: true, allowNavigation: true,
    allowBrand: true, allowSeo: true,
    allowedRoles: ['client-owner', 'client-admin', 'ea-admin'],
  };
  return { page, resolved, missingSectionIds, editPolicy,
    editableSectionIds: [...new Set(page.sections.map(section => section.sectionId))] };
}

/** Suggest a classic landing-chassis page order as a WebsitePageManifest. */
export function landingChassisPageTemplate(input: {
  id: string;
  name: string;
  organizationId?: string;
  themeId?: string;
}): WebsitePageManifest {
  const keys = [
    'landing.possibility',
    'landing.socialProof',
    'landing.challenge',
    'landing.difference',
    'landing.process',
    'landing.portal',
    'landing.results',
    'landing.founder',
    'landing.finalCta',
    'landing.footer',
  ];
  return {
    id: input.id,
    name: input.name,
    organizationId: input.organizationId,
    themeId: input.themeId,
    sections: keys.map((sectionId, order) => ({
      sectionId,
      kind:
        sectionId.includes('possibility')
          ? 'hero'
          : sectionId.includes('socialProof')
            ? 'testimonials'
            : sectionId.includes('finalCta')
              ? 'cta'
              : sectionId.includes('footer')
                ? 'footer'
                : sectionId.includes('results')
                  ? 'stats'
                  : sectionId.includes('process')
                    ? 'process'
                    : sectionId.includes('founder')
                      ? 'team'
                      : sectionId.includes('difference') || sectionId.includes('portal')
                        ? 'features'
                        : 'content',
      order,
      enabled: true,
    })),
  };
}
