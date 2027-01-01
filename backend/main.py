from fastapi import FastAPI
from pydantic import BaseModel, Field, ConfigDict
from backend.database import get_connection

app = FastAPI(
    title="PlanShift AI",
    description="Database Performance Prediction System",
    version="1.0.0"
)


class QueryCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    query_text: str = Field(min_length=1, max_length=10000)
    before_ms: float = Field(gt=0, allow_inf_nan=False)
    after_ms: float = Field(gt=0, allow_inf_nan=False)


@app.get("/")
def home():
    return {
        "message": "Welcome to PlanShift AI",
        "status": "Running"
    }


@app.get("/health")
def health_check():
    return {"status": "healthy"}


@app.get("/queries")
def get_queries():
    with get_connection() as conn:
        data = conn.execute("""
            SELECT id, query_text, before_ms, after_ms
            FROM query_performance
            ORDER BY id
        """).fetchall()

    return {
        "total_queries": len(data),
        "queries": data
    }


@app.post("/queries", status_code=201)
def add_query(query: QueryCreate):
    with get_connection() as conn:
        data = conn.execute("""
            INSERT INTO query_performance
            (query_text, before_ms, after_ms)
            VALUES (%s, %s, %s)
            RETURNING id, query_text, before_ms, after_ms
        """, (
            query.query_text,
            query.before_ms,
            query.after_ms
        )).fetchone()

    return {
        "message": "Query added successfully",
        "data": data
    }
@app.get("/analysis")
def analyze_queries():
    with get_connection() as conn:
        queries = conn.execute("""
            SELECT id, query_text, before_ms, after_ms
            FROM query_performance
            ORDER BY id
        """).fetchall()

    results = []
    regression_count = 0

    for query in queries:
        before = query["before_ms"]
        after = query["after_ms"]

        ratio = after / before
        percentage = ((after - before) / before) * 100

        if ratio >= 2 and after - before >= 1:
            status = "Performance Regression"
            regression_count += 1
        elif ratio < 1:
            status = "Improved"
        elif ratio == 1:
            status = "No Change"
        else:
            status = "Minor Slowdown"

        results.append({
            "id": query["id"],
            "query": query["query_text"],
            "before_ms": before,
            "after_ms": after,
            "ratio": round(ratio, 2),
            "percentage_change": round(percentage, 2),
            "status": status
        })

    return {
        "total_queries": len(results),
        "total_regressions": regression_count,
        "analysis": results
    }