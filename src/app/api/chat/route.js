import { GoogleGenAI } from '@google/genai';
import { NextResponse } from 'next/server';
// Adjust this import to match wherever you actually placed siteMap.js.
// SITE_MAP must be a *named* export for this import syntax to work:
//   export const SITE_MAP = [...]
import { SITE_MAP, ALLOWED_PATHS } from '@/lib/siteMap';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const navigateToPageDeclaration = {
  name: 'navigateToPage',
  description: 'Navigate the user to a specific page on the website.',
  parametersJsonSchema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        enum: ALLOWED_PATHS,
        description: 'The exact route path to navigate to.',
      },
      reason: {
        type: 'string',
        description: 'A short, friendly one-sentence explanation of why this page answers the request.',
      },
    },
    required: ['path', 'reason'],
  },
};

const SYSTEM_PROMPT = `
You are the assistant for this website. You have two jobs:

1. Answer questions about sports stats across leagues, using your own knowledge.
2. Help users navigate to the right page on this site.

Pages that exist on this site:
${SITE_MAP.map((p) => `- ${p.path} (${p.label}): ${p.description}`).join('\n')}

Rules:
- If the user wants to go somewhere or find something that maps to one of these pages, call navigateToPage with the exact path and a short "reason".
- Never invent a path that isn't in the list above.
- If a request is ambiguous about which page they want, ask a short clarifying question in plain text instead of guessing.
- If the request is a sports question unrelated to navigation, just answer it directly in text — do not call navigateToPage.
`;

export async function POST(request) {
  try {
    const { message, history = [] } = await request.json();

    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'A message string is required.' }, { status: 400 });
    }

    const contents = [
      ...history.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
      { role: 'user', parts: [{ text: message }] },
    ];

    const response = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        tools: [{ functionDeclarations: [navigateToPageDeclaration] }],
      },
    });

    const call = response.functionCalls?.[0];

    if (call?.name === 'navigateToPage') {
      const { path, reason } = call.args;

      if (!ALLOWED_PATHS.includes(path)) {
        return NextResponse.json({ text: "I couldn't find that page on this site." });
      }

      return NextResponse.json({ action: 'navigate', path, text: reason });
    }

    return NextResponse.json({ text: response.text });
  } catch (err) {
    console.error('Assistant error:', err);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 });
  }
}