import { FollowupList } from "@/components/follow-ups/followup-list";
import { getFollowupOverview } from "@/services/followup.service";
import { parseFollowupListQuery } from "@/services/followup.validation";

export default async function FollowupsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseFollowupListQuery(await searchParams);
  const overview = await getFollowupOverview(query);
  return <FollowupList overview={overview} />;
}
