---
"emdash": patch
"@emdash-cms/admin": minor
---

Restores reference fields created by early versions of the entry picker that identified relations by translation group. Run the database migrations to reconnect those fields to their existing links and retain their single or multiple selection limits. Content API clients must send `references` keyed by field slug, not by translation group.

Adds **Referenced by** to the editor sidebar for editors and administrators. Open a saved entry to see which entries link to it, even when its collection has no inverse picker.
