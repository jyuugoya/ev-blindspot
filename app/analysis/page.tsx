import AnalysisClient from '@/components/AnalysisClient';
import { analysis, meta } from '@/lib/data';
export const dynamic = 'force-dynamic';
export default function Page() { return <AnalysisClient data={{ ...analysis(), meta: meta() }} />; }
