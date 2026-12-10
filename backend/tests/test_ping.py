from httpx import AsyncClient


async def test_ping_return_pong_200(client: AsyncClient) -> None:
    response = await client.get("/api/ping")

    assert response.status_code == 200
    assert response.json() == {"message": "pong"}
