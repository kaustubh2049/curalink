This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## MongoDB

Set `MONGODB_URI` in `.env.local` before starting the application. For a local
MongoDB instance, use:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/curalink
```

For MongoDB Atlas, use the connection string provided by Atlas. URL-encode any
special characters in the username or password, and replace any `<...>`
placeholders with your actual credentials (do not include the angle brackets).
Check the connection with
`http://localhost:3000/api/health/db`; it returns `200` when the database ping
succeeds and `503` when the connection is unavailable.

## Patient AI assessments

Configure Google OAuth and MongoDB in `.env.local` as described above and in
`.env.example`. Set `GROQ_API_KEY` in `.env.local`; it is used only by the
server-side assessment worker and must not be exposed to the browser. Groq uses
`openai/gpt-oss-120b` by default. If Groq fails after bounded retries, the
worker falls back to the local Ollama model `qwen3:4b` at
`http://127.0.0.1:11434`. Pull the model before going offline; Ollama generation
itself does not require internet access.

For local development, start Ollama and download its model once (the fallback
is used when Groq is unavailable):

```bash
ollama serve
```

```bash
ollama pull qwen3:4b
```

Start the app and assessment worker together:

```bash
npm run dev:all
```

Sign in with Google, register or sign in as a patient, enable AI assessment
consent, and submit symptoms from the patient dashboard. The report page polls
the assessment status until processing completes. Use Diagnosis History to view
all saved assessments and open an assessment's status or report page.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
