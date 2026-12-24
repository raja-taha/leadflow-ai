import { LeadList } from "@/components/leads/lead-list";
import { getLeadOverview } from "@/services/lead.service";
import { parseLeadListQuery } from "@/services/lead.validation";

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseLeadListQuery(await searchParams);
  const overview = await getLeadOverview(query);

  return <LeadList overview={overview} query={query} />;
}
