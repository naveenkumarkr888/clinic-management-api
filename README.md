# Clinic Management API

A backend for a clinic. Patients manage their health profile, request appointments and upload medical
reports. Doctors answer requests, write notes, and can see a patient's data only when they have an
accepted or completed appointment.

Built with Node.js, Express 5, MySQL and Multer.

## Live site

| Open | To see |
| --- | --- |
| https://api-production-81ea9a65.up.railway.app/api-docs | Swagger page, where you can try every request |
| https://mailpit-production-3c29e649.up.railway.app | Test inbox with every email the API sends. Log in as `reviewer` with the password `clinic123` |

Anyone can open this inbox, so use made-up names and email addresses.

The live site runs on a free trial that ends around 11 January 2027. After that, use the Docker setup
below, which runs the same three services.

## Run it with Docker

You only need Docker. This starts the API, MySQL and a test inbox, and creates the tables:

```bash
git clone https://github.com/naveenkumarkr888/clinic-management-api.git
cd clinic-management-api
docker compose up --build
```

| Open | To see |
| --- | --- |
| http://localhost:3000/api-docs | Swagger page, where you can try every request |
| http://localhost:8025 | Test inbox with every email the API sends |

If port 3000 is taken, set the environment variable `API_PORT` to another port first.
`docker compose down` stops everything and keeps the data. Add `-v` to delete the data too.

## Run it without Docker

You need Node.js 20 or newer and MySQL 8 or newer.

1. Create the database and a user. Run this in MySQL as an administrator:

   ```sql
   CREATE DATABASE clinic;
   CREATE USER 'clinic'@'%' IDENTIFIED BY 'clinic_password';
   GRANT ALL PRIVILEGES ON clinic.* TO 'clinic'@'%';
   ```

2. Install the packages and create your settings file. The defaults match the database above, so
   change `DB_PASSWORD` in `.env` if you chose another password.

   ```bash
   npm install
   cp .env.example .env
   ```

3. Start the server.

   ```bash
   npm start
   ```

**Database tables:** the server creates them when it starts, by running any new file in
[`database/migrations`](database/migrations). To run the migrations on their own, use
`npm run migrate`. You can also import the full export, [`database/schema.sql`](database/schema.sql),
into an empty database.

**Emails:** the defaults expect the test inbox, which you can start with `docker compose up -d mailpit`.
Without it, everything still works and the server logs that the emails were not sent.

## Try it with Postman

Import [`postman/clinic-management.postman_collection.json`](postman/clinic-management.postman_collection.json)
and run the folders in order. Tokens and ids are saved along the way. If Postman asks for a file in
"Upload a report", choose [`postman/sample-report.pdf`](postman/sample-report.pdf).

The requests go to `http://localhost:3000`. To use the live site instead, set the collection variable
`baseUrl` to `https://api-production-81ea9a65.up.railway.app`.

To run it from a terminal:

```bash
npx newman run postman/clinic-management.postman_collection.json --working-dir postman
```

## API

The full reference is in [`swagger.yaml`](swagger.yaml) and at `/api-docs`.

| Request | Who can use it |
| --- | --- |
| `POST /api/auth/register` | Anyone. Doctors must send a specialization |
| `POST /api/auth/login` | Anyone. Returns the token for all other requests |
| `GET /api/doctors?specialization=` | Any logged-in user |
| `GET` and `PATCH /api/patients/me/profile` | Patient |
| `GET /api/patients/:patientId/profile` | Doctor with access to the patient |
| `GET /api/patients/:patientId/reports` | Doctor with access to the patient |
| `POST /api/appointments` | Patient |
| `GET /api/appointments?status=` | Patient or doctor, for their own appointments |
| `PATCH /api/appointments/:appointmentId/status` | The assigned doctor |
| `POST /api/appointments/:appointmentId/notes` | The assigned doctor |
| `GET /api/appointments/:appointmentId/notes` | The patient, or a doctor with access to the patient |
| `POST /api/reports` | Patient. A form with `title` and `file` |
| `GET /api/reports` | Patient |
| `GET /api/reports/:reportId/download` | The patient, or a doctor with access to the patient |
| `DELETE /api/reports/:reportId` | The patient who uploaded it |

"Access to the patient" means an accepted or completed appointment with them.

## How the main rules work

- **Status changes.** `REQUESTED` can become `ACCEPTED` or `REJECTED`, and `ACCEPTED` can become
  `COMPLETED` once the doctor has added a note. The current status is checked again in the `UPDATE`
  itself, so if two requests arrive together only one succeeds.
- **Emails.** They are sent after the change is saved, and the response doesn't wait for them. If the
  mail server fails, the error is logged and the appointment stays as it is.
- **Uploads.** One PDF, JPG, JPEG or PNG of up to 5 MB. The server checks the name, the type and the
  first bytes of the file, so a renamed program is refused. Files are saved under random names.
- **Deleting a report.** The record and the file go together. If the file can't be deleted, the record
  is kept so the patient can try again.
- **Passwords and logins.** Passwords are hashed with bcrypt. After 20 failed logins from one address
  in 15 minutes, more attempts are refused.

## Where I had to make a choice

- The objective says doctors need an *accepted* appointment, and the requirements say *accepted or
  completed*. I followed the requirements, and used the same rule for reports and for reading notes.
- An appointment date includes a time and a time zone, such as `2027-01-15T10:30:00Z`.
- Notes can be added while an appointment is accepted or completed. Nobody can edit or delete them.
- Two appointments can have the same doctor and time, because the task doesn't define time slots.
  The doctor decides what to accept.

## Tests

```bash
docker compose run --rm tests
```

This runs the tests against a separate MySQL that is kept in memory. To run them with your own
Node.js instead:

```bash
docker compose up -d --wait mysql-test
npm test
```

## Settings

All settings are environment variables, listed with their defaults in [`.env.example`](.env.example).
In production you must set `JWT_SECRET`, plus the `DB_*` and `SMTP_*` values for your servers. Keep MySQL
on the same machine or private network as the API, because that connection is not encrypted.

To send real email, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` and
`EMAIL_FROM` for your mail provider. No code changes are needed.

## Deployment

The live site runs on Railway as three services:

- **API.** Built from this repository's [`Dockerfile`](Dockerfile). Uploaded reports are kept on a volume at
  `/data/uploads`, and Railway uses `/health` to check each new version.
- **MySQL.** Keeps its data on a volume and has no public address.
- **Mailpit.** The test inbox, behind a password. Railway blocks outgoing SMTP below its Pro plan, so the
  live site shows its emails here instead of sending them to real addresses.

Two settings are specific to Railway. `TRUST_PROXY=2` is needed because two proxies sit in front of the
API, and `RAILWAY_RUN_UID=0` because Railway's volumes belong to root.

## Project layout

```
src/
  server.js      starts the server after running the migrations
  app.js         connects the middleware and routes
  config.js      reads and checks the settings
  email.js       the three notification emails
  storage.js     saves and deletes uploaded files
  middleware/    login checks, input checks, uploads, errors
  modules/       one folder per feature: routes, and a service with the rules and SQL
database/        migrations and the exported schema
postman/         collection and a sample report
tests/           run against a real MySQL
```
