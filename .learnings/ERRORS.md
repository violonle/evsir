# Local tooling errors

## [ERR-20261002-001] schema_migrations_column_name

**Logged**: 2026-10-02T15:50:55+08:00
**Priority**: low
**Status**: resolved
**Area**: backend

### Summary
Read-only database inspection queried a non-existent `schema_migrations.version` column.

### Error
```text
PostgresError: column "version" does not exist
```

### Context
- Queried the local development database migration table while preparing the homepage-headline migration.
- The project records applied files in `schema_migrations.name`, not `version`.

### Suggested Fix
Inspect `scripts/migrate.ts` or the actual table schema before querying migration status.

### Metadata
- Reproducible: no
- Related Files: scripts/migrate.ts
- See Also: none

---

## [ERR-20261002-002] backend_read_probe_missing_env_file

**Logged**: 2026-10-02T15:57:33+08:00
**Priority**: low
**Status**: resolved
**Area**: backend

### Summary
A direct Node import of a backend query helper used the fallback database URL instead of the local project database.

### Error
```text
PostgresError: database "evsir2" does not exist
```

### Context
- Ran a read-only candidate/headline probe through `node --input-type=module` without loading `.env`.
- Project scripts load environment with `--env-file-if-exists=.env`; a migration verification had already confirmed the intended database is `evsir2_local_20260929`.

### Suggested Fix
Use `node --env-file-if-exists=.env --input-type=module` for direct Node probes that import backend DB modules.

### Metadata
- Reproducible: yes
- Related Files: packages/backend/src/config.ts, scripts/migrate.ts
- See Also: none

---

## [ERR-20261003-001] production-deploy-shell-and-dump-validation

**Logged**: 2026-10-03T13:19:26+08:00
**Priority**: low
**Status**: resolved
**Area**: deployment

### Summary
Two read-only deployment checks used zsh's special `path`/`status` variables, and the custom-format backup validator passed `-` to `pg_restore`, which treats it as a filename rather than stdin.

### Error
```text
zsh: read-only variable: path
zsh: read-only variable: status
pg_restore: error: could not open input file "-": No such file or directory
```

### Context
- HTTP status probes now use `http_code` and `route` instead of zsh special variables.
- The database dump was already written; its permissions were set to 600 and it was validated by copying it to a temporary file inside the Postgres container, running `pg_restore --list` on that file, then removing the temporary file.
- No production data was changed by the failed checks; the deployment backup, migration, and release completed afterward.

### Suggested Fix
Avoid zsh special variable names in shell scripts. For a remote custom-format PostgreSQL dump, validate through a real file path inside the database container rather than passing `-` to `pg_restore`.

### Metadata
- Reproducible: yes
- Related Files: `scripts/migrate.ts`, production deploy workflow
- See Also: none

---

## [ERR-20261003-002] ssh-stdin-credential-session

**Logged**: 2026-10-03T16:37:00+08:00
**Priority**: low
**Status**: resolved
**Area**: deployment

### Summary
Starting a non-PTY SSH process that immediately read stdin caused it to receive EOF before a later write, so the guarded `.env` updater rejected an empty input.

### Context
- The updater validates the input and asserts non-empty before writing a temporary file; therefore the first attempt made no production configuration change.
- Retried with a PTY and local echo disabled; the value was read from stdin, written atomically to the approved production `.env`, and never printed.

### Suggested Fix
For one-shot sensitive input over SSH, keep stdin open with an interactive PTY (disable echo), validate before atomic replacement, and print only a redacted success signal.

### Metadata
- Reproducible: yes
- Related Files: production `/opt/evsir2/.env`
- See Also: none

---

## [ERR-20261003-003] production-rollback-files-in-build-context

**Logged**: 2026-10-03T16:37:00+08:00
**Priority**: high
**Status**: resolved
**Area**: deployment/security

### Summary
The first production build used `/opt/evsir2` as its Docker context while rollback archives were stored under `/opt/evsir2/rollback`; the previous `.dockerignore` did not exclude that directory, so those files entered the app image.

### Context
- Detected by inspecting the running container's `/app/rollback` directory. The directory was not a public static route, but its files were readable inside the app container.
- Added `/rollback/`, `/*.dump`, and `/*.sql.gz` to `.dockerignore`, rebuilt and replaced API/Worker/Web, removed the first-release image references and the specific cache records containing the backup layer, and verified `/app/rollback` and `/app/.env` are absent in all app containers.
- Database/source rollback archives remain on the host under `/opt/evsir2/rollback`, mode 600; database, data volumes and Deepulse containers were not touched.

### Suggested Fix
Keep rollback archives outside Docker build contexts where possible, and always exclude deployment backup directories and database archive suffixes in `.dockerignore`.

### Metadata
- Reproducible: yes
- Related Files: `.dockerignore`, `Dockerfile`, `/opt/evsir2/rollback`
- See Also: none

---
