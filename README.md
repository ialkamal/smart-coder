# Smart Code Reviewer

Minimal AI-assisted code reviewer (MVP).

Features
- HTTP API `POST /api/review` accepts JSON `{ git_url, ref? }` and returns a JSON analysis and an LLM-generated Markdown review.
- Minimal web UI at `/` to run a quick review.
- Dockerfile and `render.yaml` snippet for deployment.

Quick start (local)

1. Copy your OpenAI API key into environment: `export OPENAI_API_KEY=...` (Windows: `setx OPENAI_API_KEY ...`)
2. Install dependencies:

```bash
npm install
```

Optional: install linters for full pipeline (recommended):

```bash
# install ESLint locally
npm install --save-dev eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin

# install Python linters (system/python required)
pip install ruff pylint
```

3. Run in dev mode:

```bash
npm run dev
```

4. Open `http://localhost:3000` and paste a public repository URL.

Notes
- For private GitHub repos, configure a GitHub App or provide a token and adjust `src/git.ts` to use auth. Use Render secrets to set environment variables in production.
