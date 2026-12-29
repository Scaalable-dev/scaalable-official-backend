# Career Management System — Database Design

- **Primary Database:** `career_management`
- **Isolated Test Database:** `career_management_test`
- **Engine & Charset:** MySQL 8.0+, `InnoDB`, `utf8mb4` / `utf8mb4_unicode_ci`
- **Schema Script:** `server/database/schema.sql` (non-destructive, idempotent `CREATE TABLE IF NOT EXISTS`)

---

## Entity Relationship Diagram

```mermaid
erDiagram
    admins ||--o{ jobs : "manages (ON DELETE RESTRICT)"
    jobs |o--o{ applications : "receives (ON DELETE SET NULL)"
    applications ||--o{ application_notes : "has notes (ON DELETE CASCADE)"
    admins ||--o{ application_notes : "authors (ON DELETE RESTRICT)"

    admins {
        BIGINT_UNSIGNED id PK
        VARCHAR_120 name
        VARCHAR_255 email UK
        VARCHAR_255 password_hash
        VARCHAR_50 role
        TINYINT_1 is_active
        TIMESTAMP created_at
        TIMESTAMP updated_at
    }

    jobs {
        BIGINT_UNSIGNED id PK
        BIGINT_UNSIGNED admin_id FK
        VARCHAR_200 title
        VARCHAR_120 department
        TEXT description
        TEXT requirements
        TEXT responsibilities
        VARCHAR_150 location
        ENUM employment_type
        VARCHAR_100 experience
        DECIMAL_12_2 salary_min
        DECIMAL_12_2 salary_max
        DATE deadline
        ENUM status
        TIMESTAMP created_at
        TIMESTAMP updated_at
    }

    applications {
        BIGINT_UNSIGNED id PK
        BIGINT_UNSIGNED job_id FK "NULLABLE"
        VARCHAR_120 name "candidate full_name"
        VARCHAR_255 email
        VARCHAR_30 phone
        VARCHAR_150 current_location
        DECIMAL_4_1 total_experience
        DECIMAL_4_1 relevant_experience
        ENUM current_employment_status
        VARCHAR_150 current_company
        VARCHAR_150 current_designation
        DECIMAL_12_2 current_ctc
        DECIMAL_12_2 expected_ctc
        ENUM notice_period
        VARCHAR_150 highest_qualification
        VARCHAR_150 specialization
        VARCHAR_200 college_name
        SMALLINT_UNSIGNED graduation_year
        VARCHAR_30 cgpa_or_percentage
        JSON skills
        VARCHAR_500 linkedin_url
        VARCHAR_500 github_url
        VARCHAR_500 portfolio_url
        VARCHAR_500 resume_url
        VARCHAR_500 additional_document_url
        TEXT cover_letter
        TINYINT_1 privacy_consent
        ENUM status
        TIMESTAMP created_at
        TIMESTAMP updated_at
    }

    queries {
        BIGINT_UNSIGNED id PK
        VARCHAR_120 name
        VARCHAR_255 email
        VARCHAR_200 subject
        TEXT message
        ENUM status
        TIMESTAMP created_at
        TIMESTAMP updated_at
    }

    application_notes {
        BIGINT_UNSIGNED id PK
        BIGINT_UNSIGNED application_id FK
        BIGINT_UNSIGNED admin_id FK
        TEXT note
        TIMESTAMP created_at
    }
```

---

## Table Summary & Referential Integrity

| Table | Primary Key | Foreign Keys | Delete Behavior | Key Indexes & Constraints |
| :--- | :--- | :--- | :--- | :--- |
| **`admins`** | `id` | — | Deactivate via `is_active = 0` | `UNIQUE (email)`, `idx_admins_role`, `idx_admins_is_active` |
| **`jobs`** | `id` | `admin_id -> admins.id` | `ON DELETE RESTRICT` | `ENUM` `employment_type` & `status`, `CHECK` salary non-negative & `salary_max >= salary_min`, indexes on `admin_id`, `status`, `department`, `location`, `employment_type`, `deadline`, `title`, `(status, created_at)` |
| **`applications`** | `id` | `job_id (NULL) -> jobs.id` | `ON DELETE SET NULL` (preserves applications) | Reuses `name` for `full_name`; adds personal, professional, education, `skills` (`JSON`), social URLs, `additional_document_url`, `privacy_consent`; `UNIQUE (job_id, email)`; `CHECK` non-negative experience/CTC & valid graduation year; indexes on `job_id`, `email`, `status`, `created_at`, `(job_id, status)`, `current_location`, `current_employment_status`, `notice_period`, `graduation_year` |
| **`queries`** | `id` | — | Hard-deletable by admin | `ENUM` `status` (`NEW`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`), indexes on `email`, `status`, `created_at`, `(status, created_at)` |
| **`application_notes`** | `id` | `application_id -> applications.id`; `admin_id -> admins.id` | `CASCADE` on application delete; `RESTRICT` on admin delete | Indexes on `application_id`, `admin_id`, `(application_id, created_at)` |

---

## Database Setup & Test Isolation

### Production / Local Development Database
```bash
cd server
npm run db:setup    # Creates career_management (if missing) and applies database/schema.sql (v1.1.0)
npm run db:migrate  # Safely upgrades an existing applications table (Migration 002, idempotent & non-destructive)
npm run db:verify   # Inspects information_schema to confirm tables, FKs, and indexes
npm run db:check    # Verifies connection pool health
```

### Isolated Test Database (`career_management_test`)
- Automated Jest tests load `server/.env.test` (`NODE_ENV=test`) and target `TEST_DB_NAME=career_management_test`.
- `tests/setup/testDb.js` enforces two hard guards before any table cleanup: `NODE_ENV === 'test'` **and** `env.db.name.endsWith('_test')`. It refuses to touch `career_management` or any production database.
- When MySQL is running locally, `npm test` (and strict `npm run test:db`) creates `career_management_test`, applies `schema.sql`, and resets tables + uploaded test resumes cleanly between tests.

*(See `docs/database.md` for full column-by-column tables.)*
