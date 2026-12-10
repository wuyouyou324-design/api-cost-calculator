# AI API Cost Calculator

A modern, fast web application built with **TypeScript**, **Vite**, and **Vite Plugin Singlefile** to calculate, estimate, and compare costs across various AI models and LLM API providers.

## Features

- **Model Cost Comparison:** Calculate token costs (input, output, cached tokens) across major LLM providers and models.
- **Interactive Calculator:** Adjust token counts, requests per day/month, and usage tiers in real-time.
- **Data Integrity Check:** Built-in validation scripts (`npm run check`) to ensure pricing and model data structures are correct and up-to-date.
- **Single-File Bundle:** Bundled cleanly into a standalone HTML artifact for easy distribution and offline usage.

## Project Structure

- `src/`: Source code containing UI logic, styling (`style.css`), main application logic (`main.ts`), pricing data (`src/data/`), and utilities (`src/lib/`).
- `scripts/`: Validation and helper scripts (e.g., `check.ts`).
- `vite.config.ts`: Vite build configuration supporting single-file compilation.

## Getting Started

### Prerequisites

- Node.js (v18+ recommended)
- npm

### Installation & Development

1. Install dependencies:
   ```bash
   npm install
   ```

2. Run development server:
   ```bash
   npm run dev
   ```

3. Build production bundle:
   ```bash
   npm run build
   ```

4. Run pricing/data checks:
   ```bash
   npm run check
   ```

## License

MIT
