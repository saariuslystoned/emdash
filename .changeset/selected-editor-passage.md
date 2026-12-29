---
"emdash": minor
"@emdash-cms/admin": minor
"@emdash-cms/blocks": minor
"@emdash-cms/plugin-types": minor
---

Adds `selection` to Block Kit editor actions. An editor can select text in one saved Portable Text block, review the passage and destination plugin, then choose **Send**. The action receives `input.selection` with the field, block key, start and end offsets, and quote instead of a draft snapshot. The editor displays the plugin's toast without applying changes.

Declare `admin.editor-draft:read`, set `collections` on the action, and use `selection: { fields: ["body"] }` for a field named `body`. Selection actions use the editor's confirmation and cannot declare `draft` or `confirm`. Existing actions are unchanged.
