import os
import psycopg
from pathlib import Path
from dotenv import load_dotenv
from psycopg.rows import dict_row

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


def get_connection():
    return psycopg.connect(
        host="127.0.0.1",
        port=5433,
        dbname="planshift",
        user="planshift",
        password=os.environ["POSTGRES_PASSWORD"],
        row_factory=dict_row
    )