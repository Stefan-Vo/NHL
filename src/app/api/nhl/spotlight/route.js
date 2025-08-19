export async function GET(request) {
  try {
    const nhlRes = await fetch(
      `https://api-web.nhle.com/v1/player-spotlight`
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
