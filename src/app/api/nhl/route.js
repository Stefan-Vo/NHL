export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const stat = searchParams.get("stat"); // "points" or "goals"

  if (!stat) {
    return Response.json({ error: "Stat type is required" }, { status: 400 });
  }

  try {
    const nhlRes = await fetch(
      `https://api.nhle.com/stats/rest/en/leaders/skaters/${stat}`
    );
    const data = await nhlRes.json();

    return Response.json(data, { status: 200 });
  } catch (error) {
    return Response.json(
      { error: "Failed to fetch NHL data" },
      { status: 500 }
    );
  }
}