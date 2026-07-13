-- SEC/PERF §4.5: name-sorted listings on the live-join / Phase-1 fold paths
-- had no supporting index. The cover tables carry `_by_name` indexes
-- (migration 00000000000007), but the base resource tables did not, so a
-- name-sorted page over a large candidate set fell back to a full heap sort
-- (and, for the fold, a sort over the entire accessible set before OFFSET).
--
-- These indexes back the `ORDER BY <name> {ASC|DESC}` arms in every
-- `list_with_user_access` that offers a Name sort. All read-only, no
-- behaviour change. The trailing `id` gives keyset pagination a stable
-- tiebreak (LISTING.md §11) and lets the same index serve the Phase-3 swap.

CREATE INDEX IF NOT EXISTS access_policies_name_id_idx
    ON access_policies (name, id);
CREATE INDEX IF NOT EXISTS file_groups_name_id_idx
    ON file_groups (name, id);
CREATE INDEX IF NOT EXISTS files_name_id_idx
    ON files (name, id);
CREATE INDEX IF NOT EXISTS jobs_name_id_idx
    ON jobs (name, id);
CREATE INDEX IF NOT EXISTS storage_locations_name_id_idx
    ON storage_locations (name, id);
CREATE INDEX IF NOT EXISTS user_groups_name_id_idx
    ON user_groups (name, id);
CREATE INDEX IF NOT EXISTS users_display_name_id_idx
    ON users (display_name, id);
