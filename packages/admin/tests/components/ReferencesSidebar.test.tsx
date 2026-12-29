import { setupI18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import {
	RouterProvider,
	createMemoryHistory,
	createRootRoute,
	createRouter,
} from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";

import { ReferencesSidebar } from "../../src/components/ReferencesSidebar";
import {
	fetchReferenceParents,
	fetchRelations,
	type RelationWithUsage,
} from "../../src/lib/api/relations.js";
import { messages } from "../../src/locales/ar/messages.mjs";
import { render } from "../utils/render.tsx";

vi.mock("../../src/lib/api/relations.js", () => ({
	fetchRelations: vi.fn(async () => []),
	fetchReferenceParents: vi.fn(async () => ({ parents: [] })),
}));

const relation: RelationWithUsage = {
	id: "rel-1",
	slug: "posts_pages",
	childCollection: "pages",
	parentCollection: "posts",
	parentLabel: "Posts",
	childLabel: "Pages",
	parentLabelSingular: null,
	childLabelSingular: null,
	maxChildrenPerParent: null,
	maxParentsPerChild: null,
	boundFields: [],
	linkCount: 2,
};

describe("ReferencesSidebar", () => {
	it("shows an empty state when the entry has no backlinks", async () => {
		const screen = await render(<ReferencesSidebar collection="posts" entryId="post-1" />);
		await expect
			.element(screen.getByRole("heading", { name: "Referenced by" }))
			.toBeInTheDocument();
		await expect.element(screen.getByText("No references yet.")).toBeVisible();
	});

	it("pages one-sided backlinks by relation id and links to each entry's locale in Arabic", async () => {
		vi.mocked(fetchRelations).mockResolvedValueOnce([
			relation,
			{ ...relation, id: "other", childCollection: "articles" },
		]);
		const parent = {
			collection: "posts",
			id: "post-1",
			slug: null,
			title: "الأول",
			locale: "ar",
			translationGroup: "group-1",
		};
		vi.mocked(fetchReferenceParents).mockImplementation(
			async (_collection, _id, relationId, opts) => {
				if (relationId !== relation.id) throw new Error("Wrong relation");
				return opts?.cursor === "next"
					? { parents: [parent, { ...parent, id: "post-2", title: "الثاني" }] }
					: { parents: [parent], nextCursor: "next" };
			},
		);
		const i18n = setupI18n({ locale: "ar", messages: { ar: messages } });
		const router = createRouter({
			routeTree: createRootRoute({
				component: () => (
					<I18nProvider i18n={i18n}>
						<div dir="rtl">
							<ReferencesSidebar collection="pages" entryId="page-1" />
						</div>
					</I18nProvider>
				),
			}),
			history: createMemoryHistory(),
		});
		const screen = await render(<RouterProvider router={router} />);
		await expect.element(screen.getByText("الأول")).toBeVisible();
		const link = screen.getByText("الأول").element().closest("a");
		expect(link?.getAttribute("href")).toBe("/content/posts/post-1?locale=ar");
		expect(getComputedStyle(link!).direction).toBe("rtl");
		await screen.getByRole("button").click();
		await expect.element(screen.getByText("الثاني")).toBeVisible();
		expect(screen.container.querySelectorAll("li")).toHaveLength(2);
		expect(screen.container.querySelectorAll('a[target="_blank"]')).toHaveLength(2);
		expect(vi.mocked(fetchReferenceParents).mock.calls).toHaveLength(2);
	});
});
