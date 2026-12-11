import { generateChatCompletion, GatewayError } from '@lovable.dev/ai-gateway';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import { AiServiceError, gatewayFailure, providerFailure } from './ai-service-errors.server';
import { cleanFootprint, type Footprint, type FootprintDocument } from './footprint';
import { resolveOcrProvider } from './passport-ocr.server';

const PROMPT = [
  'The image is an architectural drawing of one building seen from above (floor plan or site plan).',
  'Find two things: the outer contour of the main building at the outside face of its exterior walls, and every visible exterior and interior structural or partition wall.',
  'For walls, trace the centre line of each individual straight wall segment. Split at corners and wall junctions, but do not split one continuous straight wall arbitrarily. Include corridor and between-room walls and short wall pieces around bathrooms, kitchens, halls, staircases, lifts and balconies. Do not return only rectangles around whole rooms or apartments: trace their real wall segments, including short attached pieces. Do not stop after only the main apartment divisions: completeness matters more than simplicity. Ignore dimension lines, grid axes, text, door and window symbols, furniture, hatch lines, room-colour boundaries and neighbouring buildings.',
  'Reply with JSON only: {"found": true, "points": [[x, y], ...], "walls": [{"a": [x1, y1], "b": [x2, y2], "kind": "exterior" | "interior"}, ...]}.',
  'All coordinates are fractions from 0 to 1 of the full image width and height, measured from the top-left corner.',
  'List contour corners in order around the building, between 4 and 40 corners, without repeating the first one at the end. Return up to 240 distinct wall segments, with no reversed duplicates; exterior means the wall belongs to the outside shell.',
  'If walls cannot be read reliably, return the contour with "walls": []. If the image is not such a drawing or no building can be seen, reply {"found": false, "points": [], "walls": []}.',
].join(' ');

/** Only the company owner may change a block's outline; the block must belong to the owner's company. */
export async function requireOwnedBlock(client: SupabaseClient<Database>, userId: string, projectId: string): Promise<string> {
  const project = await client.from('projects').select('id,company_id').eq('id', projectId).maybeSingle();
  if (project.error || !project.data?.company_id) throw new Error('Блок ёфт нашуд');
  const company = await client.from('companies').select('owner_user_id').eq('id', project.data.company_id).maybeSingle();
  if (company.error || company.data?.owner_user_id !== userId) throw new Error('Танҳо соҳиби ширкат метавонад схемаро иваз кунад');
  return project.data.company_id;
}

function contentText(payload: unknown): string {
  const content = (payload as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map(part => typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : '').join('');
  return '';
}

function parseOutline(text: string, aspect: number): Footprint | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(text.slice(start, end + 1)); } catch { return null; }
  const result = parsed as { found?: unknown; points?: unknown; walls?: unknown };
  if (result.found === false) return null;
  return cleanFootprint({ points: result.points, walls: result.walls, aspect });
}

/** Asks the vision service for the building contour; returns null when it sees no building. One attempt, no automatic repeats.
 * The Lovable AI Gateway is used where its key exists (hosted app); a self-hosted server uses its own configured provider. */
export async function recogniseFootprint(image: string, aspect: number): Promise<Footprint | null> {
  const forced = process.env['AI_PROVIDER']?.trim().toLowerCase();
  if (process.env['LOVABLE_API_KEY']?.trim() && (!forced || forced === 'lovable')) {
    try {
      // Gemini Flash: reads drawings and returns point coordinates reliably; already the project's model for reading pictures.
      const response = await generateChatCompletion({
        model: 'google/gemini-3.8-flash',
        messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: image } }] }],
        response_format: { type: 'json_object' },
      });
      return parseOutline(contentText(response), aspect);
    } catch (error) {
      if (error instanceof GatewayError) throw gatewayFailure(error);
      throw error;
    }
  }
  const provider = resolveOcrProvider();
  if (!provider) throw new AiServiceError('authentication');
  const models = Array.from(new Set([provider.pro, provider.fallback]));
  for (const [index, model] of models.entries()) {
    const response = await fetch(provider.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...provider.headers },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: image } }] }],
        response_format: { type: 'json_object' },
      }),
    });
    if (!response.ok) {
      // An unknown model name is the only reason to try the next one; limits and denials stop here.
      if ((response.status === 400 || response.status === 404) && index < models.length - 1) continue;
      throw await providerFailure(response);
    }
    return parseOutline(contentText(await response.json().catch(() => null)), aspect);
  }
  return null;
}

export async function storeFootprint(client: SupabaseClient<Database>, companyId: string, projectId: string, footprint: FootprintDocument | null): Promise<void> {
  const saved = await client.from('projects').update({ footprint: footprint as unknown as Json }).eq('id', projectId).eq('company_id', companyId).select('id');
  if (saved.error || !saved.data?.length) throw new Error('Схема сабт нашуд');
}
