// Función "api" de Supabase: recibe {fn, args} desde la página y corre el servicio.
import postgres from 'npm:postgres@3';
import { ejecutar } from '../_shared/ejecutar.js';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { max: 3, prepare: false });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const responder = (cuerpo: unknown, estado = 200) =>
    new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' }, 405);
  let pedido: { fn?: string; args?: unknown[] };
  try { pedido = await req.json(); } catch { return responder({ error: 'Pedido inválido' }, 400); }
  try {
    return responder(await ejecutar(sql, String(pedido.fn || ''), pedido.args || []));
  } catch (e) {
    console.error(e);
    return responder({ error: 'No se pudo guardar. Probá de nuevo.' }, 500);
  }
});
