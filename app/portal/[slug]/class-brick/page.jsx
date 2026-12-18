import { notFound } from 'next/navigation';
import { academyEnabled } from '@/lib/class-brick/preview-runtime';
import ClassWorkspace from './workspace';
export const dynamic='force-dynamic';
export default async function AcademyClassPage({params}){
 if(!academyEnabled())notFound();
 const {slug}=await params;
 return <ClassWorkspace slug={slug}/>;
}
