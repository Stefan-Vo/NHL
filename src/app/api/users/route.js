import db from '@/lib/db';

export async function POST(req) {
  const body = await req.json();
  console.log(body); // For debugging

  // Optional: validate the input
  if (!body.name || !body.email) {
    return new Response('Missing fields', { status: 400 });
  }

  const result = await db.query('INSERT INTO users (name, email) VALUES ($1, $2) RETURNING *',[body.name, body.email]);
  console.log(result)
  // Do something with the data...
  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}


export async function GET() {
  try {
    const result = await db.query('SELECT * FROM users');
    return Response.json(result.rows);
  } catch (err) {
    return new Response(JSON.stringify({ error: 'Database error' }), {
      status: 500,
    });
  }
}