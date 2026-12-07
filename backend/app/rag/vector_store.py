"""Almacenamiento vectorial compatible con Vercel (JSON L2) y aceleración opcional FAISS."""

from dataclasses import dataclass
import json
import os
import tempfile
from typing import Any, Dict, List, Optional

from app.rag.document_loader import (
    DocumentChunk,
    compute_sources_fingerprint,
    load_and_chunk_documents,
)
from app.rag.embeddings import SpanishSemanticEmbedder

try:
    import faiss  # type: ignore
    import numpy as np  # type: ignore
    _HAS_FAISS = True
except Exception:
    faiss = None
    np = None
    _HAS_FAISS = False


@dataclass
class RetrievedChunk:
    """Fragmento recuperado con su puntuación de relevancia."""

    chunk: DocumentChunk
    score: float
    semantic_score: float
    lexical_score: float


def _sparse_cosine(vec_a: Dict[str, float], vec_b: Dict[str, float]) -> float:
    """Producto punto entre dos vectores L2-normalizados dispersos."""
    if len(vec_a) > len(vec_b):
        vec_a, vec_b = vec_b, vec_a
    return sum(val * vec_b.get(key, 0.0) for key, val in vec_a.items())


def _dense_cosine(vec_a: List[float], vec_b: List[float]) -> float:
    """Producto punto entre dos vectores L2-normalizados densos."""
    return sum(a * b for a, b in zip(vec_a, vec_b))


class FaissVectorStore:
    """Gestiona el índice vectorial persistente en JSON (y FAISS opcional en local)."""

    def __init__(self, store_dir: Optional[str] = None):
        rag_dir = os.path.dirname(os.path.abspath(__file__))
        env_store_dir = os.getenv("VECTORSTORE_DIR")
        fallback_dir = os.path.join(tempfile.gettempdir(), "fz_vectorstore_cache")
        default_dir = env_store_dir or (fallback_dir if os.getenv("VERCEL") else os.path.join(rag_dir, "vectorstore"))
        self.store_dir = store_dir or default_dir
        try:
            os.makedirs(self.store_dir, exist_ok=True)
        except OSError:
            self.store_dir = fallback_dir
            try:
                os.makedirs(self.store_dir, exist_ok=True)
            except OSError:
                pass

        self.meta_path = os.path.join(self.store_dir, "chunks_metadata.json")
        self.vectors_path = os.path.join(self.store_dir, "vector_index.json")
        self.faiss_path = os.path.join(self.store_dir, "futbolzone.faiss")

        self.chunks: List[DocumentChunk] = []
        self.embedder: Optional[SpanishSemanticEmbedder] = None
        self.vector_kind: str = "sparse"
        self.vectors: List[Any] = []
        self.faiss_index: Any = None
        self.fingerprint: str = ""

    def get_backend_label(self) -> str:
        if self.faiss_index is not None:
            return "FAISS (IndexFlatIP)"
        return "CosineVectorStore (L2 Pure Python)"

    def ensure_ready(self, force_rebuild: bool = False) -> Dict[str, Any]:
        """Carga el índice desde disco o lo reconstruye si las fuentes cambiaron."""
        current_fp = compute_sources_fingerprint()
        current_provider = SpanishSemanticEmbedder._detect_external_provider() or "local"

        if not force_rebuild and self.chunks and self.fingerprint == current_fp and self.embedder is not None:
            return {
                "rebuilt": False,
                "chunks_count": len(self.chunks),
                "provider": current_provider,
                "backend": self.get_backend_label(),
                "fingerprint": self.fingerprint[:12],
            }

        if not force_rebuild and self._can_load_cached(current_fp, current_provider):
            return {
                "rebuilt": False,
                "chunks_count": len(self.chunks),
                "provider": current_provider,
                "backend": self.get_backend_label(),
                "fingerprint": self.fingerprint[:12],
            }

        return self.rebuild(current_fp, current_provider)

    def _can_load_cached(self, current_fp: str, current_provider: str) -> bool:
        if not (os.path.isfile(self.meta_path) and os.path.isfile(self.vectors_path)):
            return False

        try:
            with open(self.meta_path, "r", encoding="utf-8") as f:
                meta = json.load(f)

            if meta.get("fingerprint") != current_fp or meta.get("provider") != current_provider:
                return False

            with open(self.vectors_path, "r", encoding="utf-8") as f:
                vec_payload = json.load(f)

            self.chunks = [DocumentChunk(**item) for item in meta.get("chunks", [])]
            self.embedder = SpanishSemanticEmbedder.from_dict(vec_payload.get("embedder", {}))
            self.vector_kind = vec_payload.get("kind", "sparse")
            self.vectors = vec_payload.get("vectors", [])
            self.fingerprint = current_fp
            self.faiss_index = None

            if (
                _HAS_FAISS
                and self.vector_kind == "dense"
                and self.vectors
                and os.path.isfile(self.faiss_path)
            ):
                self.faiss_index = faiss.read_index(self.faiss_path)

            return len(self.chunks) > 0 and len(self.vectors) == len(self.chunks)
        except Exception:
            return False

    def rebuild(
        self,
        fingerprint: Optional[str] = None,
        provider: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Reprocesa los documentos fuente, genera embeddings y persiste el índice JSON."""
        self.fingerprint = fingerprint or compute_sources_fingerprint()
        provider_name = provider or (SpanishSemanticEmbedder._detect_external_provider() or "local")

        chunks = load_and_chunk_documents()
        if not chunks:
            raise RuntimeError("No se encontraron documentos autorizados para indexar en el RAG.")

        embedder = SpanishSemanticEmbedder()
        texts = [f"{c.section_title}\n{c.text}" for c in chunks]
        encoded = embedder.fit_transform(texts)

        self.chunks = chunks
        self.embedder = embedder
        self.vector_kind = encoded["kind"]
        self.vectors = encoded["vectors"]
        self.faiss_index = None

        if _HAS_FAISS and self.vector_kind == "dense" and self.vectors:
            arr = np.ascontiguousarray(np.array(self.vectors, dtype=np.float32))
            idx = faiss.IndexFlatIP(arr.shape[1])
            idx.add(arr)
            self.faiss_index = idx

        # Persistir en disco (en Vercel usa /tmp; si no hay escritura, continúa en memoria)
        try:
            os.makedirs(self.store_dir, exist_ok=True)
            with open(self.meta_path, "w", encoding="utf-8") as f:
                json.dump(
                    {
                        "fingerprint": self.fingerprint,
                        "provider": provider_name,
                        "kind": self.vector_kind,
                        "chunks": [c.to_dict() for c in self.chunks],
                    },
                    f,
                    ensure_ascii=False,
                )
            with open(self.vectors_path, "w", encoding="utf-8") as f:
                json.dump(
                    {
                        "kind": self.vector_kind,
                        "embedder": self.embedder.to_dict(),
                        "vectors": self.vectors,
                    },
                    f,
                    ensure_ascii=False,
                )
            if self.faiss_index is not None:
                faiss.write_index(self.faiss_index, self.faiss_path)
        except OSError as exc:
            print(f"[RAG VectorStore] Modo solo memoria ({exc})")

        return {
            "rebuilt": True,
            "chunks_count": len(self.chunks),
            "provider": provider_name,
            "backend": self.get_backend_label(),
            "fingerprint": self.fingerprint[:12],
        }

    def search(self, query: str, top_k: int = 5) -> List[RetrievedChunk]:
        """Recupera los fragmentos más relevantes combinando similitud vectorial + léxica."""
        self.ensure_ready()
        if not self.embedder or not self.chunks or not self.vectors:
            return []

        q_encoded = self.embedder.transform_query(query)
        doc_texts = [f"{c.section_title} {c.text}" for c in self.chunks]
        lex_scores = self.embedder.lexical_scores(query, doc_texts)

        sem_scores: List[float] = [0.0] * len(self.chunks)
        if q_encoded["kind"] == "dense" and self.vector_kind == "dense":
            q_vec = q_encoded["vector"]
            if self.faiss_index is not None and _HAS_FAISS:
                arr = np.ascontiguousarray(np.array([q_vec], dtype=np.float32))
                scores, indices = self.faiss_index.search(arr, len(self.chunks))
                for idx, sc in zip(indices[0], scores[0]):
                    if idx >= 0:
                        sem_scores[int(idx)] = max(float(sc), 0.0)
            else:
                sem_scores = [max(_dense_cosine(q_vec, v), 0.0) for v in self.vectors]
        elif q_encoded["kind"] == "sparse" and self.vector_kind == "sparse":
            q_vec = q_encoded["vector"]
            sem_scores = [max(_sparse_cosine(q_vec, v), 0.0) for v in self.vectors]

        results: List[RetrievedChunk] = []
        for idx, chunk in enumerate(self.chunks):
            sem = sem_scores[idx]
            lex = float(lex_scores[idx])
            combined = (0.65 * sem) + (0.35 * min(lex * 1.35, 1.0))
            results.append(
                RetrievedChunk(
                    chunk=chunk,
                    score=round(combined, 4),
                    semantic_score=round(sem, 4),
                    lexical_score=round(lex, 4),
                )
            )

        results.sort(key=lambda r: r.score, reverse=True)
        return results[:top_k]
