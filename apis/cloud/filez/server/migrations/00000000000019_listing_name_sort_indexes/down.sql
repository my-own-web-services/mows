-- Revert PERF §4.5 name-sort indexes.
DROP INDEX IF EXISTS access_policies_name_id_idx;
DROP INDEX IF EXISTS file_groups_name_id_idx;
DROP INDEX IF EXISTS files_name_id_idx;
DROP INDEX IF EXISTS jobs_name_id_idx;
DROP INDEX IF EXISTS storage_locations_name_id_idx;
DROP INDEX IF EXISTS user_groups_name_id_idx;
DROP INDEX IF EXISTS users_display_name_id_idx;
