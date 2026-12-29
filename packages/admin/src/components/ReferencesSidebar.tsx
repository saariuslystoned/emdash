import { Button, Loader, Text } from "@cloudflare/kumo";
import { useLingui } from "@lingui/react/macro";
import { ArrowSquareOut } from "@phosphor-icons/react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import type { AdminManifest } from "../lib/api/client.js";
import { fetchReferenceParents, fetchRelations } from "../lib/api/relations.js";
import { RouterLinkButton } from "./RouterLinkButton.js";

interface ReferencesSidebarProps {
	collection: string;
	entryId: string;
	collections?: AdminManifest["collections"];
}

export function ReferencesSidebar({ collection, entryId, collections }: ReferencesSidebarProps) {
	const { t } = useLingui();
	const relations = useQuery({
		queryKey: ["relations", collection],
		queryFn: () => fetchRelations({ collection }),
		retry: false,
	});

	return (
		<div className="space-y-4 p-4">
			<Text as="h3" DANGEROUS_className="font-semibold">{t`Referenced by`}</Text>
			{relations.isPending ? (
				<Loader size="sm" />
			) : relations.isError ? (
				<p className="text-sm text-kumo-subtle">{t`References unavailable.`}</p>
			) : (
				<div className="space-y-4">
					{relations.data
						.filter((relation) => relation.childCollection === collection)
						.map((relation) => (
							<ReferenceParents
								key={relation.id}
								collection={collection}
								entryId={entryId}
								relationId={relation.id}
								label={collections?.[relation.parentCollection]?.label ?? relation.parentLabel}
							/>
						))}
					<p className="hidden text-sm text-kumo-subtle only:block">{t`No references yet.`}</p>
				</div>
			)}
		</div>
	);
}

function ReferenceParents({
	collection,
	entryId,
	relationId,
	label,
}: {
	collection: string;
	entryId: string;
	relationId: string;
	label: string;
}) {
	const { t } = useLingui();
	const parents = useInfiniteQuery({
		queryKey: ["reference-parents", collection, entryId, relationId],
		queryFn: ({ pageParam }) =>
			fetchReferenceParents(collection, entryId, relationId, { cursor: pageParam, limit: 50 }),
		initialPageParam: undefined as string | undefined,
		getNextPageParam: (page) => page.nextCursor,
		retry: false,
	});
	if (parents.isPending) return <Loader size="sm" />;
	const entries = new Map(
		parents.data?.pages.flatMap((page) =>
			page.parents.map((parent) => [parent.id, parent] as const),
		),
	);
	if (!entries.size && !parents.hasNextPage && !parents.isError) return null;

	return (
		<div className="space-y-2">
			<h4 className="text-sm font-medium text-kumo-subtle">{label}</h4>
			<ul className="space-y-2">
				{Array.from(entries.values(), (parent) => {
					const title = parent.title || parent.slug || parent.id;
					const params = { collection: parent.collection, id: parent.id };
					const search = { locale: parent.locale ?? undefined };
					return (
						<li
							key={parent.id}
							className="flex items-center gap-2 rounded-md border bg-kumo-base px-3 py-2"
						>
							<Link
								to="/content/$collection/$id"
								params={params}
								search={search}
								className="group min-w-0 flex-1"
							>
								<div className="truncate text-sm font-medium group-hover:underline">{title}</div>
								{parent.slug && (
									<div className="truncate text-xs text-kumo-subtle">{parent.slug}</div>
								)}
							</Link>
							<RouterLinkButton
								to="/content/$collection/$id"
								params={params}
								search={search}
								target="_blank"
								variant="ghost"
								shape="square"
								size="sm"
								icon={<ArrowSquareOut className="size-4" />}
								aria-label={t`Open ${title} in a new tab`}
							/>
						</li>
					);
				})}
			</ul>
			{parents.isError && <p className="text-sm text-kumo-subtle">{t`References unavailable.`}</p>}
			{parents.hasNextPage && (
				<Button
					variant="outline"
					size="sm"
					onClick={() => void parents.fetchNextPage()}
					disabled={parents.isFetching}
				>
					{parents.isFetchingNextPage ? t`Loading...` : t`Load more`}
				</Button>
			)}
		</div>
	);
}
