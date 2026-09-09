
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const region = searchParams.get('region') ?? '1'; // 1 = North American, 2 = International

  const res = await fetch(`https://api-web.nhle.com/v1/draft/rankings/2026/${region}`);
  if (!res.ok) throw new Error("Failed to fetch draft rankings");

  const data = await res.json();
  return Response.json(data);
}








