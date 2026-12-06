import Groq from 'groq-sdk';
import { env } from './env';

let groqClient: Groq | null = null;

export function isGroqConfigured(): boolean {
  return env.GROQ_API_KEY.trim().length > 0;
}

export function getGroqClient(): Groq | null {
  if (!isGroqConfigured()) {
    return null;
  }
  if (!groqClient) {
    groqClient = new Groq({
      apiKey: env.GROQ_API_KEY,
      timeout: env.GROQ_TIMEOUT_MS,
      maxRetries: 1,
    });
  }
  return groqClient;
}
