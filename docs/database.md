# Database Architecture — Career Management System

- **Database Name:** `career_management`
- **DBMS:** MySQL 8.0+
- **Storage Engine:** `InnoDB`
- **Character Set / Collation:** `utf8mb4` / `utf8mb4_unicode_ci`
- **Schema File:** `server/database/schema.sql` (idempotent `CREATE TABLE IF NOT EXISTS`, non-destructive)

---

## Entity Relationship Diagram

```mermaid
erDiagram
    admins ||--o{ jobs : "creates / manages (ON DELETE RESTRICT)"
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
        VARCHAR_120 name
        VARCHAR_255 email
        VARCHAR_30 phone
        VARCHAR_100 experience
        VARCHAR_500 resume_url
        TEXT cover_letter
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

## Table Relationships & Foreign Key Rules

| Relationship | Foreign Key | `ON DELETE` | `ON UPDATE` | Design Rationale |
| :--- | :--- | :--- | :--- | :--- |
| `admins` (1) → `jobs` (N) | `jobs.admin_id → admins.id` | `RESTRICT` | `CASCADE` | Prevents accidental deletion of an admin who owns job postings. Deactivate admins via `admins.is_active = 0` instead of hard-deleting. |
| `jobs` (0..1) → `applications` (N) | `applications.job_id → jobs.id` | `SET NULL` | `CASCADE` | Preserves all candidate applications if a job posting is deleted instead of cascade-deleting historical applicant records. |
| `applications` (1) → `application_notes` (N) | `application_notes.application_id → applications.id` | `CASCADE` | `CASCADE` | Notes belong exclusively to an application; permanently deleting an application removes its attached notes cleanly. |
| `admins` (1) → `application_notes` (N) | `application_notes.admin_id → admins.id` | `RESTRICT` | `CASCADE` | Preserves audit attribution for review notes by disallowing hard-deletion of authoring admins. |
| `queries` (standalone) | None | N/A | N/A | Public contact inquiries are independent of jobs and candidate applications. |

---

## Table Specifications

### 1. `admins`
Stores administrator accounts for managing jobs, candidate applications, review notes, and contact queries.

| Column | Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | NO | `AUTO_INCREMENT` | `PRIMARY KEY` |
| `name` | `VARCHAR(120)` | NO | — | Administrator full name |
| `email` | `VARCHAR(255)` | NO | — | `UNIQUE KEY uq_admins_email` |
| `password_hash` | `VARCHAR(255)` | NO | — | Hashed password (never plaintext) |
| `role` | `VARCHAR(50)` | NO | `'ADMIN'` | Extensible role label |
| `is_active` | `TINYINT(1)` | NO | `1` | `1` = active, `0` = deactivated |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | Row creation timestamp |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | Auto-updated on row modification |

**Indexes:** `PRIMARY (id)`, `uq_admins_email (email)`, `idx_admins_role (role)`, `idx_admins_is_active (is_active)`.

---

### 2. `jobs`
Stores job postings managed by an administrator.

| Column | Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | NO | `AUTO_INCREMENT` | `PRIMARY KEY` |
| `admin_id` | `BIGINT UNSIGNED` | NO | — | `FK → admins.id` (`ON DELETE RESTRICT`) |
| `title` | `VARCHAR(200)` | NO | — | Job title |
| `department` | `VARCHAR(120)` | NO | — | Department / team |
| `description` | `TEXT` | NO | — | Full role description |
| `requirements` | `TEXT` | YES | `NULL` | Qualifications & skills (nullable for drafts) |
| `responsibilities` | `TEXT` | YES | `NULL` | Key responsibilities (nullable for drafts) |
| `location` | `VARCHAR(150)` | NO | — | City, Remote, or Hybrid location |
| `employment_type` | `ENUM` | NO | `'FULL_TIME'` | `FULL_TIME`, `PART_TIME`, `INTERNSHIP`, `CONTRACT` |
| `experience` | `VARCHAR(100)` | YES | `NULL` | Experience range (e.g. `2-4 years`) |
| `salary_min` | `DECIMAL(12,2)` | YES | `NULL` | Optional minimum salary (`>= 0` via `chk_jobs_salary_non_negative`) |
| `salary_max` | `DECIMAL(12,2)` | YES | `NULL` | Optional maximum salary (`>= 0`, and `salary_max >= salary_min` via `chk_jobs_salary_range`) |
| `deadline` | `DATE` | YES | `NULL` | Application closing date |
| `status` | `ENUM` | NO | `'DRAFT'` | `DRAFT`, `PUBLISHED`, `CLOSED` |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | Row creation timestamp |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | Auto-updated on row modification |

**Indexes:** `PRIMARY (id)`, `idx_jobs_admin_id (admin_id)`, `idx_jobs_status (status)`, `idx_jobs_department (department)`, `idx_jobs_location (location)`, `idx_jobs_employment_type (employment_type)`, `idx_jobs_deadline (deadline)`, `idx_jobs_title (title)`, `idx_jobs_status_created_at (status, created_at)`.

---

### 3. `applications`
Stores candidate applications submitted for job postings.

| Column | Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | NO | `AUTO_INCREMENT` | `PRIMARY KEY` |
| `job_id` | `BIGINT UNSIGNED` | YES | `NULL` | `FK → jobs.id` (`ON DELETE SET NULL`) |
| `name` | `VARCHAR(120)` | NO | — | Candidate full name |
| `email` | `VARCHAR(255)` | NO | — | Candidate email |
| `phone` | `VARCHAR(30)` | NO | — | Candidate phone number |
| `experience` | `VARCHAR(100)` | YES | `NULL` | Candidate experience summary |
| `resume_url` | `VARCHAR(500)` | NO | — | Stored path or URL to resume file |
| `cover_letter` | `TEXT` | YES | `NULL` | Optional candidate cover letter |
| `status` | `ENUM` | NO | `'PENDING'` | `PENDING`, `UNDER_REVIEW`, `SHORTLISTED`, `INTERVIEW_SCHEDULED`, `REJECTED`, `SELECTED` |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | Row creation timestamp |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | Auto-updated on row modification |

**Unique & Indexes:** `PRIMARY (id)`, `uq_applications_job_email (job_id, email)` (prevents duplicate applications per active job while allowing multiple preserved rows where `job_id IS NULL`), `idx_applications_job_id (job_id)`, `idx_applications_email (email)`, `idx_applications_status (status)`, `idx_applications_created_at (created_at)`, `idx_applications_job_status (job_id, status)`.

---

### 4. `queries`
Stores public contact form inquiries.

| Column | Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | NO | `AUTO_INCREMENT` | `PRIMARY KEY` |
| `name` | `VARCHAR(120)` | NO | — | Sender full name |
| `email` | `VARCHAR(255)` | NO | — | Sender email |
| `subject` | `VARCHAR(200)` | NO | — | Inquiry subject |
| `message` | `TEXT` | NO | — | Inquiry message body |
| `status` | `ENUM` | NO | `'NEW'` | `NEW`, `IN_PROGRESS`, `RESOLVED`, `CLOSED` |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | Row creation timestamp |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | Auto-updated on row modification |

**Indexes:** `PRIMARY (id)`, `idx_queries_email (email)`, `idx_queries_status (status)`, `idx_queries_created_at (created_at)`, `idx_queries_status_created_at (status, created_at)`.

---

### 5. `application_notes`
Stores chronological internal notes added by administrators on candidate applications.

| Column | Type | Nullable | Default | Constraints / Notes |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | NO | `AUTO_INCREMENT` | `PRIMARY KEY` |
| `application_id` | `BIGINT UNSIGNED` | NO | — | `FK → applications.id` (`ON DELETE CASCADE`) |
| `admin_id` | `BIGINT UNSIGNED` | NO | — | `FK → admins.id` (`ON DELETE RESTRICT`) |
| `note` | `TEXT` | NO | — | Internal review comment |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | Creation timestamp |

**Indexes:** `PRIMARY (id)`, `idx_application_notes_application_id (application_id)`, `idx_application_notes_admin_id (admin_id)`, `idx_application_notes_app_created (application_id, created_at)`.

---

## Applying & Verifying the Schema

From inside `career-management-system/server/`:

```bash
# 1. Create the career_management database (if needed) and apply database/schema.sql safely
npm run db:setup

# 2. Verify all 5 tables, primary keys, foreign keys, delete/update rules, and indexes
npm run db:verify

# 3. Verify runtime connection pool health
npm run db:check
```
