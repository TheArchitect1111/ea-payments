import test from 'node:test';
import assert from 'node:assert/strict';
import {readPrincipalPresentation,buildPrincipalWebsiteDraft,principalPortalOrder,principalNativeReview} from '../lib/factory-principal-presentation.mjs';
const recipe={layout:'split',tone:'light',density:'comfortable',ctaLabel:'Get started',sections:[{kind:'services',title:'Coaching',body:'Plan your next step.'},{kind:'pricing',title:'Pricing',body:'$99 per month'},{kind:'proof',title:'Results',body:'A testimonial'}]};
test('reference recipe preserves ordered supported sections and strips external or executable metadata',()=>{
 const p=readPrincipalPresentation({...recipe,html:'<script>',url:'https://example.invalid'},'website');
 assert.deepEqual(p,recipe);assert.equal(readPrincipalPresentation(null,'website'),null);
 for(const bad of [{...recipe,layout:'unknown'},{...recipe,sections:[{kind:'services',title:'<script>',body:'x'}]},{...recipe,sections:[...recipe.sections,recipe.sections[0]]}])assert.throws(()=>readPrincipalPresentation(bad,'website'));
});
test('existing Puck components and bounded internal anchors render without fabricated proof, price or release',()=>{
 const base={root:{props:{}},content:[],zones:{}};
 const out=buildPrincipalWebsiteDraft(base,'Fictional Studio',{headline:'Build better',description:'Fictional reference',primaryColor:'#123456',accentColor:'#abcdef',presentation:readPrincipalPresentation(recipe,'website')});
 assert.deepEqual(out.content.map(b=>b.type),['EASiteNav','EAHero','EATextSection','EATextSection','EATextSection','EATextSection','EASiteFooter']);
 assert.ok(!JSON.stringify(out).includes('$99'));assert.ok(!JSON.stringify(out).includes('A testimonial'));
 assert.equal(out.content[1].props.ctaHref,'#principal-contact');
 assert.ok(out.content.some(b=>b.props.anchorId==='principal-contact'));
 assert.equal(buildPrincipalWebsiteDraft(base,'Legacy',{}),base);
});
test('portal navigation follows the reference only for admitted modules and keeps dashboard first',()=>{
 const bricks=['dashboard','amplifi','update-hub','simplifi'].map(id=>({id}));
 const p=readPrincipalPresentation({layout:'sidebar',tone:'light',density:'compact',navigation:['simplifi','billing','amplifi','simplifi']},'portal');
 assert.deepEqual(principalPortalOrder(bricks,p).map(b=>b.id),['dashboard','simplifi','amplifi','update-hub']);
 assert.throws(()=>readPrincipalPresentation({...p,navigation:['/admin']},'portal'));
});
test('native review projects only matching tenant evidence and denies unverified or stale data',()=>{
 const project={organizationId:'org_preview_a',portalSlug:'alpha',state:{principalAssembly:{requestDigest:'a'},principalNativeBricks:{version:2,scope:'sandbox-native-engine',assemblyDigest:'a',releaseAuthorized:false,checks:{valid:true},dashboard:{draftCount:1,updateCount:0,captureCount:0,routedCount:0},records:{one:{organizationId:'org_preview_a',portalSlug:'alpha',kind:'amplifi',title:'Draft',state:'ready',body:'Internal sample',privateField:'not shown'}}}}};
 const review=principalNativeReview(project);assert.equal(review.dashboard.draftCount,1);assert.deepEqual(review.records,[{module:'amplifi',title:'Draft',state:'ready',body:'Internal sample'}]);
 project.state.principalNativeBricks.records.one.organizationId='org_preview_b';assert.equal(principalNativeReview(project),null);
});
