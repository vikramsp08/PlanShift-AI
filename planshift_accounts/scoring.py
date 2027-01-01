"""Local FastAPI interface. Accepts plan data, never a database URL or executable SQL."""

import json
from fastapi import APIRouter, HTTPException, Depends
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator

from . import cloud
from .auth import current_user
from .ml.engine import ROOT, load_model, predict, rank

folder = ROOT / "artifacts"
model = load_model(folder / "forest.json")
report = json.loads((folder / "report.json").read_text(encoding="utf8"))
app = APIRouter(tags=["Model"])


class Pair(BaseModel):
    model_config = ConfigDict(extra="forbid")
    before: dict | list
    after: dict | list


class Item(Pair):
    id: str = Field(min_length=1, max_length=96, pattern=r"^[A-Za-z0-9._:-]+$")


class Batch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    pairs: list[Item] = Field(min_length=1, max_length=500)
    k: int = Field(ge=1, le=500, strict=True)

    @model_validator(mode="after")
    def check_size(self):
        if self.k > len(self.pairs):
            raise ValueError("k exceeds batch size")
        if len({x.id for x in self.pairs}) != len(self.pairs):
            raise ValueError("Duplicate query IDs")
        return self


@app.get("/studio", response_class=HTMLResponse, include_in_schema=False)
def dashboard():
    page = ROOT / "PlanShift.html"
    if not page.exists():
        raise HTTPException(503, "Build the dashboard first (npm run build in frontend).")
    mode = 'data-mode="api" data-cloud="yes"' if cloud.ACTIVE else 'data-mode="api"'
    return page.read_text(encoding="utf-8").replace('data-mode="offline"', mode, 1)


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "model": "random-forest",
        "features": len(model["names"]),
        "trees": len(model["trees"]),
    }


@app.get("/api/report")
def metrics():
    return report


@app.post("/api/predict", dependencies=[Depends(current_user)])
def predict_pair(pair: Pair):
    try:
        return predict(pair.before, pair.after, model)
    except ValueError as err:
        raise HTTPException(422, str(err)) from err


@app.post("/api/rank", dependencies=[Depends(current_user)])
def rank_batch(batch: Batch):
    try:
        pairs = (dict(id=p.id, before=p.before, after=p.after) for p in batch.pairs)
        return {"total": len(batch.pairs), "top": rank(pairs, batch.k, model)}
    except ValueError as err:
        raise HTTPException(422, str(err)) from err
