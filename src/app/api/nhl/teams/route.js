export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const teamName = searchParams.get("teamName");
  try {
    const nhlRes = await fetch(
      `https://api-web.nhle.com/v1/roster/${teamName}/20252026`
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
