
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const teamName = searchParams.get("teamName");

  try {
    // Standings change at most once per game night — without this the NHL API
    // was hit on every request, including indirectly via every team page load.
    const nhlRes = await fetch(`https://api-web.nhle.com/v1/standings/now`, {
      next: { revalidate: 300 },
    });
    const data = await nhlRes.json();

    if (teamName) {
      const standings = (data.standings ?? []).filter(
        (row) => row.teamAbbrev?.default === teamName
      );
      return Response.json({ ...data, standings }, { status: 200 });
    }

    return Response.json(data, { status: 200 });
  } catch (error) {
    return Response.json(
      { error: "Failed to fetch NHL data" },
      { status: 500 }
    );
  }
}








