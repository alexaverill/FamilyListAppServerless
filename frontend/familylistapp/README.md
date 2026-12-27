# Family List App (SvelteKit)

This is the SvelteKit conversion of the previous Create React App frontend.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) to view it in your browser.

## Environment variables

SvelteKit exposes client-side variables with the `PUBLIC_` prefix. Rename the old
CRA variables in your `.env` / deployment environment:

| React (CRA)             | SvelteKit               |
| ----------------------- | ----------------------- |
| `REACT_APP_API_URL`      | `PUBLIC_API_URL`        |
| `REACT_APP_USERPOOL_ID`  | `PUBLIC_USERPOOL_ID`    |
| `REACT_APP_POOL_CLIENT_ID` | `PUBLIC_POOL_CLIENT_ID` |

See `.env.example`. `PUBLIC_API_URL` must include the API Gateway stage, e.g.
`https://<api-id>.execute-api.us-west-2.amazonaws.com/familylistapp_gateway_stage`
(that value is Terraform's `base_url` output). Omitting the stage produces 404s with
no CORS headers on the preflight `OPTIONS` request.

## Scripts

- `npm run dev` — start the dev server
- `npm run build` — build the static site into `build/` (compatible with `frontend/infrastructure/deploy.sh`)
- `npm run preview` — preview the production build
- `npm run check` — run `svelte-check`

## Structure

- `src/routes/` — file-based routes (`/`, `/login`, `/admin`, `/event/[id]`, `/event/[id]/create`, `/event/[id]/[userid]`)
- `src/lib/components/` — Svelte components converted from `src/Components/`
- `src/lib/api/` — API helpers converted from `src/API/`
- `src/lib/auth.js`, `src/lib/amplify.js`, `src/lib/stores/user.js` — Cognito/Amplify auth and session state (replacing `UserContext` and `AuthRoute`)
- `src/app.css` — consolidated styles from the React app
- `static/` — static assets from the old `public/` folder

## Deployment note

`@sveltejs/adapter-static` is configured with `fallback: 'index.html'` so client-side
routes work on static hosting. Ensure your S3/CloudFront error handling serves
`index.html` for unknown paths (the existing Terraform `error_document` points to
`error.html`, which does not exist).

The admin page's "Edit Event List Assignments" section calls `POST /update-event`,
backed by `backend/src/updateEvent/` and the `update_event` Lambda/API module in
`backend/infrastructure/main.tf`. Deploy those backend changes (`backend/buildall.sh`
then Terraform apply) before using the edit form.
