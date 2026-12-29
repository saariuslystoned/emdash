import { sql, type Kysely } from "kysely";

const GROUP_ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/**
 * Early storage-less pickers bound the parent field to a translation group.
 * Migration 086 preserved that group as the relation id, but field lookups now
 * use the slug. Migration 087 only backfills fields with no binding at all.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
	const fields = await sql<{ id: string; collection: string; validation: string }>`
		SELECT f.id, c.slug AS collection, f.validation
		FROM _emdash_fields AS f
		JOIN _emdash_collections AS c ON c.id = f.collection_id
		WHERE f.type = 'reference' AND f.validation IS NOT NULL
	`.execute(db);
	if (!fields.rows.length) return;

	const relations = await sql<{
		id: string;
		slug: string;
		parent_collection: string;
		child_collection: string;
	}>`SELECT id, slug, parent_collection, child_collection FROM _emdash_relations`.execute(db);
	const byId = new Map(relations.rows.map((relation) => [relation.id, relation]));
	for (const field of fields.rows) {
		let validation: unknown;
		try {
			validation = JSON.parse(field.validation);
		} catch {
			continue;
		}
		if (
			!validation ||
			typeof validation !== "object" ||
			"relationSide" in validation ||
			!("relation" in validation) ||
			typeof validation.relation !== "string" ||
			!GROUP_ID.test(validation.relation) ||
			!("targetCollection" in validation)
		) {
			continue;
		}
		const relation = byId.get(validation.relation);
		if (
			!relation ||
			relation.parent_collection !== field.collection ||
			relation.child_collection !== validation.targetCollection
		) {
			continue;
		}

		// The field rewrite is the completion marker. A retry after only the
		// limit write must still finish the binding without changing any edges.
		if (!("multiple" in validation) || validation.multiple !== true) {
			// oxlint-disable-next-line no-await-in-loop -- restore each limit before exposing the binding
			await sql`
				UPDATE _emdash_relations SET max_children_per_parent = 1
				WHERE id = ${relation.id} AND max_children_per_parent IS NULL
			`.execute(db);
		}
		const updated = { ...validation, relation: relation.slug, relationSide: "parent" };
		// oxlint-disable-next-line no-await-in-loop -- finish one field at a time on D1
		await sql`
			UPDATE _emdash_fields SET validation = ${JSON.stringify(updated)}
			WHERE id = ${field.id} AND validation = ${field.validation}
		`.execute(db);
	}
}

export async function down(_db: Kysely<unknown>): Promise<void> {
	// Converted bindings are indistinguishable from newly created pickers.
}
