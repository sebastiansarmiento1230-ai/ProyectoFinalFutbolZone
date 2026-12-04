"""Generación de embeddings semánticos en español para FutbolZone RAG."""

import os
import re
import unicodedata
from typing import List, Optional

import httpx
import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion
from sklearn.preprocessing import normalize


# Expansión semántica para español coloquial y errores frecuentes en consultas de fútbol
_SPANISH_SYNONYM_MAP = {
    "apartar": "reservar agendar",
    "separar": "reservar agendar",
    "agendar": "reservar turno",
    "alquilar": "reservar cancha",
    "rentar": "reservar cancha",
    "jugar": "reservar partido cancha",
    "cotejo": "partido encuentro",
    "picadito": "partido futbol",
    "canchita": "cancha",
    "canchas": "cancha modalidades",
    "sintetica": "cancha sintetica",
    "valor": "precio tarifa costo",
    "cuesta": "precio tarifa costo",
    "vale": "precio tarifa costo",
    "plata": "precio pago",
    "tomar": "bebidas hidratacion agua gatorade",
    "bebida": "bebidas hidratacion gatorade agua gaseosa",
    "tomar algo": "bebidas snacks productos",
    "comida": "snacks papas productos",
    "mecato": "snacks papas productos",
    "adicionales": "productos servicios kit arbitro parqueadero",
    "extras": "productos servicios kit arbitro parqueadero",
    "carro": "parqueadero estacionamiento",
    "moto": "parqueadero estacionamiento",
    "parquear": "parqueadero estacionamiento",
    "clave": "contrasena password acceso",
    "olvide": "recuperar pin password contrasena",
    "recuperar": "pin password contrasena acceso",
    "aviso": "notificacion campanita alerta",
    "avisos": "notificaciones campanita alertas",
    "campana": "notificaciones campanita",
    "aprobada": "confirmada aprobacion estado reserva",
    "aprobar": "confirmar aprobacion estado",
    "aceptada": "confirmada aprobacion",
    "espera": "pendiente aprobacion",
    "anular": "cancelar cancelacion",
    "borrar": "cancelar",
    "cambiar": "modificar editar cancelar",
    "reprogramar": "modificar cancelar",
    "manana": "fecha horario disponibilidad",
    "hoy": "fecha horario disponibilidad",
    "noche": "iluminacion led horario nocturno",
    "cuenta": "registro usuario sesion perfil",
    "registrarme": "registro crear cuenta",
    "inscribirme": "registro crear cuenta torneo",
    "entrar": "iniciar sesion login",
    "loguearme": "iniciar sesion login",
    "historial": "mis reservas panel",
    "comprobante": "ticket qr recibo",
}

_SPANISH_STOPWORDS = {
    "el", "la", "los", "las", "un", "una", "unos", "unas", "de", "del", "al",
    "y", "o", "u", "e", "en", "a", "por", "para", "con", "sin", "sobre", "que",
    "como", "cual", "cuales", "donde", "cuando", "quien", "este", "esta", "estos",
    "estas", "ese", "esa", "esos", "esas", "mi", "mis", "tu", "tus", "su", "sus",
    "me", "te", "se", "nos", "le", "les", "lo", "mas", "muy", "ya", "si", "no",
    "hay", "ser", "es", "son", "esta", "estan", "tengo", "puedo", "quiero", "hacer",
}


def strip_accents(text: str) -> str:
    """Elimina acentos y diacríticos manteniendo la legibilidad base en español."""
    normalized = unicodedata.normalize("NFD", text)
    return "".join(ch for ch in normalized if unicodedata.category(ch) != "Mn")


def _light_spanish_stem(token: str) -> str:
    """Aplica un stemming ligero seguro para plurales y terminaciones verbales frecuentes."""
    if len(token) <= 4:
        return token
    for suffix in ("aciones", "amiento", "imiento", "ciones", "idades", "mente", "ando", "iendo"):
        if token.endswith(suffix) and len(token) - len(suffix) >= 3:
            return token[: -len(suffix)]
    if token.endswith("es") and len(token) > 5:
        return token[:-2]
    if token.endswith("s") and len(token) > 4:
        return token[:-1]
    return token


def normalize_spanish_text(text: str, expand_synonyms: bool = True) -> str:
    """Normaliza texto en español para recuperación semántica robusta ante tildes y jerga."""
    clean = strip_accents(text.lower())
    # Reemplazos coloquiales de ortografía común en chats (kiero, komo, ke, pa)
    clean = re.sub(r"\bkiero\b", "quiero", clean)
    clean = re.sub(r"\bkomo\b", "como", clean)
    clean = re.sub(r"\bke\b", "que", clean)
    clean = re.sub(r"\bpa\b", "para", clean)
    clean = re.sub(r"\bxq\b", "porque", clean)
    clean = re.sub(r"[^a-z0-9\s]", " ", clean)
    tokens = [t for t in clean.split() if len(t) > 1]

    enriched: List[str] = []
    for tok in tokens:
        if tok in _SPANISH_STOPWORDS:
            continue
        enriched.append(tok)
        stemmed = _light_spanish_stem(tok)
        if stemmed != tok:
            enriched.append(stemmed)
        if expand_synonyms and tok in _SPANISH_SYNONYM_MAP:
            enriched.extend(_SPANISH_SYNONYM_MAP[tok].split())

    return " ".join(enriched)


class SpanishSemanticEmbedder:
    """Genera embeddings densos L2-normalizados para documentos y consultas en español."""

    def __init__(self, n_components: int = 192):
        self.n_components = n_components
        self.vectorizer = FeatureUnion(
            transformer_list=[
                (
                    "word_tfidf",
                    TfidfVectorizer(
                        ngram_range=(1, 2),
                        sublinear_tf=True,
                        min_df=1,
                    ),
                ),
                (
                    "char_tfidf",
                    TfidfVectorizer(
                        analyzer="char_wb",
                        ngram_range=(3, 5),
                        sublinear_tf=True,
                        min_df=1,
                    ),
                ),
            ],
            transformer_weights={"word_tfidf": 0.68, "char_tfidf": 0.32},
        )
        self.svd: Optional[TruncatedSVD] = None
        self.is_fitted: bool = False
        self.external_provider: Optional[str] = self._detect_external_provider()

    @staticmethod
    def _detect_external_provider() -> Optional[str]:
        provider = os.getenv("RAG_EMBEDDING_PROVIDER", "local").strip().lower()
        if provider == "gemini" and os.getenv("GEMINI_API_KEY"):
            return "gemini"
        if provider == "openai" and os.getenv("OPENAI_API_KEY"):
            return "openai"
        return None

    def _embed_external(self, texts: List[str]) -> Optional[np.ndarray]:
        """Genera embeddings usando API externa si está explícitamente configurada."""
        try:
            if self.external_provider == "gemini":
                api_key = os.getenv("GEMINI_API_KEY", "").strip()
                url = f"https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:batchEmbedContents?key={api_key}"
                payload = {
                    "requests": [
                        {
                            "model": "models/text-embedding-004",
                            "content": {"parts": [{"text": t}]},
                        }
                        for t in texts
                    ]
                }
                with httpx.Client(timeout=15.0) as client:
                    resp = client.post(url, json=payload)
                    resp.raise_for_status()
                    data = resp.json()
                vectors = np.array([e["values"] for e in data["embeddings"]], dtype=np.float32)
                return normalize(vectors, norm="l2").astype(np.float32)

            if self.external_provider == "openai":
                api_key = os.getenv("OPENAI_API_KEY", "").strip()
                with httpx.Client(timeout=15.0) as client:
                    resp = client.post(
                        "https://api.openai.com/v1/embeddings",
                        headers={"Authorization": f"Bearer {api_key}"},
                        json={"model": "text-embedding-3-small", "input": texts},
                    )
                    resp.raise_for_status()
                    data = resp.json()
                vectors = np.array([item["embedding"] for item in data["data"]], dtype=np.float32)
                return normalize(vectors, norm="l2").astype(np.float32)
        except Exception as exc:
            print(f"[RAG Embedding Fallback] Usando embeddings locales en español ({exc})")
        return None

    def fit_transform(self, texts: List[str]) -> np.ndarray:
        """Ajusta el espacio semántico sobre los documentos y retorna sus vectores L2."""
        if self.external_provider:
            ext = self._embed_external(texts)
            if ext is not None:
                self.is_fitted = True
                return ext

        normalized_docs = [normalize_spanish_text(t, expand_synonyms=True) for t in texts]
        sparse_matrix = self.vectorizer.fit_transform(normalized_docs)

        max_dim = min(self.n_components, sparse_matrix.shape[0] - 1, sparse_matrix.shape[1] - 1)
        if max_dim >= 8:
            self.svd = TruncatedSVD(n_components=max_dim, random_state=42)
            dense = self.svd.fit_transform(sparse_matrix)
        else:
            self.svd = None
            dense = sparse_matrix.toarray()

        self.is_fitted = True
        return normalize(dense, norm="l2").astype(np.float32)

    def transform_query(self, query: str) -> np.ndarray:
        """Transforma una consulta de usuario al mismo espacio vectorial L2."""
        if self.external_provider:
            ext = self._embed_external([query])
            if ext is not None:
                return ext

        if not self.is_fitted:
            raise RuntimeError("El embedder debe entrenarse antes de transformar consultas.")

        normalized_query = normalize_spanish_text(query, expand_synonyms=True)
        sparse_vec = self.vectorizer.transform([normalized_query])
        if self.svd is not None:
            dense = self.svd.transform(sparse_vec)
        else:
            dense = sparse_vec.toarray()

        return normalize(dense, norm="l2").astype(np.float32)

    def lexical_scores(self, query: str, doc_texts: List[str]) -> np.ndarray:
        """Calcula similitud TF-IDF directa complementaria para coincidencia léxica exacta."""
        if not self.is_fitted or not doc_texts:
            return np.zeros(len(doc_texts), dtype=np.float32)
        normalized_query = normalize_spanish_text(query, expand_synonyms=True)
        normalized_docs = [normalize_spanish_text(t, expand_synonyms=True) for t in doc_texts]
        q_sparse = self.vectorizer.transform([normalized_query])
        d_sparse = self.vectorizer.transform(normalized_docs)
        scores = (d_sparse @ q_sparse.T).toarray().ravel()
        return scores.astype(np.float32)
