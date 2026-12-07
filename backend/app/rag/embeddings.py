"""Generación de embeddings semánticos en español (ligero, 100% compatible con Vercel y local)."""

from collections import Counter
import math
import os
import re
import unicodedata
from typing import Any, Dict, List, Optional

import httpx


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


def _extract_hybrid_features(normalized_text: str) -> Counter:
    """Extrae n-gramas de palabras (1-2) y caracteres (3-5) ponderados en Python puro."""
    words = normalized_text.split()
    counts: Counter = Counter()

    # Unigramas y bigramas de palabras (peso semántico principal)
    for i, w in enumerate(words):
        counts[f"w:{w}"] += 1.0
        if i + 1 < len(words):
            counts[f"b:{w}_{words[i + 1]}"] += 0.85

    # N-gramas de caracteres dentro de palabras (tolerancia a errores ortográficos)
    for w in words:
        padded = f" {w} "
        w_len = len(padded)
        for n in (3, 4, 5):
            if w_len < n:
                continue
            for j in range(w_len - n + 1):
                gram = padded[j : j + n]
                counts[f"c:{gram}"] += 0.35

    return counts


class SpanishSemanticEmbedder:
    """Genera embeddings L2-normalizados para español en Python puro (sin dependencias pesadas)."""

    def __init__(self):
        self.idf: Dict[str, float] = {}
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

    def _embed_external(self, texts: List[str]) -> Optional[List[List[float]]]:
        """Genera embeddings densos usando API externa si está explícitamente configurada."""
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
                return [self._l2_normalize_list(e["values"]) for e in data["embeddings"]]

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
                return [self._l2_normalize_list(item["embedding"]) for item in data["data"]]
        except Exception as exc:
            print(f"[RAG Embedding Fallback] Usando embeddings locales en español ({exc})")
        return None

    @staticmethod
    def _l2_normalize_list(vec: List[float]) -> List[float]:
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [round(v / norm, 6) for v in vec]

    @staticmethod
    def _l2_normalize_dict(vec: Dict[str, float]) -> Dict[str, float]:
        norm = math.sqrt(sum(v * v for v in vec.values())) or 1.0
        return {k: round(v / norm, 6) for k, v in vec.items()}

    def _vectorize_sparse(self, text: str) -> Dict[str, float]:
        norm_text = normalize_spanish_text(text, expand_synonyms=True)
        counts = _extract_hybrid_features(norm_text)

        word_vec: Dict[str, float] = {}
        char_vec: Dict[str, float] = {}
        for feat, tf in counts.items():
            idf_val = self.idf.get(feat)
            if idf_val is None:
                continue
            val = (1.0 + math.log(tf)) * idf_val
            if feat.startswith("c:"):
                char_vec[feat] = val
            else:
                word_vec[feat] = val

        word_norm = self._l2_normalize_dict(word_vec)
        char_norm = self._l2_normalize_dict(char_vec)

        combined: Dict[str, float] = {}
        for k, v in word_norm.items():
            combined[k] = v * 0.72
        for k, v in char_norm.items():
            combined[k] = v * 0.28
        return self._l2_normalize_dict(combined)

    def fit_transform(self, texts: List[str]) -> Dict[str, Any]:
        """Entrena el vocabulario TF-IDF en español y retorna vectores L2 listos para JSON/FAISS."""
        if self.external_provider:
            ext = self._embed_external(texts)
            if ext is not None:
                self.is_fitted = True
                return {"kind": "dense", "vectors": ext}

        doc_features = [_extract_hybrid_features(normalize_spanish_text(t, expand_synonyms=True)) for t in texts]
        n_docs = len(doc_features)
        df: Counter = Counter()
        for feats in doc_features:
            for feat in feats.keys():
                df[feat] += 1

        self.idf = {
            feat: math.log((1.0 + n_docs) / (1.0 + freq)) + 1.0
            for feat, freq in df.items()
        }
        self.is_fitted = True

        sparse_vectors = [self._vectorize_sparse(t) for t in texts]
        return {"kind": "sparse", "vectors": sparse_vectors}

    def transform_query(self, query: str) -> Dict[str, Any]:
        """Transforma una consulta al mismo espacio vectorial L2."""
        if self.external_provider:
            ext = self._embed_external([query])
            if ext is not None:
                return {"kind": "dense", "vector": ext[0]}

        if not self.is_fitted:
            raise RuntimeError("El embedder debe entrenarse antes de transformar consultas.")

        return {"kind": "sparse", "vector": self._vectorize_sparse(query)}

    def lexical_scores(self, query: str, doc_texts: List[str]) -> List[float]:
        """Calcula coincidencia léxica exacta sobre palabras clave normalizadas (sin expansión)."""
        if not doc_texts:
            return []
        q_tokens = set(normalize_spanish_text(query, expand_synonyms=False).split())
        if not q_tokens:
            return [0.0 for _ in doc_texts]

        scores: List[float] = []
        for doc in doc_texts:
            d_tokens = set(normalize_spanish_text(doc, expand_synonyms=False).split())
            if not d_tokens:
                scores.append(0.0)
                continue
            overlap = len(q_tokens & d_tokens)
            denom = math.sqrt(len(q_tokens) * min(len(d_tokens), 40)) or 1.0
            scores.append(round(overlap / denom, 4))
        return scores

    def to_dict(self) -> Dict[str, Any]:
        return {
            "idf": self.idf,
            "is_fitted": self.is_fitted,
        }

    @classmethod
    def from_dict(cls, payload: Dict[str, Any]) -> "SpanishSemanticEmbedder":
        obj = cls()
        obj.idf = {k: float(v) for k, v in payload.get("idf", {}).items()}
        obj.is_fitted = bool(payload.get("is_fitted", False))
        return obj
