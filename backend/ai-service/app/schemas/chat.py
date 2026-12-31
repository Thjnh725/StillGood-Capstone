import math
from typing import Annotated

from datetime import datetime
from pydantic import BaseModel, Field, StringConstraints, field_validator

from app.services.catalog_service import LiveLot


class UserLocation(BaseModel):
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)

    @field_validator("latitude", "longitude")
    @classmethod
    def validate_finite(cls, v: float) -> float:
        if not math.isfinite(v):
            raise ValueError("Coordinates must be finite numbers")
        return v


class StoreSummary(BaseModel):
    id: int
    name: str
    address: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    distance_km: float | None = None


class ChatRequest(BaseModel):
    question: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True,
            min_length=1,
            max_length=1000,
        ),
    ]
    max_price: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    store_id: int | None = Field(default=None, gt=0)
    discounted_only: bool = False
    expires_within_days: int | None = Field(default=None, ge=1, le=365)
    user_location: UserLocation | None = None
    radius_km: float | None = Field(default=None, gt=0, le=50, allow_inf_nan=False)


class ProductSource(BaseModel):
    id: str
    name: str
    url: str
    price: float
    lots: list[LiveLot]
    checked_at: datetime
    store: StoreSummary | None = None


class ChatResponse(BaseModel):
    answer: str
    products: list[ProductSource] = Field(default_factory=list)
