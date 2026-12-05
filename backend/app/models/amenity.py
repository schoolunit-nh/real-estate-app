from datetime import datetime

from sqlmodel import Field, SQLModel


class Amenity(SQLModel, table=True):
    id: str = Field(primary_key=True)
    name: str = Field(index=True, unique=True)
    icon: str = Field(default="check-circle-2")
    category: str = Field(default="General", index=True)
    is_active: bool = Field(default=True, index=True)
    display_order: int = Field(default=0, index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
