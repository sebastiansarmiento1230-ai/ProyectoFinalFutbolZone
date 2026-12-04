"""Cargador, limpiador y fragmentador (chunker) de documentos para el RAG de FutbolZone."""

from dataclasses import dataclass, asdict
import hashlib
import os
import re
from typing import List, Dict, Tuple


@dataclass
class DocumentChunk:
    """Representa un fragmento indexable con metadatos de origen."""

    chunk_id: str
    source: str
    category: str
    section_title: str
    text: str

    def to_dict(self) -> Dict[str, str]:
        return asdict(self)


# Patrones sensibles que nunca deben indexarse en la base vectorial
_SENSITIVE_LINE_PATTERNS = [
    re.compile(r"(admin123|cliente123|vjob|smtp_password|secret_key)", re.IGNORECASE),
    re.compile(r"nicolasfelipepazortiz@gmail\.com", re.IGNORECASE),
    re.compile(r"postgresql://[^\s]+", re.IGNORECASE),
    re.compile(r"^\|\s*[👑👤].*\|\s*[^|]+@[^|]+\|\s*`[^`]+`\s*\|"),
    re.compile(r"^-\s*\*\*Contrase[ñn]a:\*\*", re.IGNORECASE),
]

_CATEGORY_BY_FILENAME = {
    "01_reservas_y_horarios.md": "reservas",
    "02_canchas_y_sedes.md": "canchas",
    "03_productos_servicios_pagos_cupones.md": "productos_servicios",
    "04_cuenta_seguridad_y_notificaciones.md": "cuenta_notificaciones",
    "05_preguntas_frecuentes_plataforma.md": "faq_general",
    "README.md": "documentacion_proyecto",
    "Manual_Instalacion_FutbolZone.md": "manual_tecnico",
}


def _sanitize_markdown(raw_text: str) -> str:
    """Limpia texto Markdown y filtra credenciales, tokens o datos privados."""
    cleaned_lines: List[str] = []
    skip_section = False

    for line in raw_text.splitlines():
        stripped = line.strip()

        # Omitir secciones de credenciales de demostración o configuración SMTP privada
        if re.match(r"^#{1,3}\s+.*(Credenciales|Cuentas Predeterminadas|Servicio de Correo Real|Variables de Entorno)", stripped, re.IGNORECASE):
            skip_section = True
            continue
        if skip_section and re.match(r"^#{1,2}\s+", stripped):
            skip_section = False
        if skip_section:
            continue

        if any(pattern.search(stripped) for pattern in _SENSITIVE_LINE_PATTERNS):
            continue

        # Limpiar separadores decorativos ASCII o líneas vacías excesivas
        if set(stripped) <= {"=", "-", "╔", "╗", "╚", "╝", "╠", "╣", "║", "═", "─"} and len(stripped) > 4:
            continue

        line_no_links = re.sub(r"\[([^\]]+)\]\(file:///[^)]+\)", r"\1", line)
        cleaned_lines.append(line_no_links.rstrip())

    normalized = "\n".join(cleaned_lines)
    normalized = re.sub(r"\n{3,}", "\n\n", normalized).strip()
    return normalized


def _split_markdown_sections(text: str, default_title: str) -> List[Tuple[str, str]]:
    """Divide un documento Markdown por encabezados de nivel 1 y 2 manteniendo el título."""
    sections: List[Tuple[str, str]] = []
    current_title = default_title
    buffer: List[str] = []

    for line in text.splitlines():
        heading_match = re.match(r"^(#{1,3})\s+(.+)$", line.strip())
        if heading_match:
            if buffer:
                body = "\n".join(buffer).strip()
                if len(body) >= 35:
                    sections.append((current_title, body))
                buffer = []
            current_title = heading_match.group(2).strip()
            buffer.append(line.strip())
        else:
            buffer.append(line)

    if buffer:
        body = "\n".join(buffer).strip()
        if len(body) >= 35:
            sections.append((current_title, body))

    return sections


def _chunk_section(
    section_title: str,
    section_body: str,
    max_chars: int = 750,
    overlap_chars: int = 120,
) -> List[str]:
    """Divide una sección larga en fragmentos manejables preservando contexto."""
    if len(section_body) <= max_chars:
        return [section_body]

    paragraphs = [p.strip() for p in section_body.split("\n\n") if p.strip()]
    chunks: List[str] = []
    current = ""

    for para in paragraphs:
        if len(current) + len(para) + 2 <= max_chars:
            current = f"{current}\n\n{para}".strip() if current else para
        else:
            if current:
                chunks.append(current)
                tail = current[-overlap_chars:].strip()
                current = f"{section_title}\n{tail}\n\n{para}".strip()
            else:
                # Párrafo individual muy extenso: dividir por oraciones/longitud
                start = 0
                while start < len(para):
                    end = start + max_chars
                    piece = para[start:end].strip()
                    if piece:
                        chunks.append(f"{section_title}\n{piece}".strip())
                    start = max(end - overlap_chars, start + 1)
                current = ""

    if current:
        chunks.append(current)

    return chunks


def get_knowledge_sources() -> List[Tuple[str, str]]:
    """Retorna la lista de rutas absolutas (ruta, nombre_fuente) autorizadas para indexación."""
    rag_dir = os.path.dirname(os.path.abspath(__file__))
    backend_dir = os.path.abspath(os.path.join(rag_dir, "..", ".."))
    repo_root = os.path.abspath(os.path.join(backend_dir, ".."))

    sources: List[Tuple[str, str]] = []
    kb_dir = os.path.join(rag_dir, "knowledge_base")
    if os.path.isdir(kb_dir):
        for fname in sorted(os.listdir(kb_dir)):
            if fname.endswith(".md"):
                sources.append((os.path.join(kb_dir, fname), fname))

    extra_docs = [
        (os.path.join(repo_root, "README.md"), "README.md"),
        (os.path.join(repo_root, "docs", "Manual_Instalacion_FutbolZone.md"), "Manual_Instalacion_FutbolZone.md"),
    ]
    for path, label in extra_docs:
        if os.path.isfile(path):
            sources.append((path, label))

    return sources


def compute_sources_fingerprint() -> str:
    """Calcula un hash SHA-256 combinado de todas las fuentes para detectar cambios."""
    hasher = hashlib.sha256()
    for path, label in get_knowledge_sources():
        hasher.update(label.encode("utf-8"))
        try:
            with open(path, "rb") as f:
                hasher.update(f.read())
        except OSError:
            continue
    return hasher.hexdigest()


def load_and_chunk_documents() -> List[DocumentChunk]:
    """Carga, limpia, normaliza y fragmenta todos los documentos autorizados de FutbolZone."""
    all_chunks: List[DocumentChunk] = []

    for path, source_name in get_knowledge_sources():
        try:
            with open(path, "r", encoding="utf-8", errors="ignore") as f:
                raw_text = f.read()
        except OSError:
            continue

        cleaned = _sanitize_markdown(raw_text)
        if not cleaned:
            continue

        category = _CATEGORY_BY_FILENAME.get(source_name, "general")
        sections = _split_markdown_sections(cleaned, source_name.replace(".md", ""))

        for sec_idx, (sec_title, sec_body) in enumerate(sections):
            sub_chunks = _chunk_section(sec_title, sec_body)
            for sub_idx, text in enumerate(sub_chunks):
                chunk_id = f"{source_name}::s{sec_idx}_c{sub_idx}"
                all_chunks.append(
                    DocumentChunk(
                        chunk_id=chunk_id,
                        source=source_name,
                        category=category,
                        section_title=sec_title,
                        text=text,
                    )
                )

    return all_chunks
