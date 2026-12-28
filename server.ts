import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.get('/api/time', (_req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({ serverTimeMs: Date.now() });
  });

  // Server-side Gemini Auto-Title endpoint (NO Google Drive API key used anywhere)
  app.post('/api/gemini/auto-title', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'មិនទាន់មាន GEMINI_API_KEY នៅលើម៉ាស៊ីនមេទេ។ សូមពិនិត្យ Settings > Secrets។',
      });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const linkText = typeof body.linkText === 'string' ? body.linkText.trim().slice(0, 1000) : '';
    const rawImageData = typeof body.imageData === 'string' ? body.imageData.trim() : '';
    const rawMime = typeof body.imageMimeType === 'string' ? body.imageMimeType.trim().toLowerCase() : '';

    if (!linkText && !rawImageData) {
      res.status(400).json({
        error: 'សូមបញ្ចូលតំណ Google Drive ឬផ្ទុករូបភាព Thumbnail ជាមុនសិន។',
      });
      return;
    }

    const promptText = [
      'You are an editorial curator for a Cambodian Dark Cinema streaming app called Khmer Drama Vault.',
      'Analyze the provided drama folder link text/filename/notes and/or poster thumbnail image.',
      'Produce a clean, natural Khmer drama title, an English subtitle/title, a concise 1-2 word Khmer genre tag (e.g. មនោសញ្ចេតនា, ស៊ើបអង្កេត, ប្រវត្តិសាស្ត្រ, ក្បាច់គុន, គ្រួសារ, ភ័យរន្ធត់), and a short 1-sentence Khmer synopsis.',
      'Clean up messy Google Drive filenames, underscores, quality tags (1080p, FullHD, Copy of, Ep01-20), or brackets.',
      linkText ? `Link / Text hint: ${linkText}` : 'No text hint provided; rely on the attached poster image.',
    ].join('\n');

    const inputBlocks: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
    > = [];

    if (rawImageData) {
      // Strip optional data URI prefix
      const cleanedData = rawImageData.includes(',')
        ? rawImageData.slice(rawImageData.indexOf(',') + 1)
        : rawImageData;
      const mimeType = ALLOWED_IMAGE_MIMES.has(rawMime) ? rawMime : 'image/jpeg';
      if (cleanedData.length > 0 && cleanedData.length <= 5_500_000) {
        inputBlocks.push({
          type: 'image',
          mime_type: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
          data: cleanedData,
        });
      }
    }

    inputBlocks.push({ type: 'text', text: promptText });

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: inputBlocks.length === 1 ? promptText : inputBlocks,
        system_instruction:
          'Respond strictly in valid JSON matching the requested schema. Use natural, refined Cambodian Khmer script.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              khmerTitle: {
                type: 'string',
                description: 'Clean drama title in Khmer script (concise, max 60 chars).',
              },
              englishTitle: {
                type: 'string',
                description: 'Clean English title or romanized title (max 60 chars).',
              },
              genreTag: {
                type: 'string',
                description: 'Short Khmer genre tag (1-2 words).',
              },
              synopsis: {
                type: 'string',
                description: 'Short one-sentence Khmer synopsis (max 180 chars).',
              },
            },
            required: ['khmerTitle', 'englishTitle', 'genreTag', 'synopsis'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini មិនបានបញ្ជូនលទ្ធផលត្រឡប់មកវិញទេ។' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({
        khmerTitle: String(parsed.khmerTitle || '').slice(0, 80),
        englishTitle: String(parsed.englishTitle || '').slice(0, 80),
        genreTag: String(parsed.genreTag || '').slice(0, 40),
        synopsis: String(parsed.synopsis || '').slice(0, 220),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gemini request failed';
      console.error('Gemini auto-title error:', message);
      res.status(502).json({
        error: `មិនអាចបង្កើតចំណងជើងដោយ AI បានទេ៖ ${message}`,
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtmlPath)) {
        res.sendFile(indexHtmlPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Khmer Drama Vault server running on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
