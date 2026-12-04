"""Almacenamiento vectorial con FAISS y búsqueda híbrida semántica + léxica."""

from dataclasses import dataclass
import json
import os
import pickle
from typing import Any, Dict, List, Optional

import faiss
import numpy as np

from app.rag.document_loader import (
    DocumentChunk,
    compute_sources_fingerprint,
    load_and_chunk_documents,
)
from app.rag.embeddings import SpanishSemanticEmbedder


@dataclass
class RetrievedChunk:
    """Fragmento recuperado con su puntuación de relevancia."""

    chunk: DocumentChunk
    score: float
    semantic_score: float
    lexical_score: float


class FaissVectorStore:
    """Gestiona el índice FAISS persistente en disco para FutbolZone RAG."""

    def __init__(self, store_dir: Optional[str] = None):
        rag_dir = os.path.dirname(os.path.abspath(__file__))
        default_dir = "/tmp/fz_vectorstore" if os.getenv("VERCEL") else os.path.join(rag_dir, "vectorstore")
        self.store_dir = store_dir or default_dir
        try:
            os.makedirs(self.store_dir, exist_ok=True)
        except OSError:
            self.store_dir = "/tmp/fz_vectorstore"
            os.makedirs(self.store_dir, exist_ok=True)

        self.index_path = os.path.join(self.store_dir, "futbolzone.faiss")
        self.meta_path = os.path.join(self.store_dir, "chunks_metadata.json")
        self.embedder_path = os.path.join(self.store_dir, "embedder.pkl")

        self.index: Optional[faiss.IndexFlatIP] = None
        self.chunks: List[DocumentChunk] = []
        self.embedder: Optional[SpanishSemanticEmbedder] = None
        self.fingerprint: str = ""

    def ensure_ready(self, force_rebuild: bool = False) -> Dict[str, Any]:
        """Carga el índice desde disco o lo reconstruye si las fuentes cambiaron."""
        current_fp = compute_sources_fingerprint()
        current_provider = SpanishSemanticEmbedder._detect_external_provider() or "local"

        if not force_rebuild and self._can_load_cached(current_fp, current_provider):
            return {
                "rebuilt": False,
                "chunks_count": len(self.chunks),
                "provider": current_provider,
                "fingerprint": self.fingerprint[:12],
            }

        return self.rebuild(current_fp, current_provider)

    def _can_load_cached(self, current_fp: str, current_provider: str) -> bool:
        if not (
            os.path.isfile(self.index_path)
            and os.path.isfile(self.meta_path)
            and os.path.isfile(self.embedder_path)
        ):
            return False

        try:
            with open(self.meta_path, "r", encoding="utf-8") as f:
                payload = json.load(f)

            if payload.get("fingerprint") != current_fp or payload.get("provider") != current_provider:
                return False

            self.index = faiss.read_index(self.index_path)
            with open(self.embedder_path, "rb") as f:
                self.embedder = pickle.load(f)

            self.chunks = [DocumentChunk(**item) for item in payload.get("chunks", [])]
            self.fingerprint = current_fp
            return len(self.chunks) > 0 and self.index.ntotal == len(self.chunks)
        except Exception:
            return False

    def rebuild(
        self,
        fingerprint: Optional[str] = None,
        provider: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Reprocesa los documentos fuente, genera embeddings y persiste el índice FAISS."""
        self.fingerprint = fingerprint or compute_sources_fingerprint()
        provider_name = provider or (SpanishSemanticEmbedder._detect_external_provider() or "local")

        chunks = load_and_chunk_documents()
        if not chunks:
            raise RuntimeError("No se encontraron documentos autorizados para indexar en el RAG.")

        embedder = SpanishSemanticEmbedder()
        texts = [f"{c.section_title}\n{c.text}" for c in chunks]
        vectors = embedder.fit_transform(texts)
        vectors = np.ascontiguousarray(vectors, dtype=np.float32)

        dim = vectors.shape[1]
        index = faiss.IndexFlatIP(dim)
        index.add(vectors)

        self.index = index
        self.chunks = chunks
        self.embedder = embedder

        faiss.write_index(self.index, self.index_path)
        with open(self.embedder_path, "wb") as f:
            pickle.dump(self.embedder, f)
        with open(self.meta_path, "w", encoding="utf-8") as f:
            json.dump(
                {
                    "fingerprint": self.fingerprint,
                    "provider": provider_name,
                    "dimension": dim,
                    "chunks": [c.to_dict() for c in self.chunks],
                },
                f,
                ensure_ascii=False,
                indent=2,
            )

        return {
            "rebuilt": True,
            "chunks_count": len(self.chunks),
            "provider": provider_name,
            "dimension": dim,
            "fingerprint": self.fingerprint[:12],
        }

    def search(self, query: str, top_k: int = 5) -> List[RetrievedChunk]:
        """Recupera los fragmentos más relevantes combinando FAISS + similitud léxica."""
        self.ensure_ready()
        if not self.index or not self.embedder or not self.chunks:
            return []

        q_vec = np.ascontiguousarray(self.embedder.transform_query(query), dtype=np.float32)
        candidate_k = min(max(top_k * 3, 12), len(self.chunks))
        scores, indices = self.index.search(q_vec, candidate_k)

        doc_texts = [f"{c.section_title} {c.text}" for c in self.chunks]
        lex_scores = self.embedder.lexical_scores(query, doc_texts)

        # Combinar candidatos de FAISS y mejores coincidencias léxicas
        candidate_ids = {int(idx) for idx in indices[0] if idx >= 0}
        top_lex_ids = np.argsort(lex_scores)[::-1][:candidate_k]
        for idx in top_lex_ids:
            if lex_scores[int(idx)] > 0.05:
                candidate_ids.add(int(idx))

        faiss_score_map = {
            int(idx): float(sc)
            for idx, sc in zip(indices[0], scores[0])
            if idx >= 0
        }

        results: List[RetrievedChunk] = []
        for idx in candidate_ids:
            sem = max(faiss_score_map.get(idx, 0.0), 0.0)
            lex = float(lex_scores[idx])
            # Ponderación híbrida: favorece coincidencia exacta en español + proyección semántica LSA/FAISS
            combined = (0.58 * sem) + (0.42 * min(lex * 1.4, 1.0))
            results.append(
                RetrievedChunk(
                    chunk=self.chunks[idx],
                    score=round(combined, 4),
                    semantic_score=round(sem, 4),
                    lexical_score=round(lex, 4),
                )
            )

        results.sort(key=lambda r: r.score, reverse=True)
        return results[:top_k]
