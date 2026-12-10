import json
from collections import defaultdict
from typing import Any, Dict, List

from fastapi import WebSocket


class ChatConnectionManager:
    """Tracks active WebSocket connections per chat channel and broadcasts
    messages to everyone subscribed to that channel."""

    def __init__(self) -> None:
        self._connections: Dict[str, List[WebSocket]] = defaultdict(list)

    async def connect(self, channel_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections[channel_id].append(websocket)

    def disconnect(self, channel_id: str, websocket: WebSocket) -> None:
        conns = self._connections.get(channel_id)
        if not conns:
            return
        if websocket in conns:
            conns.remove(websocket)
        if not conns:
            self._connections.pop(channel_id, None)

    async def broadcast(self, channel_id: str, payload: str | Dict[str, Any]) -> None:
        text = payload if isinstance(payload, str) else json.dumps(payload)
        stale: List[WebSocket] = []
        for connection in list(self._connections.get(channel_id, ())):
            try:
                await connection.send_text(text)
            except Exception:
                stale.append(connection)
        for conn in stale:
            self.disconnect(channel_id, conn)


manager = ChatConnectionManager()
