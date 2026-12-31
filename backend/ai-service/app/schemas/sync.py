from pydantic import BaseModel


class SyncRequest(BaseModel):
    remove_demo_documents: bool = True


class SyncReport(BaseModel):
    fetched: int
    indexed: int
    metadata_updated: int = 0
    unchanged: int
    deleted_stale: int
    deleted_demos: int
