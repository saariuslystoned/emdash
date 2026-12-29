import type { Editor } from "@tiptap/react";

import { createTextAnchor } from "../../editorial-anchors.js";
import { anchorForRange } from "./EditorialCommentsExtension.js";
import { PORTABLE_TEXT_KEY_ATTR } from "./portableTextIdentity.js";

export function readEditorSelection(
	editors: ReadonlyMap<string, Editor>,
	allowed: string[],
	saved: Record<string, unknown>,
) {
	// A blurred editor can retain its selection while the user operates the toolbar.
	const selected = [...editors].filter(
		([, editor]) => !editor.isDestroyed && !editor.state.selection.empty,
	);
	const [candidate] = selected;
	if (!candidate || selected.length !== 1) return null;
	const [field, editor] = candidate;
	if (!editor.isEditable || !allowed.includes(field)) return null;
	const { doc, selection } = editor.state;
	const { from, to } = selection;
	const anchor = anchorForRange(doc, field, from, to);
	if (!anchor || !anchor.quote.trim()) return null;
	const { blockKey, start, end, quote } = anchor;
	let matches = 0;
	doc.descendants((node) => {
		if (node.attrs[PORTABLE_TEXT_KEY_ATTR] === blockKey) matches++;
	});
	if (matches !== 1 || createTextAnchor(saved[field], field, blockKey, start, end)?.quote !== quote)
		return null;
	return {
		excerpt: { field, blockKey, start, end, quote },
		isCurrent: () =>
			!editor.isDestroyed &&
			editor.isEditable &&
			editor.state.doc === doc &&
			editor.state.selection.eq(selection),
	};
}
