from httpx import AsyncClient


async def test_unknown_path_returns_404(client: AsyncClient) -> None:
    response = await client.get("/api/nope")

    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}
